/** 0 = синий (внизу, ходит «вверх»), 1 = красный (вверху, ходит «вниз»). */
export type PlayerId = 0 | 1;

export type PieceType = 'K' | 'Q' | 'R' | 'B' | 'N' | 'P';

export const PIECE_TYPES: PieceType[] = ['K', 'Q', 'R', 'B', 'N', 'P'];

/** x: 0..7 = колонки a..h; y: 0..7 = ряды сверху вниз (y = 0 — это 8-й ряд). */
export interface Pos {
  x: number;
  y: number;
}

export interface Piece {
  id: number;
  type: PieceType;
  owner: PlayerId;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  atk: number;
  /** Ряд, на котором фигура стояла после расстановки (для двойного хода пешки). */
  startY: number;
}

export type Phase = 'setup' | 'battle' | 'over';

export interface GameState {
  phase: Phase;
  /** Чья сейчас расстановка (в фазе setup). */
  setupPlayer: PlayerId;
  /** Чей сейчас ход (в фазе battle). */
  current: PlayerId;
  /** Номер хода в бою, начиная с 1; растёт после каждого действия. */
  turn: number;
  pieces: Piece[];
  winner: PlayerId | null;
  nextId: number;
  log: LogEntry[];
}

export type LogKind =
  | 'place'
  | 'remove'
  | 'setupDone'
  | 'battleStart'
  | 'move'
  | 'attack'
  | 'damage'
  | 'death'
  | 'skip'
  | 'victory'
  | 'info';

/** Запись лога: тип события и готовый текст для игрока. */
export interface LogEntry {
  turn: number;
  kind: LogKind;
  text: string;
}

export type Action =
  /** Поставить фигуру за игрока, который сейчас расставляется. */
  | { type: 'place'; pieceType: PieceType; x: number; y: number }
  /** Убрать свою фигуру во время расстановки. */
  | { type: 'remove'; x: number; y: number }
  /** Закончить расстановку текущего игрока. */
  | { type: 'finishSetup' }
  | { type: 'move'; pieceId: number; x: number; y: number }
  | { type: 'attack'; pieceId: number; targetId: number }
  | { type: 'skip' };
