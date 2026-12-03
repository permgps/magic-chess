import { forwardDir, inBounds, type Offset } from './board';
import { TYPE_TEMPLATES } from './config';
import type { GameState, Piece, Pos } from './types';

export function pieceAt(state: GameState, p: Pos): Piece | undefined {
  return state.pieces.find((pc) => pc.x === p.x && pc.y === p.y);
}

export function pieceById(state: GameState, id: number): Piece | undefined {
  return state.pieces.find((pc) => pc.id === id);
}

function step(from: Pos, d: Offset, n: number): Pos {
  return { x: from.x + d.dx * n, y: from.y + d.dy * n };
}

/** Клетки, куда фигура может переместиться (только пустые). */
export function legalMoves(state: GameState, piece: Piece): Pos[] {
  const rule = TYPE_TEMPLATES[piece.type].move;
  const result: Pos[] = [];
  const isFree = (p: Pos) => inBounds(p) && !pieceAt(state, p);

  switch (rule.kind) {
    case 'line':
      for (const d of rule.dirs) {
        for (let n = 1; n <= rule.range; n++) {
          const p = step(piece, d, n);
          if (!isFree(p)) break;
          result.push(p);
        }
      }
      break;
    case 'jump':
      for (const d of rule.offsets) {
        const p = step(piece, d, 1);
        if (isFree(p)) result.push(p);
      }
      break;
    case 'pawn': {
      const forward = { dx: 0, dy: forwardDir(piece.owner) };
      const max = piece.y === piece.startY ? rule.firstMoveRange : 1;
      for (let n = 1; n <= max; n++) {
        const p = step(piece, forward, n);
        if (!isFree(p)) break;
        result.push(p);
      }
      break;
    }
  }
  return result;
}

/** Вражеские фигуры, которые фигура может атаковать прямо сейчас. */
export function attackTargets(state: GameState, piece: Piece): Piece[] {
  const rule = TYPE_TEMPLATES[piece.type].attack;
  const result: Piece[] = [];
  const enemyAt = (p: Pos) => {
    if (!inBounds(p)) return undefined;
    const pc = pieceAt(state, p);
    return pc && pc.owner !== piece.owner ? pc : undefined;
  };

  switch (rule.kind) {
    case 'line':
      for (const d of rule.dirs) {
        for (let n = 1; n <= rule.range; n++) {
          const p = step(piece, d, n);
          if (!inBounds(p)) break;
          const pc = pieceAt(state, p);
          if (!pc) continue;
          // Первая встреченная фигура закрывает линию — своя или чужая.
          if (pc.owner !== piece.owner) result.push(pc);
          break;
        }
      }
      break;
    case 'jump':
      for (const d of rule.offsets) {
        const pc = enemyAt(step(piece, d, 1));
        if (pc) result.push(pc);
      }
      break;
    case 'forwardCells': {
      const f = forwardDir(piece.owner);
      for (const d of rule.offsets) {
        const pc = enemyAt(step(piece, { dx: d.dx, dy: d.dy * f }, 1));
        if (pc) result.push(pc);
      }
      break;
    }
  }
  return result;
}
