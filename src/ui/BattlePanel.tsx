import { useState } from 'react';
import {
  abilityCostLabel,
  abilityError,
  ABILITIES,
  armorParts,
  atkParts,
  onOwnNode,
  ELEMENT_INFO,
  ELEMENTS,
  getDef,
  incomePreview,
  nodeIncome,
  PLAYER_NAME,
  TRAITS,
  type AbilityId,
  type Element,
  type GameState,
  type Piece,
  type PlayerId,
  type StatPart,
} from '../engine';
import { attackText, kingCapNote, MAGIC_NOTE, moveText, statuses } from './format';
import { ShieldIcon, SwordIcon, Tip } from './icons';
import { ArtTile } from './PieceArt';

/** Бонусы к характеристике: зелёное «+1» (красное «−1») с подсказкой о причине. */
function Bonuses({ parts }: { parts: StatPart[] }) {
  return (
    <>
      {parts.map((p) => (
        <Tip key={p.why} text={p.why} className={p.amount > 0 ? 'plus' : 'minus'}>
          {p.amount > 0 ? `+${p.amount}` : `−${-p.amount}`}
        </Tip>
      ))}
    </>
  );
}

export function ManaTable({
  state,
  onDebug,
}: {
  state: GameState;
  onDebug: (player: PlayerId, element: Element, delta: number) => void;
}) {
  const [shown, setShown] = useState<Element | null>(null);
  return (
    <div className="card">
      <h3>Мана</h3>
      <table className="mana">
        <thead>
          <tr>
            <th />
            {ELEMENTS.map((e) => (
              <th key={e}>
                <button
                  className={`el-btn ${shown === e ? 'on' : ''}`}
                  title={`${ELEMENT_INFO[e].name} — нажмите для описания`}
                  onClick={() => setShown(shown === e ? null : e)}
                >
                  {ELEMENT_INFO[e].icon}
                </button>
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
      {shown && <ElementCard state={state} element={shown} onClose={() => setShown(null)} />}
      <div className="hint">
        Нажмите на значок стихии — её описание. Зелёное «+N» — доход в начале следующего хода игрока. ▲▼ — правка
        для тестов.
      </div>
    </div>
  );
}

function ElementCard({ state, element, onClose }: { state: GameState; element: Element; onClose: () => void }) {
  const info = ELEMENT_INFO[element];
  const trait = TRAITS[element];
  const count = (p: PlayerId) => state.pieces.filter((pc) => pc.owner === p && pc.element === element).length;
  const onNode = (p: PlayerId) =>
    state.pieces.filter((pc) => pc.owner === p && pc.element === element && onOwnNode(state, pc)).length;
  return (
    <div className="el-card" style={{ borderColor: info.color, background: info.color + '55' }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <b>
          {info.icon} {info.name}
        </b>
        <button className="btn small" onClick={onClose}>
          ✕
        </button>
      </div>
      <div>
        <b>Черта «{trait.name}»</b>: {trait.text}
      </div>
      <div className="hint" style={{ color: '#444' }}>
        Мана этой стихии тратится на магию фигур этой стихии. Доход: за каждую свою фигуру этой стихии на узле{' '}
        {info.icon} {LAYOUT_INCOME[state.settings.nodeLayout]}
        {state.settings.kingIncome ? ` и +1, если король этой стихии` : ''}.
      </div>
      <div className="hint" style={{ color: '#444' }}>
        Фигур этой стихии: синий {count(0)} (на своих узлах {onNode(0)}), красный {count(1)} (на своих узлах{' '}
        {onNode(1)}).
      </div>
    </div>
  );
}

const LAYOUT_INCOME = {
  all: '+1',
  center: '+1 (узлы есть только в рядах 3–6)',
  tiered: '+2 в рядах 3–6 и +1 в рядах 1, 2, 7, 8',
} as const;

/** Доход фигуры на своём узле (с учётом особого дохода, например у Гнома-шахтёра). */
function incomeOf(state: GameState, piece: Piece): number {
  return (getDef(piece.defId).passive.income ?? 1) + nodeIncome(state, piece.y) - 1;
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
  const parts = atkParts(state, piece);
  const aParts = armorParts(state, piece);
  const match = onOwnNode(state, piece);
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
        <span className="stat atk-stat">
          <SwordIcon /> Атк {piece.atk}
          <Bonuses parts={parts} />
        </span>
        <span className="stat hp-stat">
          <ShieldIcon /> HP {piece.hp}/{piece.maxHp}
        </span>
        {(piece.armor > 0 || aParts.length > 0) && (
          <span className="stat">
            Броня {piece.armor}
            <Bonuses parts={aParts} />
          </span>
        )}
      </div>
      {match && piece.element && (
        <div className="match-note">
          ✨ Стоит на узле своей стихии ({ELEMENT_INFO[piece.element].icon}): +1 Атк и +
          {incomeOf(state, piece)} маны каждый ход
        </div>
      )}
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
      {def.abilities.length > 0 && (
        <div className="hint magic-note">
          {MAGIC_NOTE} {kingCapNote(state.settings.kingMagicCap)}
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
