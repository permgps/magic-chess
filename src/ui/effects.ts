/**
 * Короткие (~0,5 с) эффекты действий: выпад атакующего, снаряд дальней атаки, тряска и вспышка у раненого,
 * всплывающий урон, исчезновение погибших, скольжение при ходе, вспышки магии и чар.
 * Эффекты выводятся из разницы позиций «до» и «после», поэтому видны и ответные удары, шипы и т. п.
 */
import type { CSSProperties } from 'react';
import { SPELLS, type Action, type Element, type GameState, type Piece, type Pos } from '../engine';

/** Насыщенные цвета стихий для вспышек (цвета узлов слишком бледные). */
export const FX_COLOR: Record<Element, string> = {
  fire: '#ff5a1f',
  water: '#2f8cff',
  air: '#2fc4a8',
  earth: '#a0702f',
  death: '#6b3fa0',
  illusion: '#c04bd8',
  time: '#d6a400',
  light: '#ffd23a',
};
const MAGIC_COLOR = '#7b3fe4';

type Motion = { kind: 'lunge' | 'slide'; dx: number; dy: number } | { kind: 'appear' };

export interface Overlay extends Pos {
  kind: 'flash' | 'heal' | 'num' | 'num-plus' | 'ring' | 'cast';
  text?: string;
  color?: string;
}

export interface Fx {
  seq: number;
  /** Позиция, к которой относятся эффекты: на другой позиции (отмена хода и т. п.) их не показываем. */
  after: GameState;
  before: GameState;
  /** Задержка удара (мс): сначала выпад или полёт снаряда, потом попадание. */
  delay: number;
  motion: Record<number, Motion>;
  shake: Set<number>;
  overlays: Overlay[];
  ghosts: Piece[];
  bolt: { from: Pos; to: Pos; color: string } | null;
  boardFlash: string | null;
}

export const FX_DURATION_MS = 900;

export function computeFx(before: GameState, after: GameState, action: Action, seq: number): Fx | null {
  if (before.phase !== 'battle' && action.type !== 'relocate') return null;
  const fx: Fx = {
    seq, after, before, delay: 150, motion: {}, shake: new Set(), overlays: [], ghosts: [], bolt: null, boardFlash: null,
  };
  const was = new Map(before.pieces.map((p) => [p.id, p]));
  const now = new Map(after.pieces.map((p) => [p.id, p]));

  if (action.type === 'attack') {
    const a = was.get(action.pieceId);
    const t = was.get(action.targetId);
    if (a && t) {
      const dx = t.x - a.x;
      const dy = t.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const ranged = Math.max(Math.abs(dx), Math.abs(dy)) > 1;
      const reach = ranged ? 0.15 : 0.4;
      fx.motion[a.id] = { kind: 'lunge', dx: (dx / len) * reach, dy: (dy / len) * reach };
      if (ranged) {
        fx.bolt = { from: a, to: t, color: a.element ? FX_COLOR[a.element] : '#ff9a1f' };
        fx.delay = 240;
      }
    }
  } else if (action.type === 'ability') {
    const c = was.get(action.pieceId);
    const color = c?.element ? FX_COLOR[c.element] : MAGIC_COLOR;
    if (c) fx.overlays.push({ x: c.x, y: c.y, kind: 'cast', color });
    for (const t of action.targets) fx.overlays.push({ ...t, kind: 'ring', color });
  } else if (action.type === 'spell') {
    const color = FX_COLOR[SPELLS[action.spellId].element];
    fx.boardFlash = color;
    for (const t of action.targets) fx.overlays.push({ ...t, kind: 'ring', color });
  }

  for (const p of before.pieces) {
    const q = now.get(p.id);
    if (!q) {
      fx.ghosts.push(p);
      fx.overlays.push({ x: p.x, y: p.y, kind: 'flash' }, { x: p.x, y: p.y, kind: 'num', text: `−${p.hp}` });
      continue;
    }
    if (q.x !== p.x || q.y !== p.y) fx.motion[p.id] = { kind: 'slide', dx: p.x - q.x, dy: p.y - q.y };
    if (q.hp < p.hp) {
      fx.shake.add(p.id);
      fx.overlays.push({ x: q.x, y: q.y, kind: 'flash' }, { x: q.x, y: q.y, kind: 'num', text: `−${p.hp - q.hp}` });
    } else if (q.hp > p.hp) {
      fx.overlays.push({ x: q.x, y: q.y, kind: 'heal' }, { x: q.x, y: q.y, kind: 'num-plus', text: `+${q.hp - p.hp}` });
    }
  }
  for (const q of after.pieces) if (!was.has(q.id)) fx.motion[q.id] = { kind: 'appear' };
  if (action.type === 'relocate') {
    // Перетащенная фигура уже «в руке» над новой клеткой — скользит только та, с кем поменялись.
    const dragged = before.pieces.find((p) => p.x === action.from.x && p.y === action.from.y);
    if (dragged) delete fx.motion[dragged.id];
  }
  return fx;
}

/** Класс и стиль анимации для фигуры (несколько анимаций сразу: выпад и тряска от ответного удара). */
export function pieceFxStyle(fx: Fx, id: number): CSSProperties | null {
  const m = fx.motion[id];
  const anims: string[] = [];
  const style: Record<string, string | number> = {};
  if (m?.kind === 'lunge' || m?.kind === 'slide') {
    style['--dx'] = m.dx;
    style['--dy'] = m.dy;
    anims.push(m.kind === 'lunge' ? 'fx-lunge 450ms ease-out' : 'fx-slide 280ms ease-out');
  } else if (m?.kind === 'appear') anims.push('fx-appear 400ms ease-out var(--delay) backwards');
  if (fx.shake.has(id)) anims.push('fx-shake 350ms ease-in-out var(--delay)');
  if (anims.length === 0) return null;
  return { ...style, animation: anims.join(', '), zIndex: 4 } as CSSProperties;
}

/** CSS-переменные с координатами клеток для снаряда. */
export function boltStyle(b: NonNullable<Fx['bolt']>): CSSProperties {
  return { '--x0': b.from.x, '--y0': b.from.y, '--x1': b.to.x, '--y1': b.to.y, '--c': b.color } as CSSProperties;
}
