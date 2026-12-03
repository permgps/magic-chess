import { inBounds, samePos, setupRows, squareName } from './board';
import { ARMY_QUOTA, ARMY_REQUIRED, TYPE_TEMPLATES } from './config';
import { attackTargets, legalMoves, pieceAt, pieceById } from './movement';
import { PIECE_TYPES, type Action, type GameState, type LogKind, type Piece, type PieceType, type PlayerId } from './types';

/** Действие нарушает правила. Сообщение можно показать игроку. */
export class RuleError extends Error {}

export function other(p: PlayerId): PlayerId {
  return p === 0 ? 1 : 0;
}

export const PLAYER_NAME: Record<PlayerId, string> = { 0: 'Синий', 1: 'Красный' };

/** «ферзь (синий) d1» — подпись фигуры для лога. */
export function pieceLabel(pc: Piece): string {
  const color = pc.owner === 0 ? 'синий' : 'красный';
  return `${TYPE_TEMPLATES[pc.type].name.toLowerCase()} (${color}) ${squareName(pc)}`;
}

function say(s: GameState, kind: LogKind, text: string): void {
  s.log.push({ turn: s.turn, kind, text });
}

/** Стандартная шахматная расстановка для игрока, который сейчас расставляется. */
export function standardArmyActions(owner: PlayerId): Action[] {
  const back: PieceType[] = ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'];
  const [backRow, pawnRow] = owner === 0 ? [7, 6] : [0, 1];
  const actions: Action[] = [];
  back.forEach((t, x) => actions.push({ type: 'place', pieceType: t, x, y: backRow }));
  for (let x = 0; x < 8; x++) actions.push({ type: 'place', pieceType: 'P', x, y: pawnRow });
  return actions;
}

export function createGame(): GameState {
  return {
    phase: 'setup',
    setupPlayer: 0,
    current: 0,
    turn: 0,
    pieces: [],
    winner: null,
    nextId: 1,
    log: [],
  };
}

export interface PieceSpec {
  pieceType: PieceType;
  owner: PlayerId;
  x: number;
  y: number;
  hp?: number;
}

/** Сразу начать бой с заданной позиции (для тестов и отладки). Квота не проверяется. */
export function createBattle(specs: PieceSpec[], current: PlayerId = 0): GameState {
  const s = createGame();
  for (const spec of specs) {
    const pc = newPiece(s, spec.pieceType, spec.owner, spec.x, spec.y);
    if (spec.hp !== undefined) pc.hp = spec.hp;
    s.pieces.push(pc);
  }
  s.phase = 'battle';
  s.current = current;
  s.turn = 1;
  say(s, 'battleStart', 'Бой начался. Ходит синий.');
  return s;
}

function newPiece(s: GameState, type: PieceType, owner: PlayerId, x: number, y: number): Piece {
  const t = TYPE_TEMPLATES[type];
  return { id: s.nextId++, type, owner, x, y, hp: t.hp, maxHp: t.hp, atk: t.atk, startY: y };
}

export function countByType(state: GameState, owner: PlayerId): Record<PieceType, number> {
  const counts = Object.fromEntries(PIECE_TYPES.map((t) => [t, 0])) as Record<PieceType, number>;
  for (const pc of state.pieces) if (pc.owner === owner) counts[pc.type]++;
  return counts;
}

/** Почему нельзя поставить фигуру сюда (или null, если можно). */
export function placementError(state: GameState, type: PieceType, x: number, y: number): string | null {
  if (state.phase !== 'setup') return 'Расстановка уже закончена';
  const owner = state.setupPlayer;
  if (!inBounds({ x, y })) return 'Клетка вне поля';
  if (!setupRows(owner).includes(y)) return 'Можно ставить только в свои 2 ряда';
  if (pieceAt(state, { x, y })) return 'Клетка занята';
  if (countByType(state, owner)[type] >= ARMY_QUOTA[type]) {
    return `Лимит: ${TYPE_TEMPLATES[type].name} — не больше ${ARMY_QUOTA[type]}`;
  }
  return null;
}

/** Почему нельзя закончить расстановку (или null, если можно). */
export function finishSetupError(state: GameState): string | null {
  if (state.phase !== 'setup') return 'Расстановка уже закончена';
  const counts = countByType(state, state.setupPlayer);
  for (const t of PIECE_TYPES) {
    if (counts[t] < ARMY_REQUIRED[t]) return `Нужно поставить: ${TYPE_TEMPLATES[t].name}`;
  }
  return null;
}

/**
 * Применить действие. Не меняет исходное состояние, возвращает новое.
 * Бросает RuleError, если действие нарушает правила.
 */
export function applyAction(state: GameState, action: Action): GameState {
  const s = structuredClone(state);

  switch (action.type) {
    case 'place': {
      const err = placementError(s, action.pieceType, action.x, action.y);
      if (err) throw new RuleError(err);
      const pc = newPiece(s, action.pieceType, s.setupPlayer, action.x, action.y);
      s.pieces.push(pc);
      say(s, 'place', `Поставлен ${pieceLabel(pc)}`);
      return s;
    }

    case 'remove': {
      if (s.phase !== 'setup') throw new RuleError('Расстановка уже закончена');
      const pc = pieceAt(s, action);
      if (!pc || pc.owner !== s.setupPlayer) throw new RuleError('Здесь нет вашей фигуры');
      s.pieces = s.pieces.filter((p) => p.id !== pc.id);
      say(s, 'remove', `Убран ${pieceLabel(pc)}`);
      return s;
    }

    case 'finishSetup': {
      const err = finishSetupError(s);
      if (err) throw new RuleError(err);
      say(s, 'setupDone', `${PLAYER_NAME[s.setupPlayer]} закончил расстановку`);
      if (s.setupPlayer === 0) {
        s.setupPlayer = 1;
      } else {
        s.phase = 'battle';
        s.current = 0;
        s.turn = 1;
        say(s, 'battleStart', 'Бой начался. Ходит синий.');
      }
      return s;
    }

    case 'move': {
      const pc = ownPieceForTurn(s, action.pieceId);
      const to = { x: action.x, y: action.y };
      if (!legalMoves(s, pc).some((p) => samePos(p, to))) throw new RuleError('Так ходить нельзя');
      const before = pieceLabel(pc);
      pc.x = to.x;
      pc.y = to.y;
      say(s, 'move', `${before} → ${squareName(to)}`);
      endTurn(s);
      return s;
    }

    case 'attack': {
      const pc = ownPieceForTurn(s, action.pieceId);
      const target = attackTargets(s, pc).find((t) => t.id === action.targetId);
      if (!target) throw new RuleError('Эту цель атаковать нельзя');
      const damage = pc.atk;
      say(s, 'attack', `${pieceLabel(pc)} атакует: ${pieceLabel(target)}, −${damage} HP`);
      dealDamage(s, target, damage);
      endTurn(s);
      return s;
    }

    case 'skip': {
      if (s.phase !== 'battle') throw new RuleError('Сейчас не бой');
      say(s, 'skip', `${PLAYER_NAME[s.current]} пропускает ход`);
      endTurn(s);
      return s;
    }
  }
}

function ownPieceForTurn(s: GameState, pieceId: number): Piece {
  if (s.phase !== 'battle') throw new RuleError('Сейчас не бой');
  const pc = pieceById(s, pieceId);
  if (!pc) throw new RuleError('Фигура не найдена');
  if (pc.owner !== s.current) throw new RuleError('Сейчас ход соперника');
  return pc;
}

function dealDamage(s: GameState, target: Piece, amount: number): void {
  target.hp -= amount;
  if (target.hp > 0) return;
  s.pieces = s.pieces.filter((p) => p.id !== target.id);
  say(s, 'death', `Погибает ${pieceLabel(target)}`);
  if (target.type === 'K') {
    s.phase = 'over';
    s.winner = other(target.owner);
    say(s, 'victory', `Победа: ${PLAYER_NAME[s.winner]}!`);
  }
}

function endTurn(s: GameState): void {
  if (s.phase !== 'battle') return;
  s.current = other(s.current);
  s.turn++;
}
