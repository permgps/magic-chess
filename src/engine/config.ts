import { ALL_DIRS, DIAG, KNIGHT_JUMPS, ORTHO, type Offset } from './board';
import type { PieceType, Settings } from './types';

/** Как фигура перемещается. */
export type MoveRule =
  /** По линиям, не дальше range; без полёта — не сквозь фигуры. */
  | { kind: 'line'; dirs: Offset[]; range: number; fly?: boolean }
  /** Прыжком на заданные смещения (конь). */
  | { kind: 'jump'; offsets: Offset[] }
  /** Пешка: вперёд на range, со своего исходного ряда — на firstRange; diagonal — ещё и по диагоналям вперёд на 1. */
  | { kind: 'pawn'; range: number; firstRange: number; diagonal?: boolean; fly?: boolean }
  | { kind: 'none' };

/** Кого фигура может атаковать. */
export type AttackRule =
  /** По линиям до первой встреченной фигуры, не дальше range. */
  | { kind: 'line'; dirs: Offset[]; range: number }
  /** Клетки, куда фигура может прыгнуть. */
  | { kind: 'jump'; offsets: Offset[] }
  /** Вперёд и по диагоналям вперёд до первой фигуры, не дальше range (пешки). */
  | { kind: 'forward'; range: number }
  | { kind: 'none' };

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
    move: { kind: 'pawn', range: 1, firstRange: 2 },
    attack: { kind: 'forward', range: 1 },
  },
  S: {
    name: 'Камень', hp: 4, atk: 0,
    move: { kind: 'none' },
    attack: { kind: 'none' },
  },
};

/** Шахматная квота: максимум фигур каждого типа в армии. */
export const ARMY_QUOTA: Record<PieceType, number> = { K: 1, Q: 1, R: 2, B: 2, N: 2, P: 8, S: 0 };

/** Минимум фигур каждого типа, без которого нельзя закончить расстановку. */
export const ARMY_REQUIRED: Record<PieceType, number> = { K: 1, Q: 0, R: 0, B: 0, N: 0, P: 0, S: 0 };

/** Бонус к атаке за стояние на узле своей стихии. */
export const MATCH_ATTACK_BONUS = 1;

/** Мана за фигуру на узле своей стихии. */
export const MATCH_INCOME = 1;

/** Текущая версия правил: 2 — узлы в центре поля и чары мага (v0.9). */
export const RULES_VERSION = 2;

export const DEFAULT_SETTINGS: Settings = {
  rulesVersion: RULES_VERSION,
  friendlyFire: true,
  mirrorNodes: true,
  nodeLayout: 'center',
  spellDeck: 3,
  kingMagicCap: 2,
  startMana: 3,
  kingIncome: true,
  vsAi: false,
  aiPlayer: 1,
  aiDepth: 4,
  firstPlayer: 0,
};
