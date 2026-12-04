import type { Element } from './elements';

/** 0 = синий (внизу, ходит «вверх»), 1 = красный (вверху, ходит «вниз»). */
export type PlayerId = 0 | 1;

/** Шахматные типы + S = камень-препятствие. */
export type PieceType = 'K' | 'Q' | 'R' | 'B' | 'N' | 'P' | 'S';

/** Типы, из которых собирается армия. */
export const ARMY_TYPES: Exclude<PieceType, 'S'>[] = ['K', 'Q', 'R', 'B', 'N', 'P'];

/** x: 0..7 = колонки a..h; y: 0..7 = ряды сверху вниз (y = 0 — это 8-й ряд). */
export interface Pos {
  x: number;
  y: number;
}

/** Чары мага — заклинания самого игрока (см. spells.ts). */
export type SpellId =
  | 'fire_rain' | 'doom_fire'
  | 'living_rain' | 'ice_chains'
  | 'hurricane' | 'thunderstorm'
  | 'rockfall' | 'granite'
  | 'plague' | 'grave_call'
  | 'fog' | 'mass_mirage'
  | 'time_stop' | 'rollback'
  | 'heaven_light' | 'judgement';

export type AbilityId =
  | 'fire_breath' | 'fireball' | 'fire_leap'
  | 'tsunami' | 'wave' | 'heal' | 'pull'
  | 'gust' | 'lightning' | 'chain_lightning' | 'tailwind' | 'raid'
  | 'quake' | 'ram' | 'stone_wall' | 'burrow'
  | 'raise_dead' | 'reap' | 'drain' | 'curse'
  | 'mask_swap' | 'mind_swap' | 'false_trail' | 'blind' | 'trick_swap'
  | 'haste' | 'stasis' | 'rewind' | 'time_jump'
  | 'bless' | 'holy_ray' | 'shield' | 'cleanse' | 'squire_swap'
  // v0.3: магия для фигур, у которых были только свойства
  | 'flame_crown' | 'incinerate' | 'flash' | 'ignite' | 'fire_bolt'
  | 'royal_tide' | 'splash_heal' | 'shell' | 'sting'
  | 'flutter' | 'blow' | 'dive'
  | 'stoneskin' | 'pebble_throw' | 'dig' | 'clay_wall'
  | 'terror' | 'reassemble' | 'bite' | 'infect'
  | 'mirror_shield' | 'phantom_veil' | 'tumble'
  | 'toll' | 'quicksand' | 'postpone' | 'resonance'
  | 'smite' | 'prayer' | 'dazzle';

export interface Piece {
  id: number;
  defId: string;
  type: PieceType;
  element: Element | null;
  owner: PlayerId;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  atk: number;
  armor: number;
  /** Ряд после расстановки (для двойного хода пешки). */
  startY: number;
  /** Сколько атак врага ещё промахнётся (Мираж). */
  mirage: number;
  shield: boolean;
  /** Штраф к атаке (Проклятие). */
  curse: number;
  /** Эффект активен, пока номер хода ≤ этого числа. */
  delayedUntil: number;
  blindUntil: number;
  stasisUntil: number;
  /** Восстание уже использовано. */
  revived: boolean;
  /** Ходов подряд без действия (Страж часов). */
  idle: number;
  lastMovedTurn: number;
  /** Клетка, с которой фигура пришла последним перемещением (компьютер не гоняет фигуры туда-обратно). */
  from?: Pos;
  /** HP в начале последнего хода соперника (для Перемотки). */
  hpSnapshot: number;
}

export type Phase = 'setup' | 'battle' | 'over';

/**
 * Раскладка узлов стихий:
 * all — узел на каждой клетке, каждый даёт +1 маны;
 * center — узлы только в рядах 3–6, в рядах расстановки их нет;
 * tiered — узлы везде, но в рядах 3–6 дают +2 маны (в рядах 1, 2, 7, 8 — +1).
 */
export type NodeLayout = 'all' | 'center' | 'tiered';

/** nodes[y][x] — стихия узла или null, если узла нет. */
export type NodeGrid = (Element | null)[][];

export interface Settings {
  /** Версия правил, под которые записаны настройки (для перевода старых сохранений). */
  rulesVersion: number;
  /** Площадные эффекты задевают свои фигуры. */
  friendlyFire: boolean;
  /** Нижняя половина узлов — зеркало верхней. */
  mirrorNodes: boolean;
  /** Сколько чар мага игрок берёт в колоду перед боем (0 — чар нет). */
  spellDeck: number;
  /** Сколько урона королю может нанести одно применение магии фигуры (0 — без ограничения). */
  kingMagicCap: number;
  /** Где лежат узлы стихий и сколько маны они дают. */
  nodeLayout: NodeLayout;
  startMana: number;
  /** Король каждый ход приносит +1 ману своей стихии. */
  kingIncome: boolean;
  /** Режим «против компьютера» (движок правил его не использует — это для интерфейса). */
  vsAi: boolean;
  /** За кого играет компьютер. */
  aiPlayer: PlayerId;
  /** Глубина перебора: на сколько действий вперёд считает компьютер. */
  aiDepth: number;
  firstPlayer: PlayerId;
}

export type Mana = Record<Element, number>;

/** Отложенный урон (Поджог, Эхо удара). */
export interface Pending {
  targetId: number;
  amount: number;
  onTurnOf: PlayerId;
  sourceId: number;
  label: string;
  /** Урон от магии — пробивает броню. */
  magic?: boolean;
}

/** Фигура вне поля (Прыжок во времени). */
export interface Limbo {
  piece: Piece;
  returnOnTurnOf: PlayerId;
}

/** Дополнительное действие одной фигурой (Ускорение, Попутный ветер, Налёт). */
export interface Bonus {
  pieceId: number;
  allow: 'move' | 'attack' | 'any';
}

export interface GameState {
  phase: Phase;
  setupPlayer: PlayerId;
  current: PlayerId;
  /** Номер хода в бою, начиная с 1; растёт после каждого хода игрока. */
  turn: number;
  pieces: Piece[];
  winner: PlayerId | null;
  nextId: number;
  log: LogEntry[];
  /** nodes[y][x] — стихия узла на клетке (null — клетка без узла). */
  nodes: NodeGrid;
  seed: number;
  settings: Settings;
  mana: [Mana, Mana];
  pending: Pending[];
  limbo: Limbo[];
  bonus: Bonus | null;
  /** Сколько фигур погибло за партию. */
  deaths: number;
  /** Фигуры, которые действовали в этом ходу. */
  acted: number[];
  /** Колоды чар мага: [синий, красный]. */
  spells: [SpellId[], SpellId[]];
  /** Игрок, который пропустит свой следующий ход (Остановка времени). */
  skipTurnOf: PlayerId | null;
}

export type LogKind =
  | 'place' | 'remove' | 'setupDone' | 'battleStart' | 'turn'
  | 'move' | 'attack' | 'ability' | 'damage' | 'effect' | 'death' | 'skip' | 'victory' | 'info';

export interface LogEntry {
  turn: number;
  kind: LogKind;
  text: string;
}

export type Action =
  /** Поставить фигуру за игрока, который сейчас расставляется. */
  | { type: 'place'; defId: string; x: number; y: number }
  | { type: 'remove'; x: number; y: number }
  /** Перенести свою фигуру при расстановке; если клетка занята своей фигурой — поменять их местами. */
  | { type: 'relocate'; from: Pos; to: Pos }
  | { type: 'finishSetup' }
  | { type: 'regenerateNodes'; seed: number }
  | { type: 'setSettings'; settings: Partial<Settings> }
  /** Колода чар для игрока, который сейчас расставляется. */
  | { type: 'setSpells'; spells: SpellId[] }
  /** Чары мага текущего игрока — вместо действия фигурой. */
  | { type: 'spell'; spellId: SpellId; targets: Pos[] }
  | { type: 'move'; pieceId: number; x: number; y: number }
  | { type: 'attack'; pieceId: number; targetId: number }
  | { type: 'ability'; pieceId: number; abilityId: AbilityId; targets: Pos[] }
  | { type: 'skip' }
  | { type: 'debugMana'; player: PlayerId; element: Element; delta: number }
  | { type: 'debugHp'; pieceId: number; delta: number };
