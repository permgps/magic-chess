import { chebyshev, DIAG, forwardDir, inBounds, ORTHO, type Offset } from './board';
import { MATCH_ATTACK_BONUS } from './config';
import { getDef } from './pieces';
import type { GameState, Piece, PlayerId, Pos } from './types';

export function pieceAt(state: GameState, p: Pos): Piece | undefined {
  return state.pieces.find((pc) => pc.x === p.x && pc.y === p.y);
}

export function pieceById(state: GameState, id: number): Piece | undefined {
  return state.pieces.find((pc) => pc.id === id);
}

export function step(from: Pos, d: Offset, n = 1): Pos {
  return { x: from.x + d.dx * n, y: from.y + d.dy * n };
}

/** Номер следующего хода игрока owner (до его конца действуют эффекты «на следующий ход»). */
export function nextTurnOf(s: GameState, owner: PlayerId): number {
  return s.current === owner ? s.turn + 2 : s.turn + 1;
}

// Значение 0 — «эффекта нет» (ходы считаются с 1; во время расстановки ход 0).
export const isDelayed = (s: GameState, pc: Piece) => pc.delayedUntil > 0 && s.turn <= pc.delayedUntil;
export const isBlind = (s: GameState, pc: Piece) => pc.blindUntil > 0 && s.turn <= pc.blindUntil;
export const isInStasis = (s: GameState, pc: Piece) => pc.stasisUntil > 0 && s.turn <= pc.stasisUntil;
export const isStone = (pc: Piece) => pc.type === 'S';

/** Стоит ли фигура на узле своей стихии. */
export function onOwnNode(s: GameState, pc: Piece): boolean {
  return pc.element !== null && s.nodes[pc.y]?.[pc.x] === pc.element;
}

function adjacentAllies(s: GameState, pc: Piece): Piece[] {
  return s.pieces.filter((o) => o.owner === pc.owner && o.id !== pc.id && chebyshev(o, pc) === 1);
}

/** Слагаемое к характеристике и его причина — для подсказок в интерфейсе. */
export interface StatPart {
  amount: number;
  why: string;
}

/** Бонусы и штрафы к базовой атаке (pc.atk) прямо сейчас. */
export function atkParts(s: GameState, pc: Piece, target?: Piece): StatPart[] {
  const def = getDef(pc.defId);
  const parts: StatPart[] = [];
  const targetIsFirefly = target ? getDef(target.defId).passive.firefly : false;
  if (onOwnNode(s, pc) && !targetIsFirefly) parts.push({ amount: MATCH_ATTACK_BONUS, why: 'стоит на узле своей стихии' });
  const allies = adjacentAllies(s, pc);
  if (pc.element === 'fire' && allies.some((a) => getDef(a.defId).passive.auraFireAtk)) {
    parts.push({ amount: 1, why: 'аура Владыки пламени рядом' });
  }
  if (def.passive.devotee && allies.some((a) => a.type === 'K')) parts.push({ amount: 1, why: 'рядом свой король' });
  if (def.passive.idleAtk === 'tower' && pc.idle > 0) parts.push({ amount: Math.min(3, pc.idle), why: 'накопление (не атаковал)' });
  if (def.passive.idleAtk === 'sentinel') {
    const ownerPrevTurn = s.current === pc.owner ? s.turn - 2 : s.turn - 1;
    if (pc.lastMovedTurn !== ownerPrevTurn) parts.push({ amount: 1, why: 'не двигался в прошлый ход' });
  }
  if (pc.curse > 0) parts.push({ amount: -pc.curse, why: 'проклятие' });
  return parts;
}

/** Итоговая атака фигуры против цели (если цель известна). */
export function effectiveAtk(s: GameState, pc: Piece, target?: Piece): number {
  return Math.max(0, pc.atk + atkParts(s, pc, target).reduce((sum, p) => sum + p.amount, 0));
}

/** Бонусы к базовой броне (pc.armor). */
export function armorParts(s: GameState, pc: Piece): StatPart[] {
  return adjacentAllies(s, pc).some((a) => getDef(a.defId).passive.auraArmor)
    ? [{ amount: 1, why: 'аура Горного короля рядом' }]
    : [];
}

/** Итоговая броня (с аурой Горного короля). */
export function effectiveArmor(s: GameState, pc: Piece): number {
  return pc.armor + armorParts(s, pc).reduce((sum, p) => sum + p.amount, 0);
}

/** Первая фигура на линии из from в направлении d, не дальше range. */
export function firstOnLine(s: GameState, from: Pos, d: Offset, range: number): Piece | undefined {
  for (let n = 1; n <= range; n++) {
    const p = step(from, d, n);
    if (!inBounds(p)) return undefined;
    const pc = pieceAt(s, p);
    if (pc) return pc;
  }
  return undefined;
}

/** Первые вражеские фигуры по линиям (для атак и способностей «по линии»). */
export function enemiesOnLines(s: GameState, pc: Piece, dirs: Offset[], range: number): Piece[] {
  const out: Piece[] = [];
  for (const d of dirs) {
    const t = firstOnLine(s, pc, d, range);
    if (t && t.owner !== pc.owner) out.push(t);
  }
  return out;
}

/** Направления и дальность «линии» фигуры: её линии хода (для ладьи/слона/ферзя). */
export function lineOf(pc: Piece): { dirs: Offset[]; range: number } {
  const rule = getDef(pc.defId).move;
  if (rule.kind === 'line') return { dirs: rule.dirs, range: rule.range };
  return { dirs: [...ORTHO, ...DIAG], range: 1 };
}

/** Клетки, куда фигура может переместиться (только пустые). */
export function legalMoves(state: GameState, piece: Piece): Pos[] {
  if (isInStasis(state, piece) || isDelayed(state, piece)) return [];
  const rule = getDef(piece.defId).move;
  const result: Pos[] = [];
  const isFree = (p: Pos) => inBounds(p) && !pieceAt(state, p);

  const walk = (d: Offset, range: number, fly?: boolean) => {
    for (let n = 1; n <= range; n++) {
      const p = step(piece, d, n);
      if (!inBounds(p)) break;
      if (pieceAt(state, p)) {
        if (fly) continue;
        break;
      }
      result.push(p);
    }
  };

  switch (rule.kind) {
    case 'line':
      for (const d of rule.dirs) walk(d, rule.range, rule.fly);
      break;
    case 'jump':
      for (const d of rule.offsets) {
        const p = step(piece, d);
        if (isFree(p)) result.push(p);
      }
      break;
    case 'pawn': {
      const f = forwardDir(piece.owner);
      const range = piece.y === piece.startY ? Math.max(rule.firstRange, rule.range) : rule.range;
      walk({ dx: 0, dy: f }, range, rule.fly);
      if (rule.diagonal) {
        for (const dx of [-1, 1]) {
          const p = step(piece, { dx, dy: f });
          if (isFree(p)) result.push(p);
        }
      }
      break;
    }
    case 'none':
      break;
  }
  return result;
}

/** Цели обычной атаки без учёта «Стража» (Паладина). */
function rawAttackTargets(state: GameState, piece: Piece): Piece[] {
  const rule = getDef(piece.defId).attack;
  switch (rule.kind) {
    case 'line':
      return enemiesOnLines(state, piece, rule.dirs, rule.range);
    case 'jump':
      return rule.offsets
        .map((d) => step(piece, d))
        .filter(inBounds)
        .map((p) => pieceAt(state, p))
        .filter((pc): pc is Piece => !!pc && pc.owner !== piece.owner);
    case 'forward': {
      const f = forwardDir(piece.owner);
      const dirs = [-1, 0, 1].map((dx) => ({ dx, dy: f }));
      return enemiesOnLines(state, piece, dirs, rule.range);
    }
    case 'none':
      return [];
  }
}

/** Вражеские фигуры, которые фигура может атаковать прямо сейчас. */
export function attackTargets(state: GameState, piece: Piece): Piece[] {
  if (isInStasis(state, piece) || isBlind(state, piece)) return [];
  const raw = rawAttackTargets(state, piece);
  const guards = state.pieces.filter(
    (o) => o.owner !== piece.owner && chebyshev(o, piece) === 1 && getDef(o.defId).passive.taunt,
  );
  if (guards.length === 0) return raw;
  return raw.filter((t) => guards.some((g) => g.id === t.id));
}

/** Может ли фигура ответить атакующему (цель в пределах её собственной атаки). */
export function canReach(state: GameState, piece: Piece, target: Piece): boolean {
  return rawAttackTargets(state, piece).some((t) => t.id === target.id);
}
