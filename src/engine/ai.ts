/**
 * Компьютерный противник: перебор на N действий вперёд (минимакс с альфа-бета отсечением)
 * и случайный выбор среди равных лучших действий.
 */
import { abilityError, abilityTargets, ABILITIES } from './abilities';
import { applyAction } from './game';
import { chebyshev } from './board';
import { attackTargets, effectiveArmor, effectiveAtk, legalMoves, onOwnNode, pieceById } from './movement';
import { getDef } from './pieces';
import type { Action, GameState, Piece, PlayerId, Pos } from './types';

/** Все допустимые действия текущего игрока (для магии — все сочетания целей). */
export function legalActions(s: GameState): Action[] {
  if (s.phase !== 'battle') return [];
  const out: Action[] = [];
  const bonus = s.bonus;
  for (const pc of s.pieces) {
    if (pc.owner !== s.current || pc.type === 'S') continue;
    if (bonus && bonus.pieceId !== pc.id) continue;
    if (!bonus || bonus.allow !== 'attack') {
      for (const m of legalMoves(s, pc)) out.push({ type: 'move', pieceId: pc.id, x: m.x, y: m.y });
    }
    if (!bonus || bonus.allow !== 'move') {
      for (const t of attackTargets(s, pc)) out.push({ type: 'attack', pieceId: pc.id, targetId: t.id });
    }
    if (bonus) continue;
    for (const id of getDef(pc.defId).abilities) {
      if (abilityError(s, pc, id)) continue;
      const steps = ABILITIES[id].steps.length;
      const collect = (chosen: Pos[]) => {
        if (chosen.length === steps) {
          out.push({ type: 'ability', pieceId: pc.id, abilityId: id, targets: chosen });
          return;
        }
        for (const t of abilityTargets(s, pc, id, chosen)) collect([...chosen, t]);
      };
      collect([]);
    }
  }
  out.push({ type: 'skip' });
  return out;
}

// ---------------------------------------------------------------- оценка позиции
const TYPE_VALUE: Record<string, number> = { K: 0, Q: 9, R: 5, B: 3.5, N: 3.5, P: 1.2, S: 0.3 };
const WIN = 100_000;

function pieceValue(s: GameState, pc: Piece): number {
  if (pc.type === 'S') return TYPE_VALUE.S;
  const def = getDef(pc.defId);
  let v = TYPE_VALUE[pc.type] * 1.5;
  v += pc.hp * 0.6 + effectiveAtk(s, pc) * 0.5 + effectiveArmor(s, pc) * 0.6;
  v += pc.mirage * 0.6 + (pc.shield ? 0.8 : 0) + def.abilities.length * 0.3;
  if (onOwnNode(s, pc)) v += 0.2;
  if (pc.type === 'K') v += 30 + pc.hp * 1.5; // король: его HP — это расстояние до поражения
  return v;
}

/** Оценка позиции с точки зрения игрока me (больше — лучше). */
export function evaluate(s: GameState, me: PlayerId): number {
  if (s.phase === 'over') return s.winner === me ? WIN : -WIN;
  let score = 0;
  const side = (owner: PlayerId) => (owner === me ? 1 : -1);
  for (const pc of s.pieces) score += side(pc.owner) * pieceValue(s, pc);
  for (const l of s.limbo) score += side(l.piece.owner) * pieceValue(s, l.piece);
  for (const p of [0, 1] as const) {
    const total = Object.values(s.mana[p]).reduce((a, b) => a + b, 0);
    score += side(p) * Math.min(total, 20) * 0.04;
  }
  // Натиск: фигуры ближе к вражескому королю и вражеские фигуры под ударом — лучше.
  for (const p of [0, 1] as const) {
    const enemyKing = s.pieces.find((k) => k.type === 'K' && k.owner !== p);
    for (const pc of s.pieces) {
      if (pc.owner !== p || pc.type === 'S' || pc.type === 'K') continue;
      if (enemyKing) score += side(p) * (7 - chebyshev(pc, enemyKing)) * 0.4;
    }
  }
  const threats = s.current === me ? 0.35 : 0.2;
  for (const pc of s.pieces) {
    if (pc.type === 'S' || pc.owner !== s.current) continue;
    for (const t of attackTargets(s, pc)) {
      score += side(pc.owner) * (t.type === 'K' ? 1.5 : threats);
    }
  }
  for (const d of s.pending) {
    const t = pieceById(s, d.targetId);
    if (t) score -= side(t.owner) * d.amount * (t.type === 'K' ? 4 : 0.6);
  }
  return score;
}

// ---------------------------------------------------------------- перебор
class Timeout extends Error {}

interface Ctx {
  me: PlayerId;
  deadline: number;
  nodes: number;
}

/** Грубая сортировка: сначала атаки по ценным целям и магия — так отсечение работает лучше. */
function order(s: GameState, actions: Action[]): Action[] {
  const weight = (a: Action) => {
    switch (a.type) {
      case 'attack': {
        const t = pieceById(s, a.targetId);
        return 100 + (t ? (t.type === 'K' ? 50 : TYPE_VALUE[t.type]) : 0);
      }
      case 'ability':
        return 60;
      case 'move':
        return 10;
      default:
        return 0;
    }
  };
  return actions.map((a) => ({ a, w: weight(a) })).sort((x, y) => y.w - x.w).map((x) => x.a);
}

function search(s: GameState, depth: number, alpha: number, beta: number, ctx: Ctx): number {
  if (s.phase === 'over') return s.winner === ctx.me ? WIN + depth : -WIN - depth; // быстрее победа — лучше
  if (depth === 0) return evaluate(s, ctx.me);
  if ((++ctx.nodes & 127) === 0 && Date.now() > ctx.deadline) throw new Timeout();
  const maximize = s.current === ctx.me;
  let best = maximize ? -Infinity : Infinity;
  for (const a of order(s, legalActions(s))) {
    let child: GameState;
    try {
      child = applyAction(s, a);
    } catch {
      continue;
    }
    const v = search(child, depth - 1, alpha, beta, ctx);
    if (maximize) {
      if (v > best) best = v;
      if (best > alpha) alpha = best;
    } else {
      if (v < best) best = v;
      if (best < beta) beta = best;
    }
    if (alpha >= beta) break;
  }
  return best;
}

export interface AiResult {
  action: Action;
  /** Глубина, на которую перебор успел пройти полностью. */
  depth: number;
  score: number;
  /** Сколько равных лучших действий было (из них выбрано случайное). */
  ties: number;
  nodes: number;
  ms: number;
}

/** Выбор действия: перебор на 1, 2, … depth действий вперёд, пока хватает времени. */
export function chooseAction(
  state: GameState,
  opts: { depth: number; timeMs?: number; random?: () => number },
): AiResult {
  const started = Date.now();
  const random = opts.random ?? Math.random;
  // Лог в переборе не нужен — без него копирование состояния быстрее.
  const root: GameState = { ...state, log: [] };
  const me = root.current;
  const ctx: Ctx = { me, deadline: started + (opts.timeMs ?? 4000), nodes: 0 };
  let actions = order(root, legalActions(root));
  let result: AiResult = { action: actions[0], depth: 0, score: 0, ties: 1, nodes: 0, ms: 0 };

  for (let depth = 1; depth <= opts.depth; depth++) {
    try {
      const scored: { a: Action; v: number }[] = [];
      let best = -Infinity;
      for (const a of actions) {
        let child: GameState;
        try {
          child = applyAction(root, a);
        } catch {
          continue;
        }
        // Окно чуть ниже лучшего: равные лучшему получают точную оценку, худшие отсекаются.
        const v = search(child, depth - 1, best - 0.01, Infinity, ctx);
        scored.push({ a, v });
        if (v > best) best = v;
      }
      const top = scored.filter((x) => x.v >= best - 0.001);
      result = {
        action: top[Math.floor(random() * top.length)].a,
        depth,
        score: best,
        ties: top.length,
        nodes: ctx.nodes,
        ms: Date.now() - started,
      };
      // Следующий проход начинаем с лучших действий — отсечение сработает раньше.
      actions = scored.sort((x, y) => y.v - x.v).map((x) => x.a);
      if (Math.abs(best) >= WIN) break; // победа или поражение уже видны
    } catch (e) {
      if (e instanceof Timeout) break;
      throw e;
    }
  }
  result.ms = Date.now() - started;
  return result;
}
