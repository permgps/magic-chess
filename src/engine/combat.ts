import { chebyshev, inBounds, neighbors, squareName, type Offset } from './board';
import { ELEMENT_INFO } from './elements';
import {
  canReach,
  effectiveArmor,
  effectiveAtk,
  isBlind,
  isInStasis,
  nextTurnOf,
  pieceAt,
  pieceById,
  step,
} from './movement';
import { getDef, type PieceDef } from './pieces';
import type { GameState, LogKind, Piece, PlayerId, Pos } from './types';

export function other(p: PlayerId): PlayerId {
  return p === 0 ? 1 : 0;
}

export const PLAYER_NAME: Record<PlayerId, string> = { 0: 'Синий', 1: 'Красный' };

/** Партия закончилась (функция, а не сравнение — чтобы TypeScript не «сужал» phase между вызовами). */
export function isOver(s: GameState): boolean {
  return s.phase === 'over';
}

export function say(s: GameState, kind: LogKind, text: string): void {
  s.log.push({ turn: s.turn, kind, text });
}

/** «Саламандра (синий) d1» — подпись фигуры для лога. */
export function label(pc: Piece): string {
  const color = pc.owner === 0 ? 'синий' : 'красный';
  return `${getDef(pc.defId).name} (${color}) ${squareName(pc)}`;
}

export function newPiece(s: GameState, def: PieceDef, owner: PlayerId, x: number, y: number): Piece {
  return {
    id: s.nextId++,
    defId: def.id,
    type: def.type,
    element: def.element,
    owner,
    x,
    y,
    hp: def.hp,
    maxHp: def.hp,
    atk: def.atk,
    armor: def.armor,
    startY: y,
    mirage: def.mirage,
    shield: false,
    curse: 0,
    delayedUntil: 0,
    blindUntil: 0,
    stasisUntil: 0,
    revived: false,
    idle: 0,
    lastMovedTurn: -10,
    hpSnapshot: def.hp,
  };
}

export type DamageKind = 'attack' | 'ability' | 'effect' | 'retaliate' | 'reflect';

export interface DamageResult {
  /** Удар дошёл до цели (не мираж и не стазис). */
  hit: boolean;
  dealt: number;
  killed: boolean;
}

/** Задевает ли площадной эффект источника эту фигуру (урон по своим — опция). */
export function affects(s: GameState, source: Piece, target: Piece): boolean {
  if (target.id === source.id) return false;
  return target.owner !== source.owner || s.settings.friendlyFire;
}

export function heal(s: GameState, pc: Piece, amount: number, why: string): void {
  const before = pc.hp;
  pc.hp = Math.min(pc.maxHp, pc.hp + amount);
  if (pc.hp > before) say(s, 'effect', `${label(pc)}: +${pc.hp - before} HP (${why})`);
}

/**
 * Нанести урон. Порядок: стазис → мираж → щит → броня → HP.
 * sourceId — фигура-источник (для миража, Жатвы, Задержки).
 * Магический урон (kind 'ability' или pierce) пробивает броню.
 */
export function damage(
  s: GameState,
  target: Piece,
  amount: number,
  kind: DamageKind,
  sourceId?: number,
  pierce = false,
): DamageResult {
  const result: DamageResult = { hit: false, dealt: 0, killed: false };
  if (s.phase === 'over' || !pieceById(s, target.id)) return result;
  const source = sourceId !== undefined ? pieceById(s, sourceId) : undefined;

  if (isInStasis(s, target)) {
    say(s, 'damage', `${label(target)} в стазисе — урон не проходит`);
    return result;
  }
  const fromEnemy = source && source.owner !== target.owner;
  if (fromEnemy && target.mirage > 0 && (kind === 'attack' || kind === 'ability' || kind === 'retaliate')) {
    target.mirage--;
    say(s, 'damage', `${label(target)}: промах — сработал мираж`);
    return result;
  }
  result.hit = true;
  if (target.shield && amount > 0) {
    target.shield = false;
    say(s, 'damage', `${label(target)}: щит поглотил удар`);
    return result;
  }
  const magic = pierce || kind === 'ability';
  let dealt = Math.max(0, amount - (magic ? 0 : effectiveArmor(s, target)));
  if (dealt <= 0) {
    say(s, 'damage', `${label(target)}: броня поглотила урон`);
    return result;
  }
  const room = kingMagicRoom(s, target);
  if (room < dealt) {
    dealt = room;
    if (dealt <= 0) {
      say(s, 'damage', `${label(target)}: магия не может ранить короля сильнее`);
      return result;
    }
  }
  noteKingMagic(target, dealt);
  result.dealt = dealt;
  target.hp -= dealt;
  say(s, 'damage', `${label(target)}: −${dealt} HP (осталось ${Math.max(0, target.hp)})`);

  if (fromEnemy && source && getDef(source.defId).passive.timeDelay && target.hp > 0) {
    target.delayedUntil = nextTurnOf(s, target.owner);
    say(s, 'effect', `${label(target)}: задержка — не сможет перемещаться следующий ход`);
  }
  if (target.hp <= 0) result.killed = kill(s, target, sourceId);
  return result;
}

/**
 * Фигура погибает (или спасается Восстанием / Возрождением).
 * destroy = «уничтожена»: без Восстания и Возрождения. Возвращает true, если фигура снята с поля.
 */
export function kill(s: GameState, target: Piece, sourceId?: number, destroy = false): boolean {
  const def = getDef(target.defId);
  if (!destroy && def.passive.revive && !target.revived) {
    target.revived = true;
    target.hp = 1;
    say(s, 'effect', `${label(target)}: восстание — остаётся с 1 HP`);
    return false;
  }
  if (!destroy && def.passive.phoenix && s.mana[target.owner].fire >= 4) {
    const spot = nearestFreeNode(s, target, 'fire');
    if (spot) {
      s.mana[target.owner].fire -= 4;
      target.x = spot.x;
      target.y = spot.y;
      target.hp = Math.ceil(target.maxHp / 2);
      say(s, 'effect', `Феникс возрождается: ${label(target)}, ${target.hp} HP (−4🔥)`);
      return false;
    }
  }

  const at: Pos = { x: target.x, y: target.y };
  s.pieces = s.pieces.filter((p) => p.id !== target.id);
  s.pending = s.pending.filter((p) => p.targetId !== target.id);
  if (target.type !== 'S') s.deaths++;
  say(s, 'death', target.type === 'S' ? `Разрушен камень на ${squareName(at)}` : `Погибает ${label(target)}`);

  if (target.type === 'K') {
    s.phase = 'over';
    s.winner = other(target.owner);
    say(s, 'victory', `Король пал. Победа: ${PLAYER_NAME[s.winner]}!`);
    return true;
  }

  // Жатва: убийца из стихии Смерти лечится.
  const killer = sourceId !== undefined ? pieceById(s, sourceId) : undefined;
  if (killer && killer.owner !== target.owner && getDef(killer.defId).passive.harvest) heal(s, killer, 2, 'жатва');

  // Эффекты при гибели.
  const around = neighbors(at)
    .map((p) => pieceAt(s, p))
    .filter((p): p is Piece => !!p);
  switch (def.passive.onDeath) {
    case 'spark':
      for (const p of around) if (p.owner !== target.owner) damage(s, p, 1, 'effect');
      break;
    case 'drop':
      for (const p of around) if (p.owner === target.owner && p.type !== 'S') heal(s, p, 1, 'капля');
      break;
    case 'plague':
      for (const p of around) if (p.owner !== target.owner || s.settings.friendlyFire) damage(s, p, 1, 'effect');
      break;
    case 'clay':
      if (!pieceAt(s, at)) spawnStone(s, target.owner, at);
      break;
  }
  return true;
}

export function spawnStone(s: GameState, owner: PlayerId, at: Pos): void {
  s.pieces.push(newPiece(s, getDef('stone'), owner, at.x, at.y));
  say(s, 'effect', `На ${squareName(at)} появляется камень`);
}

function nearestFreeNode(s: GameState, from: Pos, element: string): Pos | undefined {
  let best: Pos | undefined;
  let bestDist = Infinity;
  for (let y = 0; y < s.nodes.length; y++) {
    for (let x = 0; x < s.nodes[y].length; x++) {
      if (s.nodes[y][x] !== element) continue;
      const p = { x, y };
      const occupant = pieceAt(s, p);
      if (occupant && !(occupant.x === from.x && occupant.y === from.y)) continue;
      const d = chebyshev(p, from);
      if (d < bestDist) {
        best = p;
        bestDist = d;
      }
    }
  }
  return best;
}

/**
 * Сдвинуть фигуру на n клеток в направлении d. Упирается в фигуру или край поля;
 * если collisionDamage > 0 — при упоре получает этот урон.
 */
export function push(s: GameState, pc: Piece, d: Offset, n: number, collisionDamage: number, sourceId?: number): void {
  for (let i = 0; i < n; i++) {
    const next = step(pc, d);
    if (!inBounds(next) || pieceAt(s, next)) {
      if (collisionDamage > 0) {
        say(s, 'effect', `${label(pc)} врезается`);
        damage(s, pc, collisionDamage, 'effect', sourceId);
      }
      return;
    }
    pc.x = next.x;
    pc.y = next.y;
  }
  say(s, 'effect', `${getDef(pc.defId).name} сдвинут на ${squareName(pc)}`);
}

/** Обычная атака (или усиленная — bonus) со всеми последствиями. */
export function performAttack(s: GameState, attacker: Piece, target: Piece, bonus = 0): void {
  const aDef = getDef(attacker.defId);
  const amount = effectiveAtk(s, attacker, target) + bonus;
  const from: Pos = { x: attacker.x, y: attacker.y };
  const targetAt: Pos = { x: target.x, y: target.y };
  say(s, 'attack', `${label(attacker)} атакует ${label(target)} (${amount})`);
  const res = damage(s, target, amount, 'attack', attacker.id);
  attacker.idle = 0;
  if (isOver(s)) return;

  const targetAlive = !!pieceById(s, target.id);
  if (res.hit) {
    switch (aDef.passive.onHit) {
      case 'burn':
        if (targetAlive) addPending(s, target, 1, target.owner, attacker.id, 'поджог');
        break;
      case 'echo':
        if (targetAlive) addPending(s, target, 1, attacker.owner, attacker.id, 'эхо удара');
        break;
      case 'push':
        if (targetAlive) push(s, target, { dx: 0, dy: Math.sign(target.y - from.y) || (attacker.owner === 0 ? -1 : 1) }, 1, 0);
        break;
      case 'jester':
        if (targetAlive) jesterShift(s, target);
        break;
      case 'nightmare': {
        const el = target.element;
        if (el && s.mana[target.owner][el] > 0) {
          s.mana[target.owner][el]--;
          say(s, 'effect', `Ужас: ${PLAYER_NAME[target.owner]} теряет 1${ELEMENT_INFO[el].icon}`);
        }
        break;
      }
    }
  }

  // Отражение (Медуза — вплотную, Зеркальный страж — любой атакующий).
  const tDef = getDef(target.defId);
  if (pieceById(s, attacker.id) && tDef.passive.reflect) {
    const adjacent = chebyshev(from, targetAt) === 1;
    if (tDef.passive.reflect === 'any' || adjacent) {
      say(s, 'effect', `${tDef.name}: отражение`);
      damage(s, attacker, 1, 'reflect', target.id);
    }
  }
  if (isOver(s)) return;

  // Ответный удар (Свет).
  const t = pieceById(s, target.id);
  const a = pieceById(s, attacker.id);
  if (t && a && tDef.passive.retaliate && !isInStasis(s, t) && !isBlind(s, t) && canReach(s, t, a)) {
    const back = effectiveAtk(s, t, a);
    say(s, 'attack', `${label(t)} отвечает ударом (${back})`);
    damage(s, a, back, 'retaliate', t.id);
  }
}

/**
 * Ограничение урона по королю за одно применение магии фигуры (settings.kingMagicCap).
 * Пока идёт применение, здесь копится урон, уже нанесённый каждому королю.
 */
let castKingDmg: Map<number, number> | null = null;

/** Выполнить применение магии фигуры с учётом ограничения урона по королю. */
export function withKingMagicCap<T>(fn: () => T): T {
  const prev = castKingDmg;
  castKingDmg = new Map();
  try {
    return fn();
  } finally {
    castKingDmg = prev;
  }
}

/** Сколько урона ещё можно нанести королю в текущем применении магии (Infinity — без ограничения). */
function kingMagicRoom(s: GameState, target: Piece): number {
  const cap = s.settings.kingMagicCap;
  if (!castKingDmg || target.type !== 'K' || !cap) return Infinity;
  return Math.max(0, cap - (castKingDmg.get(target.id) ?? 0));
}

function noteKingMagic(target: Piece, dealt: number): void {
  if (castKingDmg && target.type === 'K') castKingDmg.set(target.id, (castKingDmg.get(target.id) ?? 0) + dealt);
}

export function addPending(
  s: GameState,
  target: Piece,
  amount: number,
  onTurnOf: PlayerId,
  sourceId: number,
  what: string,
  magic = false,
): void {
  const room = kingMagicRoom(s, target);
  if (room < amount) {
    amount = room;
    if (amount <= 0) {
      say(s, 'damage', `${label(target)}: магия не может ранить короля сильнее`);
      return;
    }
  }
  noteKingMagic(target, amount);
  s.pending.push({ targetId: target.id, amount, onTurnOf, sourceId, label: what, magic });
  say(s, 'effect', `${label(target)}: ${what} — ещё ${amount} урона позже`);
}

/** Шут: сдвиг цели вбок, по возможности на узел чужой ей стихии. */
function jesterShift(s: GameState, target: Piece): void {
  const options = [-1, 1]
    .map((dx) => ({ x: target.x + dx, y: target.y }))
    .filter((p) => inBounds(p) && !pieceAt(s, p));
  if (options.length === 0) return;
  const best = options.find((p) => s.nodes[p.y][p.x] !== target.element) ?? options[0];
  target.x = best.x;
  target.y = best.y;
  say(s, 'effect', `Шут сбивает с толку: ${label(target)}`);
}
