import {
  ELEMENT_INFO,
  PLAYER_NAME,
  SPELL_IDS,
  SPELLS,
  spellCostLabel,
  spellError,
  type GameState,
  type PlayerId,
  type SpellId,
} from '../engine';
import { LogText } from './glossary';

export const SPELL_NOTE =
  'Чары мага колдует сам игрок, без фигуры: они занимают ход и тратят ману своей стихии (ту же, что и магия фигур). Урон чар пробивает броню; по королю одни чары наносят не больше 1 урона.';

/** Выбор колоды чар при расстановке. */
export function SpellPicker({
  state,
  onToggle,
  onRandom,
}: {
  state: GameState;
  onToggle: (id: SpellId) => void;
  onRandom: () => void;
}) {
  const owner = state.setupPlayer;
  const deck = state.spells[owner];
  const max = state.settings.spellDeck;
  if (max === 0) return null;
  const inArmy = (e: string) => state.pieces.filter((p) => p.owner === owner && p.element === e).length;
  return (
    <div className="card">
      <h3>
        Чары мага{' '}
        <span className="hint">
          · колода {deck.length}/{max}
        </span>
      </h3>
      <p className="hint">
        {SPELL_NOTE} Мана стихии приходит от фигур этой стихии на узлах и от короля — берите чары стихий своей армии.
      </p>
      <div className="palette spells">
        {SPELL_IDS.map((id) => {
          const sp = SPELLS[id];
          const on = deck.includes(id);
          const n = inArmy(sp.element);
          return (
            <button
              key={id}
              className={`pal-item ${on ? 'sel' : ''}`}
              disabled={!on && deck.length >= max}
              onClick={() => onToggle(id)}
            >
              <span className="nm">
                {ELEMENT_INFO[sp.element].icon} {sp.name} · {spellCostLabel(sp)}
              </span>
              <div className="desc">{sp.text}</div>
              <div className="sub">{n > 0 ? `фигур этой стихии в армии: ${n}` : 'в армии нет фигур этой стихии'}</div>
            </button>
          );
        })}
      </div>
      <div className="row" style={{ marginTop: 6 }}>
        <button className="btn" onClick={onRandom}>
          🎲 Чары под армию
        </button>
      </div>
    </div>
  );
}

/** Чары в бою: свои — кнопками, соперника — списком. */
export function SpellPanel({
  state,
  canCast,
  active,
  prompt,
  onCast,
  onCancel,
}: {
  state: GameState;
  canCast: boolean;
  active: SpellId | null;
  prompt: string | null;
  onCast: (id: SpellId) => void;
  onCancel: () => void;
}) {
  const me: PlayerId = state.current;
  const foe: PlayerId = me === 0 ? 1 : 0;
  if (state.spells[0].length === 0 && state.spells[1].length === 0) return null;
  return (
    <div className="card">
      <h3>
        Чары мага <span className="hint">· {PLAYER_NAME[me].toLowerCase()}</span>
      </h3>
      {state.spells[me].length === 0 && <div className="hint">Колода пуста.</div>}
      {state.spells[me].map((id) => {
        const sp = SPELLS[id];
        const err = canCast ? spellError(state, me, id) : 'Сейчас ход компьютера';
        const on = active === id;
        return (
          <button
            key={id}
            className={`ability-btn spell-btn ${on ? 'on' : ''}`}
            disabled={!on && !!err}
            title={err ?? ''}
            onClick={() => (on ? onCancel() : onCast(id))}
          >
            <b>
              ✴ {sp.name} · {spellCostLabel(sp)}{' '}
              <span className="hint">(есть {state.mana[me][sp.element]})</span>
            </b>
            <div>{sp.text}</div>
            {err && canCast && <div className="hint">{err}</div>}
          </button>
        );
      })}
      {active && prompt && (
        <div className="prompt">
          {prompt}{' '}
          <button className="btn small" onClick={onCancel}>
            Отмена
          </button>
        </div>
      )}
      {state.spells[foe].length > 0 && (
        <div className="hint" style={{ marginTop: 6 }}>
          Чары соперника:{' '}
          <LogText
            text={state.spells[foe]
              .map((id) => `${SPELLS[id].name} (${spellCostLabel(SPELLS[id])}, у него ${state.mana[foe][SPELLS[id].element]})`)
              .join(', ')}
          />
        </div>
      )}
    </div>
  );
}
