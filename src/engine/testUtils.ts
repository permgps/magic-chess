import { sq, squareName } from './board';
import type { Element } from './elements';
import { createBattle } from './game';
import { pieceAt } from './movement';
import type { GameState, NodeGrid, Piece, PlayerId, Pos, Settings } from './types';

/** ['R', 0, 'a1'] — синяя ладья без стихии; ['fire_rook', 1, 'h8', 3] — красная Саламандра с 3 HP. */
export type Spec = [string, PlayerId, string, number?];

export interface BattleOpts {
  current?: PlayerId;
  settings?: Partial<Settings>;
  nodes?: NodeGrid;
}

/** Поле, где все узлы одной стихии (удобно для тестов совпадения). */
export function uniformNodes(e: Element): Element[][] {
  return Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => e));
}

/** По умолчанию в тестах все узлы — Свет, чтобы фигуры без стихии и прочих стихий не получали бонусов. */
export function battle(specs: Spec[], opts: BattleOpts = {}): GameState {
  return createBattle(
    specs.map(([def, owner, square, hp]) => ({ def: def.length === 1 ? `plain_${def}` : def, owner, ...sq(square), hp })),
    { current: opts.current, settings: { startMana: 0, kingIncome: false, ...opts.settings }, nodes: opts.nodes ?? uniformNodes('light') },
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
