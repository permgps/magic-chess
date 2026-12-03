import type { GameState, Piece } from '../engine';
import { GLYPH } from './format';

export function PieceView({ piece }: { piece: Piece; state: GameState }) {
  const ratio = piece.hp / piece.maxHp;
  const hpCls = ratio <= 0.34 ? 'hp low' : ratio < 1 ? 'hp hurt' : 'hp';
  return (
    <div className={`piece p${piece.owner}`}>
      {GLYPH[piece.type]}
      <span className="atk">{piece.atk}</span>
      <span className={hpCls}>{piece.hp}</span>
    </div>
  );
}
