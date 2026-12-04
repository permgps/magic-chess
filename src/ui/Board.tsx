import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { BOARD_SIZE, ELEMENT_INFO, nodeIncome, setupRows, type GameState, type Piece, type Pos } from '../engine';
import { boltStyle, pieceFxStyle, type Fx } from './effects';
import { PieceView } from './PieceView';

export interface CellMarks {
  moves: Pos[];
  targets: Pos[];
  ability: Pos[];
  chosen: Pos[];
}

interface Props {
  state: GameState;
  selectedId: number | null;
  marks: CellMarks;
  onCellClick: (p: Pos) => void;
  onHover: (piece: Piece | null, cell: Pos | null) => void;
  /** Клетки последнего хода компьютера. */
  lastMove?: Pos[];
  /** Эффекты последнего действия. */
  fx?: Fx | null;
  /** Можно ли тащить фигуру с этой клетки (расстановка). */
  canDrag?: (p: Pos) => boolean;
  /** Фигуру перетащили с клетки from на клетку to. */
  onDrop?: (from: Pos, to: Pos) => void;
}

interface Drag {
  from: Pos;
  id: number;
  sx: number;
  sy: number;
  cx: number;
  cy: number;
  /** Указатель сдвинулся достаточно: это перетаскивание, а не клик. */
  active: boolean;
}

const DRAG_THRESHOLD = 6;

const has = (list: Pos[], x: number, y: number) => list.some((p) => p.x === x && p.y === y);

export function Board(props: Props) {
  const { state, selectedId, marks, onCellClick, onHover, lastMove = [], fx: fxIn = null, canDrag, onDrop } = props;
  const boardRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  dragRef.current = drag;
  const dropRef = useRef(onDrop);
  dropRef.current = onDrop;
  /** После перетаскивания браузер может прислать click — его пропускаем. */
  const suppressClick = useRef(false);

  const cellAt = (cx: number, cy: number): Pos | null => {
    const b = boardRef.current;
    if (!b) return null;
    const r = b.getBoundingClientRect();
    const size = b.clientWidth / BOARD_SIZE;
    const x = Math.floor((cx - r.left - b.clientLeft) / size);
    const y = Math.floor((cy - r.top - b.clientTop) / size);
    return x >= 0 && x < BOARD_SIZE && y >= 0 && y < BOARD_SIZE ? { x, y } : null;
  };

  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) return;
    const move = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const active = d.active || Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > DRAG_THRESHOLD;
      setDrag({ ...d, cx: e.clientX, cy: e.clientY, active });
    };
    const up = (e: PointerEvent) => {
      const d = dragRef.current;
      setDrag(null);
      if (!d?.active) return;
      suppressClick.current = true;
      setTimeout(() => (suppressClick.current = false), 0);
      const to = cellAt(e.clientX, e.clientY);
      if (to && (to.x !== d.from.x || to.y !== d.from.y)) dropRef.current?.(d.from, to);
    };
    const cancel = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== 'Escape') return;
      setDrag(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', cancel);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', cancel);
    };
  }, [dragging]);

  const active = drag?.active ? drag : null;
  const dropCell = active ? cellAt(active.cx, active.cy) : null;
  const dropOk = !!dropCell && zoneOk(dropCell);
  function zoneOk(p: Pos) {
    if (!setupRows(state.setupPlayer).includes(p.y)) return false;
    const other = state.pieces.find((q) => q.x === p.x && q.y === p.y);
    return !other || other.owner === state.setupPlayer;
  }
  const draggedPiece = active ? state.pieces.find((p) => p.id === active.id) : undefined;

  const fx = fxIn && fxIn.after === state ? fxIn : null;
  const zone = state.phase === 'setup' ? setupRows(state.setupPlayer) : [];
  const pieceStyle = (id: number) => (fx ? pieceFxStyle(fx, id) ?? undefined : undefined);
  const pieceKey = (id: number) => (pieceStyle(id) ? `${id}-${fx!.seq}` : `${id}`);
  const cells = [];
  for (let y = 0; y < BOARD_SIZE; y++) {
    for (let x = 0; x < BOARD_SIZE; x++) {
      const pc = state.pieces.find((p) => p.x === x && p.y === y);
      const el = state.nodes[y][x];
      const node = el ? ELEMENT_INFO[el] : null;
      const income = node ? nodeIncome(state, y) : 0;
      const cls = ['cell', (x + y) % 2 === 0 ? 'light' : 'dark'];
      if (zone.includes(y)) cls.push('setup-zone');
      if (!node) cls.push('no-node');
      if (income > 1) cls.push('rich');
      if (pc && pc.id === selectedId) cls.push('selected');
      if (has(marks.targets, x, y)) cls.push('target');
      if (has(marks.ability, x, y)) cls.push('ability');
      if (has(marks.chosen, x, y)) cls.push('chosen');
      if (has(lastMove, x, y)) cls.push('last');
      const draggable = !!pc && !!canDrag?.({ x, y });
      if (draggable) cls.push('draggable');
      if (dropCell && dropCell.x === x && dropCell.y === y && (dropCell.x !== active!.from.x || dropCell.y !== active!.from.y)) {
        cls.push(dropOk ? 'drop-ok' : 'drop-bad');
      }
      cells.push(
        <div
          key={`${x}-${y}`}
          className={cls.join(' ')}
          style={node ? { background: node.color } : undefined}
          onClick={() => !suppressClick.current && onCellClick({ x, y })}
          onPointerDown={
            draggable
              ? (e) => {
                  if (e.button !== 0) return;
                  e.preventDefault();
                  setDrag({ from: { x, y }, id: pc!.id, sx: e.clientX, sy: e.clientY, cx: e.clientX, cy: e.clientY, active: false });
                }
              : undefined
          }
          onMouseEnter={() => onHover(pc ?? null, { x, y })}
        >
          {node && (
            <span className="node" title={`Узел: ${node.name} (+${income} маны фигуре этой стихии)`}>
              {node.icon}
              {income > 1 && <sup>×{income}</sup>}
            </span>
          )}
          {pc && (
            <PieceView
              key={pieceKey(pc.id)}
              piece={pc}
              state={state}
              style={active?.id === pc.id ? { opacity: 0.3 } : pieceStyle(pc.id)}
            />
          )}
          {fx?.ghosts
            .filter((g) => g.x === x && g.y === y)
            .map((g) => (
              <div key={`g${fx.seq}-${g.id}`} className="fx-ghost">
                <PieceView piece={g} state={fx.before} />
              </div>
            ))}
          {fx?.overlays.map((o, i) =>
            o.x === x && o.y === y ? (
              <span
                key={`o${fx.seq}-${i}`}
                className={`fx-${o.kind}`}
                style={o.color ? ({ '--c': o.color } as CSSProperties) : undefined}
              >
                {o.text}
              </span>
            ) : null,
          )}
          {has(marks.moves, x, y) && <span className="dot" />}
        </div>,
      );
    }
  }
  return (
    <div className="board-wrap" onMouseLeave={() => onHover(null, null)}>
      <div className="ranks">
        {Array.from({ length: BOARD_SIZE }, (_, i) => (
          <div key={i}>{BOARD_SIZE - i}</div>
        ))}
      </div>
      <div ref={boardRef} className="board" style={fx ? ({ '--delay': `${fx.delay}ms` } as CSSProperties) : undefined}>
        {cells}
        {fx?.bolt && <span key={`b${fx.seq}`} className="fx-bolt" style={boltStyle(fx.bolt)} />}
        {fx?.boardFlash && (
          <span key={`f${fx.seq}`} className="fx-board-flash" style={{ background: fx.boardFlash }} />
        )}
      </div>
      {active && draggedPiece && (
        <div className="drag-ghost" style={{ left: active.cx, top: active.cy }}>
          <PieceView piece={draggedPiece} state={state} />
        </div>
      )}
      <div className="files">
        {'abcdefgh'.split('').map((f) => (
          <div key={f}>{f}</div>
        ))}
      </div>
    </div>
  );
}
