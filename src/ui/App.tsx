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
  SPELLS,
  spellTargets,
  standardArmyActions,
  suggestSpells,
  type AbilityId,
  type Action,
  type AiResult,
  type GameState,
  type PieceType,
  type Pos,
  type Settings,
  type SpellId,
} from '../engine';
import { Board, type CellMarks } from './Board';
import { LogText } from './glossary';
import { computeFx, FX_DURATION_MS, type Fx } from './effects';
import { ManaTable, PieceInfo } from './BattlePanel';
import { HelpContent, Modal, SettingsForm } from './Modals';
import type { AiRequest, AiResponse } from './aiWorker';
import { downloadText, loadAutosave, logAsText, parseSave, saveAutosave, serializeState } from './storage';
import { SetupPanel, type SetupTab } from './SetupPanel';
import { SpellPanel, SpellPicker } from './SpellViews';
import './styles.css';

const NO_MARKS: CellMarks = { moves: [], targets: [], ability: [], chosen: [] };
const randomSeed = () => Math.floor(Math.random() * 1_000_000_000);

/** Ход сейчас за компьютером (в бою или при расстановке). */
function aiControls(st: GameState): boolean {
  const { vsAi, aiPlayer } = st.settings;
  if (!vsAi) return false;
  return (st.phase === 'battle' && st.current === aiPlayer) || (st.phase === 'setup' && st.setupPlayer === aiPlayer);
}

/** Клетки, затронутые действием, — чтобы подсветить ход компьютера. */
function actionCells(st: GameState, a: Action): Pos[] {
  const from = (id: number) => {
    const pc = pieceById(st, id);
    return pc ? [{ x: pc.x, y: pc.y }] : [];
  };
  switch (a.type) {
    case 'move':
      return [...from(a.pieceId), { x: a.x, y: a.y }];
    case 'attack':
      return [...from(a.pieceId), ...from(a.targetId)];
    case 'ability':
      return [...from(a.pieceId), ...a.targets];
    case 'spell':
      return a.targets;
    default:
      return [];
  }
}

function pickRandom(type: PieceType): string {
  const options = PIECE_DEFS.filter((d) => d.type === type);
  return options[Math.floor(Math.random() * options.length)].id;
}

/**
 * Действия «поставить армию»: убрать свои фигуры, расставить новые и, если колода чар пуста
 * (или always), подобрать чары под получившуюся армию.
 */
function armyActions(base: GameState, army: Action[], always: boolean): Action[] {
  const owner = base.setupPlayer;
  const clear: Action[] = base.pieces.filter((p) => p.owner === owner).map((p) => ({ type: 'remove', x: p.x, y: p.y }));
  const actions = [...clear, ...arrangeOnNodes(base, owner, army)];
  if (!always && base.spells[owner].length > 0) return actions;
  let after = base;
  for (const a of actions) after = applyAction(after, a);
  return [...actions, { type: 'setSpells', spells: suggestSpells(after, owner) }];
}

const AI_TIME_MS = 3000;
const AI_MIN_DELAY_MS = 500;

interface AbilityMode {
  id: AbilityId;
  chosen: Pos[];
}

export function App() {
  const [history, setHistory] = useState<GameState[]>(() => [loadAutosave() ?? createGame({ seed: randomSeed() })]);
  const state = history[history.length - 1];
  const [selectedId, setSelectedId] = useState<number | null>(null);
  /** Фигура под мышью. Когда мышь уходит с фигур, карточка показывает выбранную фигуру, а если её нет — последнюю наведённую (чтобы панель справа не прыгала). */
  const [hoveredId, setHoveredId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<SetupTab>('fire');
  const [placeDefId, setPlaceDefId] = useState('fire_king');
  const [ability, setAbility] = useState<AbilityMode | null>(null);
  const [spell, setSpell] = useState<{ id: SpellId; chosen: Pos[] } | null>(null);
  const [modal, setModal] = useState<'settings' | 'help' | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [thinking, setThinking] = useState(false);
  const [aiInfo, setAiInfo] = useState<AiResult | null>(null);
  const [lastAi, setLastAi] = useState<Pos[]>([]);
  const [fx, setFx] = useState<Fx | null>(null);
  const fxSeq = useRef(0);
  const worker = useRef<Worker | null>(null);
  const requestId = useRef(0);
  const aiTurn = aiControls(state);

  useEffect(() => saveAutosave(state), [state]);
  useEffect(() => {
    if (!fx) return;
    const t = setTimeout(() => setFx(null), FX_DURATION_MS);
    return () => clearTimeout(t);
  }, [fx]);

  /** Запустить короткую анимацию одного действия боя. */
  function animate(before: GameState, after: GameState, actions: Action[]) {
    if (actions.length === 1) setFx(computeFx(before, after, actions[0], ++fxSeq.current));
  }

  /** Применить действия компьютера, если за это время позиция не изменилась (не было «Отменить»). */
  function applyAi(base: GameState, actions: Action[], cells: Pos[]) {
    let next = base;
    try {
      for (const a of actions) next = applyAction(next, a);
    } catch (e) {
      console.error('Компьютер предложил недопустимое действие', e);
      return;
    }
    setHistory((h) => (h[h.length - 1] !== base ? h : [...h, next]));
    setLastAi(cells);
    animate(base, next, actions);
  }

  // Ход компьютера.
  useEffect(() => {
    if (!aiControls(state)) return;
    const id = ++requestId.current;
    const base = state;
    if (base.phase === 'setup') {
      const t = setTimeout(() => {
        const army = armyActions(base, standardArmyActions(base.setupPlayer, pickRandom), true);
        applyAi(base, [...army, { type: 'finishSetup' }], []);
      }, 300);
      return () => clearTimeout(t);
    }
    const w = (worker.current ??= new Worker(new URL('./aiWorker.ts', import.meta.url), { type: 'module' }));
    const started = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    setThinking(true);
    w.onmessage = (e: MessageEvent<AiResponse>) => {
      if (e.data.id !== requestId.current) return;
      timer = setTimeout(() => {
        if (id !== requestId.current) return;
        setThinking(false);
        const r = e.data.result;
        if (!r) {
          setError(`Компьютер не смог выбрать ход: ${e.data.error ?? 'неизвестная ошибка'}`);
          return;
        }
        setAiInfo(r);
        applyAi(base, [r.action], actionCells(base, r.action));
      }, Math.max(0, AI_MIN_DELAY_MS - (Date.now() - started)));
    };
    const req: AiRequest = { id, state: { ...base, log: [] }, depth: base.settings.aiDepth, timeMs: AI_TIME_MS };
    w.postMessage(req);
    return () => {
      requestId.current++;
      if (timer) clearTimeout(timer);
      setThinking(false);
    };
  }, [state]);

  useEffect(() => () => worker.current?.terminate(), []);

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
    animate(state, next, actions);
    return true;
  }

  function resetUi() {
    setSelectedId(null);
    setAbility(null);
    setSpell(null);
    setError(null);
  }

  function undo() {
    // Против компьютера откатываемся до своего хода (ходы компьютера пропускаем).
    setHistory((h) => {
      if (h.length < 2) return h;
      let n = h.slice(0, -1);
      while (n.length > 1 && aiControls(n[n.length - 1])) n = n.slice(0, -1);
      return n;
    });
    setLastAi([]);
    resetUi();
  }

  function toggleAi() {
    dispatch({ type: 'setSettings', settings: { vsAi: !state.settings.vsAi } });
  }

  function newGame() {
    setHistory([createGame({ seed: randomSeed(), settings: state.settings })]);
    setLastAi([]);
    setAiInfo(null);
    resetUi();
  }

  // Во время дополнительного действия выбрана только «ускоренная» фигура.
  const activeId = state.bonus ? state.bonus.pieceId : selectedId;
  const selected = activeId !== null ? pieceById(state, activeId) ?? null : null;
  const canCommand = !!selected && state.phase === 'battle' && selected.owner === state.current && !aiTurn;

  const marks = useMemo<CellMarks>(() => {
    if (spell && state.phase === 'battle') {
      return { ...NO_MARKS, ability: spellTargets(state, state.current, spell.id, spell.chosen), chosen: spell.chosen };
    }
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
  }, [state, selected, canCommand, ability, spell]);

  function startAbility(id: AbilityId) {
    if (!selected) return;
    if (ABILITIES[id].steps.length === 0) {
      if (dispatch({ type: 'ability', pieceId: selected.id, abilityId: id, targets: [] })) resetUi();
      return;
    }
    setAbility({ id, chosen: [] });
    setError(null);
  }

  function startSpell(id: SpellId) {
    setSelectedId(null);
    setAbility(null);
    setError(null);
    if (SPELLS[id].steps.length === 0) {
      if (dispatch({ type: 'spell', spellId: id, targets: [] })) resetUi();
      return;
    }
    setSpell({ id, chosen: [] });
  }

  function toggleSpell(id: SpellId) {
    const deck = state.spells[state.setupPlayer];
    dispatch({ type: 'setSpells', spells: deck.includes(id) ? deck.filter((x) => x !== id) : [...deck, id] });
  }

  function onCellClick(p: Pos) {
    const pc = pieceAt(state, p);
    if (aiTurn) {
      setSelectedId(pc ? pc.id : null);
      return;
    }
    if (state.phase === 'setup') {
      if (pc) dispatch({ type: 'remove', ...p });
      else dispatch({ type: 'place', defId: placeDefId, ...p });
      return;
    }
    if (state.phase !== 'battle') return;

    if (spell) {
      if (!marks.ability.some((m) => samePos(m, p))) {
        setError('Выберите подсвеченную клетку или нажмите «Отмена»');
        return;
      }
      const chosen = [...spell.chosen, p];
      if (chosen.length === SPELLS[spell.id].steps.length) {
        if (dispatch({ type: 'spell', spellId: spell.id, targets: chosen })) resetUi();
      } else {
        setSpell({ ...spell, chosen });
      }
      return;
    }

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
  function pickFromTab(type: PieceType, index: number): string {
    const options = tab === 'plain' ? PLAIN_DEFS.filter((d) => d.type === type) : PIECE_DEFS.filter((d) => d.element === tab && d.type === type);
    return options[index % options.length].id;
  }
  function clearOwn(): Action[] {
    return state.pieces.filter((p) => p.owner === state.setupPlayer).map((p) => ({ type: 'remove', x: p.x, y: p.y }));
  }

  const hovered = hoveredId !== null ? pieceById(state, hoveredId) ?? null : null;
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
        <button className="btn" title="Сохранить позицию в файл" onClick={() => downloadText(`magic-chess-turn${state.turn}.json`, serializeState(state))}>
          💾 <span className="lbl lbl2">Сохранить</span>
        </button>
        <button className="btn" title="Загрузить позицию из файла" onClick={() => fileInput.current?.click()}>
          📂 <span className="lbl lbl2">Загрузить</span>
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
        <button className="btn" title="Скачать лог партии" onClick={() => downloadText(`magic-chess-log-turn${state.turn}.txt`, logAsText(state))}>
          📜 <span className="lbl lbl2">Лог в файл</span>
        </button>
        <button
          className={`btn ${state.settings.vsAi ? 'active' : ''}`}
          onClick={toggleAi}
          title={state.settings.vsAi ? 'Играем против компьютера — нажмите, чтобы играть вдвоём' : 'Играть против компьютера'}
        >
          🤖 <span className="lbl">{state.settings.vsAi ? 'Компьютер: вкл' : 'Против компьютера'}</span>
        </button>
        <button className="btn" onClick={() => setModal('settings')} title="Настройки партии">
          ⚙️
        </button>
        <button className="btn" onClick={() => setModal('help')}>
          ❓ <span className="lbl">Правила</span>
        </button>
        <span className="spacer" />
        <span className="hint">прототип · v0.11.1</span>
      </div>

      <div className="layout">
        <div className="board-area">
          <Board
            state={state}
            selectedId={activeId}
            marks={marks}
            onCellClick={onCellClick}
            canDrag={(p) => state.phase === 'setup' && !aiTurn && pieceAt(state, p)?.owner === state.setupPlayer}
            onDrop={(from, to) => dispatch({ type: 'relocate', from, to })}
            lastMove={lastAi}
            fx={fx}
            onHover={(pc) => (pc ? setHoveredId(pc.id) : selected && setHoveredId(null))}
          />
        </div>
        {state.phase !== 'setup' && (
          <div className="mana-area">
            <ManaTable state={state} onDebug={(player, element, delta) => dispatch({ type: 'debugMana', player, element, delta })} />
          </div>
        )}

        <div className="panel">
          {state.phase === 'setup' && aiTurn && (
            <div className={`turn-banner p${state.setupPlayer}`}>🤖 Компьютер расставляет фигуры…</div>
          )}
          {state.phase === 'setup' && !aiTurn && (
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
              onRandomArmy={() => dispatch(...armyActions(state, standardArmyActions(state.setupPlayer, pickRandom), false))}
              onElementArmy={() => dispatch(...armyActions(state, standardArmyActions(state.setupPlayer, pickFromTab), false))}
              onClear={() => dispatch(...clearOwn())}
              onNewBoard={() => dispatch({ type: 'regenerateNodes', seed: randomSeed() })}
              onFinish={() => dispatch({ type: 'finishSetup' })}
              onSettings={() => setModal('settings')}
            />
          )}
          {state.phase === 'setup' && !aiTurn && (
            <SpellPicker
              state={state}
              onToggle={toggleSpell}
              onRandom={() => dispatch({ type: 'setSpells', spells: suggestSpells(state, state.setupPlayer) })}
            />
          )}

          {state.phase === 'battle' && (
            <div className={`turn-banner p${state.current}`}>
              Ход {state.turn}: {PLAYER_NAME[state.current]}
              {state.settings.vsAi && (state.current === state.settings.aiPlayer ? ' — компьютер' : ' — вы')}
              {thinking && <div className="bonus-note">🤖 Компьютер думает…</div>}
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
                <SpellPanel
                  state={state}
                  canCast={!aiTurn}
                  active={spell?.id ?? null}
                  prompt={spell ? SPELLS[spell.id].prompts[spell.chosen.length] ?? null : null}
                  onCast={startSpell}
                  onCancel={() => setSpell(null)}
                />
              )}
              {state.phase === 'battle' && (
                <div className="row">
                  <button className="btn" disabled={aiTurn} onClick={() => dispatch({ type: 'skip' }) && resetUi()}>
                    {state.bonus ? 'Завершить ход' : 'Пропустить ход'}
                  </button>
                  <span className="hint">
                    Зелёная точка — ход, красный круг — атака, фиолетовая рамка — цель способности. Золотое кольцо —
                    фигура на узле своей стихии.
                    {state.settings.vsAi && ' Оранжевая рамка — последний ход компьютера.'}
                    {aiInfo &&
                      ` Компьютер просчитал ${aiInfo.depth} ${aiInfo.depth === 1 ? 'действие' : 'действия'} вперёд за ${(aiInfo.ms / 1000).toFixed(1)} с${aiInfo.ties > 1 ? `, выбрал случайно из ${aiInfo.ties} равных` : ''}.`}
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
                  <LogText text={e.text} />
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
