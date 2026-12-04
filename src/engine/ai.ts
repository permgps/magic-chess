/**
 * Компьютерный противник: перебор на N действий вперёд (минимакс с альфа-бета отсечением)
 * и случайный выбор среди равных лучших действий.
 */
import { abilityError, abilityTargets, ABILITIES } from './abilities';
import { applyAction } from './game';
import { attackTargets, legalMoves, pieceById } from './movement';
import { getDef } from './pieces';
import { SPELLS, spellError, spellTargets } from './spells';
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
  if (!bonus) {
    for (const id of s.spells[s.current]) {
      if (spellError(s, s.current, id)) continue;
      const steps = SPELLS[id].steps.length;
      const collect = (chosen: Pos[]) => {
        if (chosen.length === steps) {
          out.push({ type: 'spell', spellId: id, targets: chosen });
          return;
        }
        for (const t of spellTargets(s, s.current, id, chosen)) collect([...chosen, t]);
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

/**
 * Оценка должна быть быстрой — её считают в каждом листе перебора (десятки тысяч раз за ход).
 * Поэтому поле раскладывается в массив 8×8 один раз, а атака и броня берутся упрощённо
 * (без аур); точные правила всё равно проверяет перебор через applyAction.
 */
function pieceValue(s: GameState, pc: Piece, defValue: number): number {
  if (pc.type === 'S') return TYPE_VALUE.S;
  const match = pc.element !== null && s.nodes[pc.y]?.[pc.x] === pc.element;
  let v = defValue;
  v += pc.hp * 0.6 + (pc.atk - pc.curse + (match ? 1 : 0)) * 0.5 + pc.armor * 0.6;
  v += pc.mirage * 0.6 + (pc.shield ? 0.8 : 0);
  if (match) v += 0.2;
  if (pc.type === 'K') v += 30 + pc.hp * 1.5; // король: его HP — это расстояние до поражения
  return v;
}

const DEF_VALUE = new Map<string, number>();
function defValue(defId: string): number {
  let v = DEF_VALUE.get(defId);
  if (v === undefined) {
    const def = getDef(defId);
    v = TYPE_VALUE[def.type] * 1.5 + def.abilities.length * 0.3;
    DEF_VALUE.set(defId, v);
  }
  return v;
}

/** Сколько вражеских фигур (и есть ли король) под обычной атакой фигуры pc — по карте поля. */
function threatsOf(grid: (Piece | undefined)[], pc: Piece): { count: number; king: boolean } {
  const rule = getDef(pc.defId).attack;
  let count = 0;
  let king = false;
  const hit = (t: Piece | undefined) => {
    if (t && t.owner !== pc.owner) {
      if (t.type === 'K') king = true;
      else count++;
    }
  };
  const line = (dx: number, dy: number, range: number) => {
    for (let n = 1; n <= range; n++) {
      const x = pc.x + dx * n;
      const y = pc.y + dy * n;
      if (x < 0 || x > 7 || y < 0 || y > 7) return;
      const t = grid[y * 8 + x];
      if (t) return hit(t);
    }
  };
  switch (rule.kind) {
    case 'line':
      for (const d of rule.dirs) line(d.dx, d.dy, rule.range);
      break;
    case 'jump':
      for (const d of rule.offsets) {
        const x = pc.x + d.dx;
        const y = pc.y + d.dy;
        if (x >= 0 && x < 8 && y >= 0 && y < 8) hit(grid[y * 8 + x]);
      }
      break;
    case 'forward': {
      const f = pc.owner === 0 ? -1 : 1;
      for (const dx of [-1, 0, 1]) line(dx, f, rule.range);
      break;
    }
  }
  return { count, king };
}

/** Оценка позиции с точки зрения игрока me (больше — лучше). */
export function evaluate(s: GameState, me: PlayerId): number {
  if (s.phase === 'over') return s.winner === me ? WIN : -WIN;
  const grid: (Piece | undefined)[] = new Array(64);
  const kings: (Piece | undefined)[] = [undefined, undefined];
  for (const pc of s.pieces) {
    grid[pc.y * 8 + pc.x] = pc;
    if (pc.type === 'K') kings[pc.owner] = pc;
  }
  let score = 0;
  const threatW = s.current === me ? 0.35 : 0.2;
  const material = [0, 0];
  const press = [0, 0]; // натиск: насколько фигуры стороны близки к вражескому королю
  const units = [0, 0];
  for (const pc of s.pieces) {
    if (pc.type === 'S') {
      score += (pc.owner === me ? 1 : -1) * TYPE_VALUE.S;
      continue;
    }
    material[pc.owner] += pieceValue(s, pc, defValue(pc.defId));
    if (pc.type === 'K') continue;
    units[pc.owner]++;
    const enemyKing = kings[pc.owner === 0 ? 1 : 0];
    if (enemyKing) press[pc.owner] += 7 - Math.max(Math.abs(pc.x - enemyKing.x), Math.abs(pc.y - enemyKing.y));
  }
  const opp: PlayerId = me === 0 ? 1 : 0;
  score += material[me] - material[opp];
  // Добивание: у кого заметный перевес, тот сильнее давит на короля, ведёт к нему и своего короля
  // и прижимает вражеского к краю; отстающий в той же мере защищается. Чем меньше фигур на поле, тем сильнее.
  const lead = material[me] - material[opp];
  const strong: PlayerId = lead >= 0 ? me : opp;
  const weak: PlayerId = strong === me ? opp : me;
  const fewPieces = 1 - Math.min(1, (units[0] + units[1]) / 16);
  const mop = Math.min(1, Math.max(0, Math.abs(lead) - 4) / 12) * (0.5 + fewPieces);
  score += (press[me] - press[opp]) * 0.4;
  const wk = kings[weak];
  const sk = kings[strong];
  if (mop > 0 && wk) {
    const edge = Math.max(Math.abs(wk.x - 3.5), Math.abs(wk.y - 3.5)); // 0,5 в центре … 3,5 на краю
    let freedom = 0;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const x = wk.x + dx;
        const y = wk.y + dy;
        if ((dx || dy) && x >= 0 && x < 8 && y >= 0 && y < 8 && !grid[y * 8 + x]) freedom++;
      }
    let bonus = edge * 0.6 - freedom * 0.3;
    if (sk) bonus += (7 - Math.max(Math.abs(sk.x - wk.x), Math.abs(sk.y - wk.y))) * 0.5 * fewPieces; // король — только в эндшпиле
    score += (strong === me ? 1 : -1) * bonus * mop;
  }
  // Вражеские фигуры под ударом у того, кто сейчас ходит.
  for (const pc of s.pieces) {
    if (pc.type === 'S' || pc.owner !== s.current) continue;
    const t = threatsOf(grid, pc);
    const sign = pc.owner === me ? 1 : -1;
    score += sign * (t.count * threatW + (t.king ? 1.5 : 0));
  }
  for (const l of s.limbo) score += (l.piece.owner === me ? 1 : -1) * pieceValue(s, l.piece, defValue(l.piece.defId));
  for (const p of [0, 1] as const) {
    const m = s.mana[p];
    let total = 0;
    for (const k in m) total += m[k as keyof typeof m];
    score += (p === me ? 1 : -1) * Math.min(total, 20) * 0.04;
  }
  for (const d of s.pending) {
    const t = pieceById(s, d.targetId);
    if (t) score -= (t.owner === me ? 1 : -1) * d.amount * (t.type === 'K' ? 4 : 0.6);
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
      case 'spell':
        return 70;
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

/**
 * Штраф за «челнок»: фигура возвращается на клетку, с которой только что ушла.
 * Без него в равной для перебора позиции компьютер бесконечно гоняет фигуру туда-обратно.
 */
function shuffle(s: GameState, a: Action): number {
  if (a.type !== 'move') return 0;
  const pc = pieceById(s, a.pieceId);
  if (!pc?.from || pc.from.x !== a.x || pc.from.y !== a.y || s.turn - pc.lastMovedTurn > 4) return 0;
  return 0.8;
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
        const v = search(child, depth - 1, best - 0.01, Infinity, ctx) - shuffle(root, a);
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
