import {
  abilityCostLabel,
  abilityError,
  ABILITIES,
  effectiveArmor,
  effectiveAtk,
  ELEMENT_INFO,
  ELEMENTS,
  getDef,
  incomePreview,
  PLAYER_NAME,
  TRAITS,
  type AbilityId,
  type Element,
  type GameState,
  type Piece,
  type PlayerId,
} from '../engine';
import { attackText, moveText, statuses } from './format';
import { ArtTile } from './PieceArt';

export function ManaTable({
  state,
  onDebug,
}: {
  state: GameState;
  onDebug: (player: PlayerId, element: Element, delta: number) => void;
}) {
  return (
    <div className="card">
      <h3>Мана</h3>
      <table className="mana">
        <thead>
          <tr>
            <th />
            {ELEMENTS.map((e) => (
              <th key={e} title={ELEMENT_INFO[e].name}>
                {ELEMENT_INFO[e].icon}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {([0, 1] as const).map((p) => {
            const inc = incomePreview(state, p);
            return (
              <tr key={p}>
                <td className="who" style={{ color: p === 0 ? 'var(--blue)' : 'var(--red)' }}>
                  {PLAYER_NAME[p]}
                </td>
                {ELEMENTS.map((e) => (
                  <td key={e}>
                    {state.mana[p][e]}
                    {inc[e] > 0 && <span className="inc">+{inc[e]}</span>}
                    <span className="dbg">
                      <button title="Отладка: +1" onClick={() => onDebug(p, e, 1)}>
                        ▲
                      </button>
                      <button title="Отладка: −1" onClick={() => onDebug(p, e, -1)}>
                        ▼
                      </button>
                    </span>
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="hint">Зелёное «+N» — доход в начале следующего хода игрока. ▲▼ — правка для тестов.</div>
    </div>
  );
}

interface InfoProps {
  state: GameState;
  piece: Piece | null;
  /** Можно ли сейчас командовать этой фигурой (её ход). */
  canCommand: boolean;
  activeAbility: AbilityId | null;
  prompt: string | null;
  onAbility: (id: AbilityId) => void;
  onCancelAbility: () => void;
  onDebugHp: (delta: number) => void;
}

export function PieceInfo({ state, piece, canCommand, activeAbility, prompt, onAbility, onCancelAbility, onDebugHp }: InfoProps) {
  if (!piece) {
    return (
      <div className="card info">
        <h3>Фигура</h3>
        <div className="hint">Наведите на фигуру, чтобы увидеть её свойства; кликните по своей — чтобы ею ходить.</div>
      </div>
    );
  }
  const def = getDef(piece.defId);
  const st = statuses(state, piece);
  const atk = effectiveAtk(state, piece);
  const armor = effectiveArmor(state, piece);
  return (
    <div className="card info">
      <h3>Фигура</h3>
      <ArtTile defId={piece.defId} size={84} />
      <div className="title">
        {def.name}{' '}
        <span className="hint">
          ({piece.element ? ELEMENT_INFO[piece.element].icon + ' ' : ''}
          {PLAYER_NAME[piece.owner].toLowerCase()})
        </span>
      </div>
      <div className="stats">
        HP {piece.hp}/{piece.maxHp} · Атк {atk}
        {atk !== piece.atk && <span className="hint"> (база {piece.atk})</span>}
        {armor > 0 && ` · Броня ${armor}`}
      </div>
      <div className="desc">
        Ход: {moveText(def.move)}. Атака: {attackText(def.attack)}.
      </div>
      <div className="sec">Свойство</div>
      {piece.element && (
        <div className="desc">
          <b>{TRAITS[piece.element].name}</b>: {TRAITS[piece.element].text}
        </div>
      )}
      {def.text && <div className="desc">{def.text}</div>}
      {!piece.element && !def.text && <div className="desc hint">нет</div>}
      {st.length > 0 && (
        <div className="effects">
          {st.map((x) => (
            <div key={x.text}>
              {x.icon} {x.text}
            </div>
          ))}
        </div>
      )}
      {def.abilities.length > 0 && (
        <div className="sec magic">
          Магия <span className="hint">· мана {piece.element ? `${state.mana[piece.owner][piece.element]}${ELEMENT_INFO[piece.element].icon}` : '—'}</span>
        </div>
      )}
      {def.abilities.map((id) => {
        const a = ABILITIES[id];
        const err = canCommand ? abilityError(state, piece, id) : 'Сейчас не ход этой фигуры';
        const on = activeAbility === id;
        return (
          <button
            key={id}
            className={`ability-btn ${on ? 'on' : ''}`}
            disabled={!on && (!!err || !canCommand)}
            title={err ?? ''}
            onClick={() => (on ? onCancelAbility() : onAbility(id))}
          >
            <b>
              ✦ {a.name} · {abilityCostLabel(piece, a)}
            </b>
            <div>{a.text}</div>
            {err && canCommand && <div className="hint">{err}</div>}
          </button>
        );
      })}
      {activeAbility && prompt && (
        <div className="prompt">
          {prompt}{' '}
          <button className="btn small" onClick={onCancelAbility}>
            Отмена
          </button>
        </div>
      )}
      {state.phase === 'battle' && piece.type !== 'S' && (
        <div className="row" style={{ marginTop: 6 }}>
          <span className="hint">Отладка HP:</span>
          <button className="btn small" onClick={() => onDebugHp(-1)}>
            −1
          </button>
          <button className="btn small" onClick={() => onDebugHp(1)}>
            +1
          </button>
        </div>
      )}
    </div>
  );
}
