import { useMemo, useState } from 'react';
import {
  ARMY_QUOTA,
  PIECE_TYPES,
  PLAYER_NAME,
  RuleError,
  TYPE_TEMPLATES,
  applyAction,
  attackTargets,
  countByType,
  createGame,
  legalMoves,
  pieceAt,
  pieceById,
  standardArmyActions,
  type Action,
  type GameState,
  type Piece,
  type PieceType,
  type Pos,
} from '../engine';
import { Board, type CellMarks } from './Board';
import { GLYPH } from './format';
import './styles.css';

const NO_MARKS: CellMarks = { moves: [], targets: [], ability: [], chosen: [] };

export function App() {
  const [history, setHistory] = useState<GameState[]>(() => [createGame()]);
  const state = history[history.length - 1];
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [placeType, setPlaceType] = useState<PieceType>('K');
  const [hovered, setHovered] = useState<Piece | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  function undo() {
    setHistory((h) => (h.length > 1 ? h.slice(0, -1) : h));
    setSelectedId(null);
    setError(null);
  }

  function newGame() {
    setHistory([createGame()]);
    setSelectedId(null);
    setError(null);
  }

  const selected = selectedId !== null ? pieceById(state, selectedId) ?? null : null;

  const marks = useMemo<CellMarks>(() => {
    if (state.phase !== 'battle' || !selected || selected.owner !== state.current) return NO_MARKS;
    return { ...NO_MARKS, moves: legalMoves(state, selected), targets: attackTargets(state, selected) };
  }, [state, selected]);

  function onCellClick(p: Pos) {
    const pc = pieceAt(state, p);
    if (state.phase === 'setup') {
      if (pc) dispatch({ type: 'remove', ...p });
      else dispatch({ type: 'place', pieceType: placeType, ...p });
      return;
    }
    if (state.phase !== 'battle') return;
    if (selected && marks.moves.some((m) => m.x === p.x && m.y === p.y)) {
      if (dispatch({ type: 'move', pieceId: selected.id, ...p })) setSelectedId(null);
      return;
    }
    if (selected && pc && marks.targets.some((m) => m.x === p.x && m.y === p.y)) {
      if (dispatch({ type: 'attack', pieceId: selected.id, targetId: pc.id })) setSelectedId(null);
      return;
    }
    if (pc && pc.owner === state.current) {
      setSelectedId(pc.id === selectedId ? null : pc.id);
      setError(null);
      return;
    }
    setSelectedId(null);
  }

  const counts = countByType(state, state.setupPlayer);
  const infoPiece = hovered ?? selected;

  return (
    <div className="app">
      <div className="topbar">
        <h1>Магические шахматы</h1>
        <button className="btn" onClick={undo} disabled={history.length < 2}>
          ↶ Отменить
        </button>
        <button className="btn" onClick={newGame}>
          Новая партия
        </button>
        <span className="spacer" />
        <span className="hint">прототип · этап 2</span>
      </div>

      <div className="layout">
        <Board state={state} selectedId={selectedId} marks={marks} onCellClick={onCellClick} onHover={setHovered} />

        <div className="panel">
          {state.phase === 'setup' && (
            <>
              <div className={`turn-banner p${state.setupPlayer}`}>Расстановка: {PLAYER_NAME[state.setupPlayer]}</div>
              <div className="card">
                <h3>Фигуры</h3>
                <div className="palette">
                  {PIECE_TYPES.map((t) => (
                    <button
                      key={t}
                      className={`pal-item ${placeType === t ? 'sel' : ''}`}
                      onClick={() => setPlaceType(t)}
                    >
                      <span className="gl">{GLYPH[t]}</span>
                      <span className="nm">{TYPE_TEMPLATES[t].name}</span>
                      <div className="sub">
                        HP {TYPE_TEMPLATES[t].hp} · Атк {TYPE_TEMPLATES[t].atk} · {counts[t]}/{ARMY_QUOTA[t]}
                      </div>
                    </button>
                  ))}
                </div>
                <p className="hint">
                  Клик по клетке в подсвеченных рядах — поставить выбранную фигуру. Клик по своей фигуре — убрать.
                </p>
                <div className="row">
                  <button className="btn" onClick={() => dispatch(...standardArmyActions(state.setupPlayer))}>
                    Шахматная расстановка
                  </button>
                  <button className="btn primary" onClick={() => dispatch({ type: 'finishSetup' })}>
                    Готово
                  </button>
                </div>
              </div>
            </>
          )}

          {state.phase === 'battle' && (
            <div className={`turn-banner p${state.current}`}>
              Ход {state.turn}: {PLAYER_NAME[state.current]}
            </div>
          )}
          {state.phase === 'over' && state.winner !== null && (
            <div className="turn-banner over">Победа: {PLAYER_NAME[state.winner]}!</div>
          )}

          {error && <div className="error">{error}</div>}

          {state.phase !== 'setup' && (
            <div className="card info">
              <h3>Фигура</h3>
              {infoPiece ? (
                <>
                  <div className="title">
                    {GLYPH[infoPiece.type]} {TYPE_TEMPLATES[infoPiece.type].name} ({PLAYER_NAME[infoPiece.owner]})
                  </div>
                  <div className="stats">
                    HP {infoPiece.hp}/{infoPiece.maxHp} · Атк {infoPiece.atk}
                  </div>
                </>
              ) : (
                <div className="hint">Наведите или выберите фигуру.</div>
              )}
              {state.phase === 'battle' && (
                <div className="row" style={{ marginTop: 8 }}>
                  <button className="btn" onClick={() => dispatch({ type: 'skip' }) && setSelectedId(null)}>
                    Пропустить ход
                  </button>
                </div>
              )}
              <p className="hint">Зелёная точка — ход, красный круг — цель атаки.</p>
            </div>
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
    </div>
  );
}
