import { BOARD_SIZE, ELEMENT_INFO, setupRows, type GameState, type Piece, type Pos } from '../engine';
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
}

const has = (list: Pos[], x: number, y: number) => list.some((p) => p.x === x && p.y === y);

export function Board({ state, selectedId, marks, onCellClick, onHover, lastMove = [] }: Props) {
  const zone = state.phase === 'setup' ? setupRows(state.setupPlayer) : [];
  const cells = [];
  for (let y = 0; y < BOARD_SIZE; y++) {
    for (let x = 0; x < BOARD_SIZE; x++) {
      const pc = state.pieces.find((p) => p.x === x && p.y === y);
      const node = ELEMENT_INFO[state.nodes[y][x]];
      const cls = ['cell', (x + y) % 2 === 0 ? 'light' : 'dark'];
      if (zone.includes(y)) cls.push('setup-zone');
      if (pc && pc.id === selectedId) cls.push('selected');
      if (has(marks.targets, x, y)) cls.push('target');
      if (has(marks.ability, x, y)) cls.push('ability');
      if (has(marks.chosen, x, y)) cls.push('chosen');
      if (has(lastMove, x, y)) cls.push('last');
      cells.push(
        <div
          key={`${x}-${y}`}
          className={cls.join(' ')}
          style={{ background: node.color }}
          onClick={() => onCellClick({ x, y })}
          onMouseEnter={() => onHover(pc ?? null, { x, y })}
        >
          <span className="node" title={`Узел: ${node.name}`}>
            {node.icon}
          </span>
          {pc && <PieceView piece={pc} state={state} />}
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
      <div className="board">{cells}</div>
      <div className="files">
        {'abcdefgh'.split('').map((f) => (
          <div key={f}>{f}</div>
        ))}
      </div>
    </div>
  );
}
