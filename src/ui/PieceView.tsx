import type { CSSProperties } from 'react';
import { abilityError, atkParts, effectiveAtk, ELEMENT_INFO, getDef, onOwnNode, type GameState, type Piece } from '../engine';
import { GLYPH, statuses } from './format';
import { ShieldIcon, SwordIcon } from './icons';
import { PieceArt, TypeGlyph } from './PieceArt';

export function PieceView({ piece, state, style }: { piece: Piece; state: GameState; style?: CSSProperties }) {
  if (piece.type === 'S') {
    return (
      <div className="piece stone" title="Камень" style={style}>
        {GLYPH.S}
        <span className="hp">
          <ShieldIcon />
          {piece.hp}
        </span>
      </div>
    );
  }
  const ratio = piece.hp / piece.maxHp;
  const hpCls = ratio <= 0.34 ? 'hp low' : ratio < 1 ? 'hp hurt' : 'hp';
  const match = onOwnNode(state, piece);
  const icons = statuses(state, piece).map((s) => s.icon).join('');
  const atk = effectiveAtk(state, piece);
  const bonus = atkParts(state, piece).reduce((sum, p) => sum + p.amount, 0);
  const ready =
    state.phase === 'battle' && getDef(piece.defId).abilities.some((id) => abilityError(state, piece, id) === null);
  return (
    <div
      className={`piece p${piece.owner} ${match ? 'match' : ''}`}
      style={style}
      title={match ? 'На узле своей стихии: +1 Атк и +1 мана каждый ход' : undefined}
    >
      <PieceArt defId={piece.defId} />
      {piece.element && (
        <span className="tp">
          <TypeGlyph type={piece.type} />
        </span>
      )}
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
      <span className={`atk ${bonus > 0 ? 'up' : bonus < 0 ? 'down' : ''}`} title="Атака">
        <SwordIcon />
        {atk}
      </span>
      <span className={hpCls} title="Здоровье">
        <ShieldIcon />
        {piece.hp}
      </span>
    </div>
  );
}
