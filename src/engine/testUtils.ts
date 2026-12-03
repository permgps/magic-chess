import { sq, squareName } from './board';
import { createBattle } from './game';
import { pieceAt } from './movement';
import type { GameState, Piece, PieceType, PlayerId, Pos } from './types';

export type Spec = [PieceType, PlayerId, string, number?];

/** Бой с заданной позицией: ['K', 0, 'e1'] = синий король на e1; 4-й элемент — HP. */
export function battle(specs: Spec[], current: PlayerId = 0): GameState {
  return createBattle(
    specs.map(([pieceType, owner, square, hp]) => ({ pieceType, owner, ...sq(square), hp })),
    current,
  );
}

export function at(s: GameState, square: string): Piece {
  const pc = pieceAt(s, sq(square));
  if (!pc) throw new Error(`No piece at ${square}`);
  return pc;
}

/** Отсортированные названия клеток — удобно сравнивать в тестах. */
export function names(list: Array<Pos>): string[] {
  return list.map(squareName).sort();
}
