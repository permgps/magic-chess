import { ELEMENT_INFO, getDef, type PieceType } from '../engine';
import { ART } from './art';
import { GLYPH } from './format';

/** Векторный значок шахматного типа (не зависит от шрифтов и эмодзи). */
export function TypeGlyph({ type }: { type: PieceType }) {
  const art = ART[`chess_${type}`];
  if (!art) return <>{GLYPH[type]}</>;
  return (
    <svg className="tg" viewBox="0 0 512 512" aria-hidden="true">
      <path d={art.d} fill="currentColor" />
    </svg>
  );
}

/** Рисунок фигуры. Для фигур без стихии — шахматный силуэт. */
export function PieceArt({ defId, className = '' }: { defId: string; className?: string }) {
  const def = getDef(defId);
  const art = ART[defId] ?? ART[`chess_${def.type}`];
  if (!art) return <span className={`art glyph ${className}`}>{GLYPH[def.type]}</span>;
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
      {def.element && (
        <span className="tp">
          <TypeGlyph type={def.type} />
        </span>
      )}
    </span>
  );
}
