import { abilityError, effectiveAtk, ELEMENT_INFO, getDef, onOwnNode, type GameState, type Piece } from '../engine';
import { GLYPH, statuses } from './format';
import { PieceArt } from './PieceArt';

export function PieceView({ piece, state }: { piece: Piece; state: GameState }) {
  if (piece.type === 'S') {
    return (
      <div className="piece stone" title="Камень">
        {GLYPH.S}
        <span className="hp">{piece.hp}</span>
      </div>
    );
  }
  const ratio = piece.hp / piece.maxHp;
  const hpCls = ratio <= 0.34 ? 'hp low' : ratio < 1 ? 'hp hurt' : 'hp';
  const match = onOwnNode(state, piece);
  const icons = statuses(state, piece).map((s) => s.icon).join('');
  const ready =
    state.phase === 'battle' && getDef(piece.defId).abilities.some((id) => abilityError(state, piece, id) === null);
  return (
    <div className={`piece p${piece.owner} ${match ? 'match' : ''}`}>
      <PieceArt defId={piece.defId} />
      {piece.element && <span className="tp">{GLYPH[piece.type]}</span>}
      {piece.element && <span className="el">{ELEMENT_INFO[piece.element].icon}</span>}
      {icons && <span className="st">{icons}</span>}
      {state.phase === 'battle' && getDef(piece.defId).abilities.length > 0 && (
        <span
          className={`mg ${ready ? 'ready' : ''}`}
          title={ready ? 'Магия готова: хватает маны' : 'Магия: не хватает маны или нет цели'}
        >
          ✦
        </span>
      )}
      <span className="atk">{effectiveAtk(state, piece)}</span>
      <span className={hpCls}>{piece.hp}</span>
    </div>
  );
}
