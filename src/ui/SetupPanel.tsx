import {
  ARMY_QUOTA,
  countByType,
  ELEMENT_INFO,
  ELEMENTS,
  PIECE_DEFS,
  PLAIN_DEFS,
  PLAYER_NAME,
  TRAITS,
  type Element,
  type GameState,
} from '../engine';
import { abilityLines, attackText, MAGIC_NOTE, moveText } from './format';
import { ShieldIcon, SwordIcon } from './icons';
import { ArtTile } from './PieceArt';

export type SetupTab = Element | 'plain';

interface Props {
  state: GameState;
  tab: SetupTab;
  onTab: (t: SetupTab) => void;
  placeDefId: string;
  onPick: (defId: string) => void;
  onRandomArmy: () => void;
  onElementArmy: () => void;
  onClear: () => void;
  onNewBoard: () => void;
  onFinish: () => void;
  onSettings: () => void;
}

export function SetupPanel(p: Props) {
  const { state, tab } = p;
  const counts = countByType(state, state.setupPlayer);
  const defs = tab === 'plain' ? PLAIN_DEFS : PIECE_DEFS.filter((d) => d.element === tab);
  return (
    <>
      <div className={`turn-banner p${state.setupPlayer}`}>
        Расстановка: {PLAYER_NAME[state.setupPlayer]} ({state.setupPlayer === 0 ? 'ряды 1–2' : 'ряды 7–8'})
      </div>
      <div className="card">
        <h3>Фигуры</h3>
        <div className="el-tabs">
          {ELEMENTS.map((e) => (
            <button key={e} className={`el-tab ${tab === e ? 'sel' : ''}`} onClick={() => p.onTab(e)}>
              {ELEMENT_INFO[e].icon} {ELEMENT_INFO[e].name}
            </button>
          ))}
          <button className={`el-tab ${tab === 'plain' ? 'sel' : ''}`} onClick={() => p.onTab('plain')}>
            Без стихии
          </button>
        </div>
        {tab !== 'plain' && (
          <p className="hint" style={{ margin: '6px 0' }}>
            Черта «{TRAITS[tab].name}»: {TRAITS[tab].text}
          </p>
        )}
        <p className="hint magic-note">✦ {MAGIC_NOTE}</p>
        <div className="palette">
          {defs.map((d) => {
            const full = counts[d.type] >= ARMY_QUOTA[d.type];
            return (
              <button
                key={d.id}
                className={`pal-item ${p.placeDefId === d.id ? 'sel' : ''}`}
                onClick={() => p.onPick(d.id)}
                title={[moveText(d.move), d.text, ...abilityLines(d)].filter(Boolean).join('\n')}
              >
                <ArtTile defId={d.id} size={48} />
                <span className="nm">{d.name}</span>
                <div className="sub">
                  <SwordIcon /> {d.atk} · <ShieldIcon /> {d.hp}
                  {d.armor ? ` · Броня ${d.armor}` : ''} ·{' '}
                  <span style={{ color: full ? '#c4281c' : undefined }}>
                    {counts[d.type]}/{ARMY_QUOTA[d.type]}
                  </span>
                </div>
                <div className="sub">Ход: {moveText(d.move)}</div>
                {d.attack.kind !== d.move.kind && <div className="sub">Атака: {attackText(d.attack)}</div>}
                {d.text && (
                  <div className="desc">
                    <b>Свойство:</b> {d.text}
                  </div>
                )}
                {abilityLines(d).map((l) => (
                  <div key={l} className="desc ab">
                    <b>✦ Магия:</b> {l}
                  </div>
                ))}
              </button>
            );
          })}
        </div>
        <p className="hint">
          Клик по клетке в подсвеченных рядах — поставить выбранную фигуру. Клик по своей фигуре — убрать, перетаскивание — переставить (на свою фигуру — поменять местами). Обязателен
          король; лимиты как в шахматах.
        </p>
        <div className="row">
          <button className="btn" onClick={p.onRandomArmy} title="Случайные фигуры, расставленные по возможности на узлы своей стихии">
            🎲 Случайная армия
          </button>
          <button className="btn" onClick={p.onElementArmy} disabled={tab === 'plain' && false}>
            Армия вкладки «{tab === 'plain' ? 'Без стихии' : ELEMENT_INFO[tab].name}»
          </button>
          <button className="btn" onClick={p.onClear}>
            Очистить
          </button>
        </div>
        <div className="row" style={{ marginTop: 6 }}>
          <button className="btn" onClick={p.onNewBoard}>
            🔄 Новое поле
          </button>
          <button className="btn" onClick={p.onSettings}>
            ⚙️ Настройки партии
          </button>
          <span className="spacer" style={{ flex: 1 }} />
          <button className="btn primary" onClick={p.onFinish}>
            Готово →
          </button>
        </div>
      </div>
    </>
  );
}
