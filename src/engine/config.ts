import { ALL_DIRS, DIAG, KNIGHT_JUMPS, ORTHO, type Offset } from './board';
import type { PieceType } from './types';

/** Как фигура перемещается. */
export type MoveRule =
  /** По линиям в заданных направлениях, не дальше range, не сквозь фигуры. */
  | { kind: 'line'; dirs: Offset[]; range: number }
  /** Прыжком на заданные смещения (конь). */
  | { kind: 'jump'; offsets: Offset[] }
  /** Пешка: вперёд на 1, со своего исходного ряда — до firstMoveRange. */
  | { kind: 'pawn'; firstMoveRange: number };

/** Кого фигура может атаковать. */
export type AttackRule =
  /** По линиям до первой встреченной фигуры, не дальше range. */
  | { kind: 'line'; dirs: Offset[]; range: number }
  /** Клетки, куда фигура может прыгнуть. */
  | { kind: 'jump'; offsets: Offset[] }
  /** Фиксированные клетки; dy > 0 означает «вперёд» для владельца. */
  | { kind: 'forwardCells'; offsets: Offset[] };

export interface TypeTemplate {
  name: string;
  hp: number;
  atk: number;
  move: MoveRule;
  attack: AttackRule;
}

/** Базовые шаблоны типов (раздел 9.1 дизайн-документа). */
export const TYPE_TEMPLATES: Record<PieceType, TypeTemplate> = {
  K: {
    name: 'Король', hp: 8, atk: 2,
    move: { kind: 'line', dirs: ALL_DIRS, range: 1 },
    attack: { kind: 'line', dirs: ALL_DIRS, range: 1 },
  },
  Q: {
    name: 'Ферзь', hp: 5, atk: 3,
    move: { kind: 'line', dirs: ALL_DIRS, range: 3 },
    attack: { kind: 'line', dirs: ALL_DIRS, range: 3 },
  },
  R: {
    name: 'Ладья', hp: 6, atk: 2,
    move: { kind: 'line', dirs: ORTHO, range: 4 },
    attack: { kind: 'line', dirs: ORTHO, range: 4 },
  },
  B: {
    name: 'Слон', hp: 4, atk: 2,
    move: { kind: 'line', dirs: DIAG, range: 4 },
    attack: { kind: 'line', dirs: DIAG, range: 4 },
  },
  N: {
    name: 'Конь', hp: 4, atk: 2,
    move: { kind: 'jump', offsets: KNIGHT_JUMPS },
    attack: { kind: 'jump', offsets: KNIGHT_JUMPS },
  },
  P: {
    name: 'Пешка', hp: 2, atk: 1,
    move: { kind: 'pawn', firstMoveRange: 2 },
    attack: {
      kind: 'forwardCells',
      offsets: [{ dx: -1, dy: 1 }, { dx: 0, dy: 1 }, { dx: 1, dy: 1 }],
    },
  },
};

/** Шахматная квота: максимум фигур каждого типа в армии. */
export const ARMY_QUOTA: Record<PieceType, number> = { K: 1, Q: 1, R: 2, B: 2, N: 2, P: 8 };

/** Минимум фигур каждого типа, без которого нельзя закончить расстановку. */
export const ARMY_REQUIRED: Record<PieceType, number> = { K: 1, Q: 0, R: 0, B: 0, N: 0, P: 0 };
