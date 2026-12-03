import type { PlayerId, Pos } from './types';

export const BOARD_SIZE = 8;

/** Сколько рядов у каждого игрока для расстановки. */
export const SETUP_ROWS = 2;

export interface Offset {
  dx: number;
  dy: number;
}

export const ORTHO: Offset[] = [
  { dx: 0, dy: -1 },
  { dx: 1, dy: 0 },
  { dx: 0, dy: 1 },
  { dx: -1, dy: 0 },
];

export const DIAG: Offset[] = [
  { dx: 1, dy: -1 },
  { dx: 1, dy: 1 },
  { dx: -1, dy: 1 },
  { dx: -1, dy: -1 },
];

export const ALL_DIRS: Offset[] = [...ORTHO, ...DIAG];

export const KNIGHT_JUMPS: Offset[] = [
  { dx: 1, dy: -2 },
  { dx: 2, dy: -1 },
  { dx: 2, dy: 1 },
  { dx: 1, dy: 2 },
  { dx: -1, dy: 2 },
  { dx: -2, dy: 1 },
  { dx: -2, dy: -1 },
  { dx: -1, dy: -2 },
];

export function inBounds(p: Pos): boolean {
  return p.x >= 0 && p.x < BOARD_SIZE && p.y >= 0 && p.y < BOARD_SIZE;
}

export function samePos(a: Pos, b: Pos): boolean {
  return a.x === b.x && a.y === b.y;
}

/** Направление «вперёд» по оси y: синий идёт вверх (−1), красный вниз (+1). */
export function forwardDir(owner: PlayerId): number {
  return owner === 0 ? -1 : 1;
}

/** Ряды (значения y), в которых игрок расставляет фигуры. */
export function setupRows(owner: PlayerId): number[] {
  const rows: number[] = [];
  for (let i = 0; i < SETUP_ROWS; i++) {
    rows.push(owner === 0 ? BOARD_SIZE - 1 - i : i);
  }
  return rows;
}

/** 'e4' → { x: 4, y: 4 }. */
export function sq(name: string): Pos {
  const x = name.charCodeAt(0) - 'a'.charCodeAt(0);
  const rank = Number(name.slice(1));
  const p = { x, y: BOARD_SIZE - rank };
  if (!inBounds(p) || Number.isNaN(rank)) throw new Error(`Bad square: ${name}`);
  return p;
}

/** { x: 4, y: 4 } → 'e4'. */
export function squareName(p: Pos): string {
  return String.fromCharCode('a'.charCodeAt(0) + p.x) + (BOARD_SIZE - p.y);
}

/** Расстояние «по квадрату» (диагонали считаются за 1). */
export function chebyshev(a: Pos, b: Pos): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

/** 8 соседних клеток в пределах поля. */
export function neighbors(p: Pos): Pos[] {
  return ALL_DIRS.map((d) => ({ x: p.x + d.dx, y: p.y + d.dy })).filter(inBounds);
}

/** Все клетки поля в радиусе r (без самой клетки). */
export function cellsInRadius(p: Pos, r: number): Pos[] {
  const out: Pos[] = [];
  for (let y = p.y - r; y <= p.y + r; y++) {
    for (let x = p.x - r; x <= p.x + r; x++) {
      const c = { x, y };
      if (inBounds(c) && !(x === p.x && y === p.y)) out.push(c);
    }
  }
  return out;
}

/** Единичное направление от a к b (−1, 0, 1 по каждой оси). */
export function dirTo(a: Pos, b: Pos): Offset {
  return { dx: Math.sign(b.x - a.x), dy: Math.sign(b.y - a.y) };
}
