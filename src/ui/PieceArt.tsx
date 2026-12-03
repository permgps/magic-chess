import { ELEMENT_INFO, getDef } from '../engine';
import { ART } from './art';
import { GLYPH } from './format';

/** Рисунок фигуры. Для фигур без рисунка (без стихии) — шахматный значок. */
export function PieceArt({ defId, className = '' }: { defId: string; className?: string }) {
  const art = ART[defId];
  if (!art) return <span className={`art glyph ${className}`}>{GLYPH[getDef(defId).type]}</span>;
  return (
    <svg className={`art ${className}`} viewBox="0 0 512 512" aria-hidden="true">
      <path d={art.d} fill="currentColor" />
    </svg>
  );
}

/** Карточная плитка: рисунок на фоне цвета стихии, в углу — шахматный тип. */
export function ArtTile({ defId, size }: { defId: string; size: number }) {
  const def = getDef(defId);
  const bg = def.element ? ELEMENT_INFO[def.element].color : '#ddd';
  return (
    <span className="art-tile" style={{ width: size, height: size, background: bg }}>
      <PieceArt defId={defId} />
      <span className="tp">{GLYPH[def.type]}</span>
    </span>
  );
}
