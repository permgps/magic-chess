import type { CSSProperties } from 'react';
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
}

const has = (list: Pos[], x: number, y: number) => list.some((p) => p.x === x && p.y === y);

export function Board({ state, selectedId, marks, onCellClick, onHover, lastMove = [], fx: fxIn = null }: Props) {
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
      cells.push(
        <div
          key={`${x}-${y}`}
          className={cls.join(' ')}
          style={node ? { background: node.color } : undefined}
          onClick={() => onCellClick({ x, y })}
          onMouseEnter={() => onHover(pc ?? null, { x, y })}
        >
          {node && (
            <span className="node" title={`Узел: ${node.name} (+${income} маны фигуре этой стихии)`}>
              {node.icon}
              {income > 1 && <sup>×{income}</sup>}
            </span>
          )}
          {pc && <PieceView key={pieceKey(pc.id)} piece={pc} state={state} style={pieceStyle(pc.id)} />}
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
      <div className="board" style={fx ? ({ '--delay': `${fx.delay}ms` } as CSSProperties) : undefined}>
        {cells}
        {fx?.bolt && <span key={`b${fx.seq}`} className="fx-bolt" style={boltStyle(fx.bolt)} />}
        {fx?.boardFlash && (
          <span key={`f${fx.seq}`} className="fx-board-flash" style={{ background: fx.boardFlash }} />
        )}
      </div>
      <div className="files">
        {'abcdefgh'.split('').map((f) => (
          <div key={f}>{f}</div>
        ))}
      </div>
    </div>
  );
}
