import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ABILITIES,
  abilityTargets,
  applyAction,
  arrangeOnNodes,
  attackTargets,
  createGame,
  getDef,
  legalMoves,
  PIECE_DEFS,
  PLAIN_DEFS,
  pieceAt,
  pieceById,
  PLAYER_NAME,
  RuleError,
  samePos,
  standardArmyActions,
  type AbilityId,
  type Action,
  type GameState,
  type Piece,
  type PieceType,
  type Pos,
  type Settings,
} from '../engine';
import { Board, type CellMarks } from './Board';
import { ManaTable, PieceInfo } from './BattlePanel';
import { HelpContent, Modal, SettingsForm } from './Modals';
import { downloadText, loadAutosave, logAsText, parseSave, saveAutosave, serializeState } from './storage';
import { SetupPanel, type SetupTab } from './SetupPanel';
import './styles.css';

const NO_MARKS: CellMarks = { moves: [], targets: [], ability: [], chosen: [] };
const randomSeed = () => Math.floor(Math.random() * 1_000_000_000);

interface AbilityMode {
  id: AbilityId;
  chosen: Pos[];
}

export function App() {
  const [history, setHistory] = useState<GameState[]>(() => [loadAutosave() ?? createGame({ seed: randomSeed() })]);
  const state = history[history.length - 1];
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [hovered, setHovered] = useState<Piece | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<SetupTab>('fire');
  const [placeDefId, setPlaceDefId] = useState('fire_king');
  const [ability, setAbility] = useState<AbilityMode | null>(null);
  const [modal, setModal] = useState<'settings' | 'help' | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => saveAutosave(state), [state]);

  async function loadFile(file: File) {
    try {
      const loaded = parseSave(await file.text());
      setHistory([loaded]);
      resetUi();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось загрузить файл');
    }
  }

  function dispatch(...actions: Action[]): boolean {
    let next = state;
    try {
      for (const a of actions) next = applyAction(next, a);
    } catch (e) {
      if (e instanceof RuleError) {
        setError(e.message);
        return false;
      }
      throw e;
    }
    setHistory((h) => [...h, next]);
    setError(null);
    return true;
  }

  function resetUi() {
    setSelectedId(null);
    setAbility(null);
    setError(null);
  }

  function undo() {
    setHistory((h) => (h.length > 1 ? h.slice(0, -1) : h));
    resetUi();
  }

  function newGame() {
    setHistory([createGame({ seed: randomSeed(), settings: state.settings })]);
    resetUi();
  }

  // Во время дополнительного действия выбрана только «ускоренная» фигура.
  const activeId = state.bonus ? state.bonus.pieceId : selectedId;
  const selected = activeId !== null ? pieceById(state, activeId) ?? null : null;
  const canCommand = !!selected && state.phase === 'battle' && selected.owner === state.current;

  const marks = useMemo<CellMarks>(() => {
    if (!selected || !canCommand) return NO_MARKS;
    if (ability) {
      return { ...NO_MARKS, ability: abilityTargets(state, selected, ability.id, ability.chosen), chosen: ability.chosen };
    }
    const allow = state.bonus?.allow ?? 'any';
    return {
      ...NO_MARKS,
      moves: allow === 'attack' ? [] : legalMoves(state, selected),
      targets: allow === 'move' ? [] : attackTargets(state, selected),
    };
  }, [state, selected, canCommand, ability]);

  function startAbility(id: AbilityId) {
    if (!selected) return;
    if (ABILITIES[id].steps.length === 0) {
      if (dispatch({ type: 'ability', pieceId: selected.id, abilityId: id, targets: [] })) resetUi();
      return;
    }
    setAbility({ id, chosen: [] });
    setError(null);
  }

  function onCellClick(p: Pos) {
    const pc = pieceAt(state, p);
    if (state.phase === 'setup') {
      if (pc) dispatch({ type: 'remove', ...p });
      else dispatch({ type: 'place', defId: placeDefId, ...p });
      return;
    }
    if (state.phase !== 'battle') return;

    if (ability && selected) {
      if (!marks.ability.some((m) => samePos(m, p))) {
        setError('Выберите подсвеченную клетку или нажмите «Отмена»');
        return;
      }
      const chosen = [...ability.chosen, p];
      if (chosen.length === ABILITIES[ability.id].steps.length) {
        if (dispatch({ type: 'ability', pieceId: selected.id, abilityId: ability.id, targets: chosen })) resetUi();
      } else {
        setAbility({ ...ability, chosen });
      }
      return;
    }

    if (selected && canCommand && marks.moves.some((m) => samePos(m, p))) {
      if (dispatch({ type: 'move', pieceId: selected.id, ...p })) resetUi();
      return;
    }
    if (selected && canCommand && pc && marks.targets.some((m) => samePos(m, p))) {
      if (dispatch({ type: 'attack', pieceId: selected.id, targetId: pc.id })) resetUi();
      return;
    }
    if (state.bonus) {
      setError('Сейчас дополнительное действие подсвеченной фигуры — или нажмите «Завершить ход»');
      return;
    }
    if (pc && pc.owner === state.current && pc.type !== 'S') {
      setSelectedId(pc.id === selectedId ? null : pc.id);
      setError(null);
      return;
    }
    setSelectedId(pc ? pc.id : null);
  }

  // ---------- расстановка
  function pickRandom(type: PieceType): string {
    const options = PIECE_DEFS.filter((d) => d.type === type);
    return options[Math.floor(Math.random() * options.length)].id;
  }
  function pickFromTab(type: PieceType, index: number): string {
    const options = tab === 'plain' ? PLAIN_DEFS.filter((d) => d.type === type) : PIECE_DEFS.filter((d) => d.element === tab && d.type === type);
    return options[index % options.length].id;
  }
  function clearOwn(): Action[] {
    return state.pieces.filter((p) => p.owner === state.setupPlayer).map((p) => ({ type: 'remove', x: p.x, y: p.y }));
  }

  const infoPiece = hovered ?? selected;
  const abilityPrompt =
    ability && selected ? ABILITIES[ability.id].prompts[ability.chosen.length] ?? null : null;

  return (
    <div className="app">
      <div className="topbar">
        <h1>Магические шахматы</h1>
        <button className="btn" onClick={undo} disabled={history.length < 2}>
          ↶ <span className="lbl">Отменить</span>
        </button>
        <button className="btn" onClick={newGame} title="Новая партия">
          🆕 <span className="lbl">Новая партия</span>
        </button>
        <button className="btn" onClick={() => downloadText(`magic-chess-turn${state.turn}.json`, serializeState(state))}>
          💾 <span className="lbl">Сохранить</span>
        </button>
        <button className="btn" onClick={() => fileInput.current?.click()}>
          📂 <span className="lbl">Загрузить</span>
        </button>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          style={{ display: 'none' }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void loadFile(f);
            e.target.value = '';
          }}
        />
        <button className="btn" onClick={() => downloadText(`magic-chess-log-turn${state.turn}.txt`, logAsText(state))}>
          📜 <span className="lbl">Лог в файл</span>
        </button>
        <button className="btn" onClick={() => setModal('settings')} title="Настройки партии">
          ⚙️
        </button>
        <button className="btn" onClick={() => setModal('help')}>
          ❓ <span className="lbl">Правила</span>
        </button>
        <span className="spacer" />
        <span className="hint">прототип · v0.6</span>
      </div>

      <div className="layout">
        <div className="board-area">
          <Board
            state={state}
            selectedId={activeId}
            marks={marks}
            onCellClick={onCellClick}
            onHover={(pc) => setHovered(pc)}
          />
        </div>
        {state.phase !== 'setup' && (
          <div className="mana-area">
            <ManaTable state={state} onDebug={(player, element, delta) => dispatch({ type: 'debugMana', player, element, delta })} />
          </div>
        )}

        <div className="panel">
          {state.phase === 'setup' && (
            <SetupPanel
              state={state}
              tab={tab}
              onTab={(t) => {
                setTab(t);
                const first = t === 'plain' ? PLAIN_DEFS[0] : PIECE_DEFS.find((d) => d.element === t);
                if (first) setPlaceDefId(first.id);
              }}
              placeDefId={placeDefId}
              onPick={setPlaceDefId}
              onRandomArmy={() =>
                dispatch(...clearOwn(), ...arrangeOnNodes(state, state.setupPlayer, standardArmyActions(state.setupPlayer, pickRandom)))
              }
              onElementArmy={() =>
                dispatch(...clearOwn(), ...arrangeOnNodes(state, state.setupPlayer, standardArmyActions(state.setupPlayer, pickFromTab)))
              }
              onClear={() => dispatch(...clearOwn())}
              onNewBoard={() => dispatch({ type: 'regenerateNodes', seed: randomSeed() })}
              onFinish={() => dispatch({ type: 'finishSetup' })}
              onSettings={() => setModal('settings')}
            />
          )}

          {state.phase === 'battle' && (
            <div className={`turn-banner p${state.current}`}>
              Ход {state.turn}: {PLAYER_NAME[state.current]}
              {state.bonus && <div className="bonus-note">Дополнительное действие: {state.bonus.allow === 'move' ? 'только ход' : state.bonus.allow === 'attack' ? 'только атака' : 'ход или атака'}</div>}
            </div>
          )}
          {state.phase === 'over' && state.winner !== null && (
            <div className="turn-banner over">
              Победа: {PLAYER_NAME[state.winner]}!{' '}
              <button className="btn small" onClick={newGame}>
                Ещё партия
              </button>
            </div>
          )}

          {error && <div className="error">{error}</div>}

          {state.phase !== 'setup' && (
            <>
              <PieceInfo
                state={state}
                piece={ability ? selected : infoPiece}
                canCommand={!!infoPiece && infoPiece.id === selected?.id && canCommand && !state.bonus}
                activeAbility={ability?.id ?? null}
                prompt={abilityPrompt}
                onAbility={startAbility}
                onCancelAbility={() => setAbility(null)}
                onDebugHp={(delta) => infoPiece && dispatch({ type: 'debugHp', pieceId: infoPiece.id, delta })}
              />
              {state.phase === 'battle' && (
                <div className="row">
                  <button className="btn" onClick={() => dispatch({ type: 'skip' }) && resetUi()}>
                    {state.bonus ? 'Завершить ход' : 'Пропустить ход'}
                  </button>
                  <span className="hint">
                    Зелёная точка — ход, красный круг — атака, фиолетовая рамка — цель способности. Золотое кольцо —
                    фигура на узле своей стихии.
                  </span>
                </div>
              )}
              {state.limbo.length > 0 && (
                <div className="card">
                  <h3>Вне поля</h3>
                  {state.limbo.map((l) => (
                    <div key={l.piece.id} className="hint">
                      {getDef(l.piece.defId).name} ({PLAYER_NAME[l.piece.owner].toLowerCase()}) — вернётся в начале
                      хода владельца
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          <div className="card">
            <h3>Лог</h3>
            <div className="log">
              {[...state.log].reverse().map((e, i) => (
                <div key={state.log.length - i} className={`k-${e.kind}`}>
                  {e.turn > 0 && <span className="t">{e.turn}</span>}
                  {e.text}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {modal === 'help' && (
        <Modal title="Правила (кратко)" onClose={() => setModal(null)}>
          <HelpContent />
        </Modal>
      )}
      {modal === 'settings' && (
        <Modal title="Настройки партии" onClose={() => setModal(null)}>
          <SettingsForm
            settings={state.settings}
            onChange={(s: Partial<Settings>) => dispatch({ type: 'setSettings', settings: s })}
          />
        </Modal>
      )}
    </div>
  );
}
