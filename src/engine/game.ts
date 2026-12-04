import { BOARD_SIZE, inBounds, neighbors, samePos, SETUP_ROWS, setupRows, squareName } from './board';
import { abilityError, abilityTargets, ABILITIES } from './abilities';
import { castSpell, SPELLS, spellError, spellTargets } from './spells';
import { heal, label, newPiece, other, performAttack, PLAYER_NAME, say, damage, withKingMagicCap } from './combat';
import { ARMY_QUOTA, ARMY_REQUIRED, DEFAULT_SETTINGS, MATCH_INCOME, TYPE_TEMPLATES } from './config';
import { ELEMENT_INFO, ELEMENTS, type Element } from './elements';
import { attackTargets, isStone, legalMoves, onOwnNode, pieceAt, pieceById } from './movement';
import { getDef, hasDef } from './pieces';
import { makeRng, shuffle } from './rng';
import {
  ARMY_TYPES,
  type Action,
  type GameState,
  type Mana,
  type NodeGrid,
  type NodeLayout,
  type Piece,
  type PieceType,
  type PlayerId,
  type Pos,
  type Settings,
} from './types';

export { other, PLAYER_NAME } from './combat';

/** Действие нарушает правила. Сообщение можно показать игроку. */
export class RuleError extends Error {}

export function emptyMana(value = 0): Mana {
  return Object.fromEntries(ELEMENTS.map((e) => [e, value])) as Mana;
}

/**
 * Раскладка узлов: каждый ряд — перестановка 8 стихий; при mirror нижняя половина — зеркало верхней.
 * При раскладке center в рядах расстановки узлов нет.
 */
export function generateNodes(seed: number, mirror: boolean, layout: NodeLayout = 'all'): NodeGrid {
  const rng = makeRng(seed);
  const rows: Element[][] = [];
  const half = BOARD_SIZE / 2;
  for (let y = 0; y < BOARD_SIZE; y++) {
    rows.push(mirror && y >= half ? [...rows[BOARD_SIZE - 1 - y]] : shuffle(ELEMENTS, rng));
  }
  if (layout !== 'center') return rows;
  return rows.map((row, y) => (isCenterRow(y) ? row : row.map(() => null)));
}

/** Ряды 3–6 (середина поля, между рядами расстановки). */
export function isCenterRow(y: number): boolean {
  return y >= SETUP_ROWS && y < BOARD_SIZE - SETUP_ROWS;
}

/** Сколько маны даёт узел клетки фигуре своей стихии (без особых свойств фигуры). */
export function nodeIncome(s: GameState, y: number): number {
  return s.settings.nodeLayout === 'tiered' && isCenterRow(y) ? MATCH_INCOME + 1 : MATCH_INCOME;
}

export function createGame(opts: { seed?: number; settings?: Partial<Settings> } = {}): GameState {
  const settings = { ...DEFAULT_SETTINGS, ...opts.settings };
  const seed = opts.seed ?? 1;
  return {
    phase: 'setup',
    setupPlayer: 0,
    current: settings.firstPlayer,
    turn: 0,
    pieces: [],
    winner: null,
    nextId: 1,
    log: [],
    nodes: generateNodes(seed, settings.mirrorNodes, settings.nodeLayout),
    seed,
    settings,
    mana: [emptyMana(), emptyMana()],
    pending: [],
    limbo: [],
    bonus: null,
    deaths: 0,
    acted: [],
    spells: [[], []],
    skipTurnOf: null,
  };
}

export interface PieceSpec {
  /** id фигуры ('fire_rook', 'plain_R', …). */
  def: string;
  owner: PlayerId;
  x: number;
  y: number;
  hp?: number;
}

/** Сразу начать бой с заданной позиции (для тестов и отладки). Квота не проверяется. */
export function createBattle(
  specs: PieceSpec[],
  opts: { current?: PlayerId; seed?: number; settings?: Partial<Settings>; nodes?: NodeGrid } = {},
): GameState {
  const s = createGame({ seed: opts.seed, settings: opts.settings });
  if (opts.nodes) s.nodes = opts.nodes;
  for (const spec of specs) {
    const pc = newPiece(s, getDef(spec.def), spec.owner, spec.x, spec.y);
    if (spec.hp !== undefined) pc.hp = spec.hp;
    s.pieces.push(pc);
  }
  s.phase = 'battle';
  s.current = opts.current ?? 0;
  s.turn = 1;
  s.mana = [emptyMana(s.settings.startMana), emptyMana(s.settings.startMana)];
  say(s, 'battleStart', `Бой начался. Ходит ${PLAYER_NAME[s.current].toLowerCase()}.`);
  startTurn(s);
  return s;
}

export function countByType(state: GameState, owner: PlayerId): Record<PieceType, number> {
  const counts = { K: 0, Q: 0, R: 0, B: 0, N: 0, P: 0, S: 0 } as Record<PieceType, number>;
  for (const pc of state.pieces) if (pc.owner === owner) counts[pc.type]++;
  return counts;
}

/** Почему нельзя поставить фигуру сюда (или null, если можно). */
export function placementError(state: GameState, defId: string, x: number, y: number): string | null {
  if (state.phase !== 'setup') return 'Расстановка уже закончена';
  if (!hasDef(defId) || getDef(defId).type === 'S') return 'Неизвестная фигура';
  const type = getDef(defId).type;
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
  for (const t of ARMY_TYPES) {
    if (counts[t] < ARMY_REQUIRED[t]) return `Нужно поставить: ${TYPE_TEMPLATES[t].name}`;
  }
  return null;
}

/** Шахматная расстановка заданной стихии (или случайных стихий) для текущего расставляющегося игрока. */
export function standardArmyActions(
  owner: PlayerId,
  pick: (type: PieceType, index: number) => string,
): Action[] {
  const back: PieceType[] = ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'];
  const [backRow, pawnRow] = owner === 0 ? [7, 6] : [0, 1];
  const actions: Action[] = [];
  back.forEach((t, x) => actions.push({ type: 'place', defId: pick(t, x), x, y: backRow }));
  for (let x = 0; x < 8; x++) actions.push({ type: 'place', defId: pick('P', x), x, y: pawnRow });
  return actions;
}

/**
 * Переставить армию (действия place из standardArmyActions) по рядам расстановки так,
 * чтобы как можно больше фигур стояло на узлах своей стихии.
 * Король всегда остаётся в заднем ряду. Без совпадения фигура встаёт поближе к своему
 * обычному месту: пешки — в переднем ряду, остальные — в заднем.
 */
export function arrangeOnNodes(s: GameState, owner: PlayerId, army: Action[]): Action[] {
  const [backRow, pawnRow] = owner === 0 ? [7, 6] : [0, 1];
  const items = army
    .filter((a): a is Extract<Action, { type: 'place' }> => a.type === 'place')
    .map((a) => ({ defId: a.defId, def: getDef(a.defId), x: a.x, y: a.y }));
  const squares: Pos[] = [];
  for (const y of [backRow, pawnRow]) for (let x = 0; x < 8; x++) squares.push({ x, y });
  const key = (p: Pos) => p.y * 8 + p.x;
  const allowed = (i: number, p: Pos) => items[i].def.type !== 'K' || p.y === backRow;
  const natural = (i: number) => (items[i].def.type === 'P' ? pawnRow : backRow);
  // Чем меньше, тем лучше: свой ряд, затем близость к обычному столбцу.
  const preference = (i: number, p: Pos) => (p.y === natural(i) ? 0 : 100) + Math.abs(p.x - items[i].x);
  const byPreference = (i: number, list: Pos[]) => [...list].sort((a, b) => preference(i, a) - preference(i, b));

  const assigned = new Map<number, Pos>(); // фигура → клетка
  const owners = new Map<number, number>(); // клетка → фигура

  // Король без подходящего узла в заднем ряду — сразу на своё обычное место.
  const king = items.findIndex((it) => it.def.type === 'K');
  const kingMatches = king >= 0 && squares.some((p) => p.y === backRow && s.nodes[p.y][p.x] === items[king].def.element);
  if (king >= 0 && !kingMatches) {
    const p = byPreference(king, squares.filter((q) => allowed(king, q)))[0];
    assigned.set(king, p);
    owners.set(key(p), king);
  }

  // Максимальное паросочетание «фигура — узел своей стихии» (алгоритм Куна).
  const matchSquares = (i: number) =>
    byPreference(i, squares.filter((p) => allowed(i, p) && s.nodes[p.y][p.x] === items[i].def.element));
  const tryAssign = (i: number, seen: Set<number>): boolean => {
    for (const p of matchSquares(i)) {
      const k = key(p);
      if (seen.has(k)) continue;
      seen.add(k);
      const holder = owners.get(k);
      if (holder === undefined || (holder !== king && tryAssign(holder, seen))) {
        assigned.set(i, p);
        owners.set(k, i);
        return true;
      }
    }
    return false;
  };
  const order = items.map((_, i) => i).sort((a, b) => (a === king ? -1 : b === king ? 1 : 0));
  for (const i of order) if (!assigned.has(i)) tryAssign(i, new Set());

  // Остальные — на свободные клетки поближе к обычному месту.
  for (const i of order) {
    if (assigned.has(i)) continue;
    const p = byPreference(i, squares.filter((q) => allowed(i, q) && !owners.has(key(q))))[0];
    assigned.set(i, p);
    owners.set(key(p), i);
  }
  return items.map((it, i) => ({ type: 'place', defId: it.defId, ...assigned.get(i)! }));
}

/** Мана, которую игрок получит в начале своего хода при текущей позиции. */
export function incomePreview(s: GameState, player: PlayerId): Mana {
  const inc = emptyMana();
  for (const pc of s.pieces) {
    if (pc.owner !== player || isStone(pc) || !pc.element) continue;
    if (s.settings.kingIncome && pc.type === 'K') inc[pc.element] += 1;
    if (onOwnNode(s, pc)) {
      // Особый доход фигуры (Гном-шахтёр) заменяет обычную +1; бонус центра при tiered добавляется сверху.
      inc[pc.element] += (getDef(pc.defId).passive.income ?? MATCH_INCOME) + nodeIncome(s, pc.y) - MATCH_INCOME;
    }
  }
  return inc;
}

/**
 * Быстрая копия состояния (в разы быстрее structuredClone — важно для перебора компьютера).
 * Все изменяемые части копируются; nodes и записи лога только заменяются целиком, их можно разделять.
 */
export function cloneState(s: GameState): GameState {
  return {
    ...s,
    pieces: s.pieces.map((p) => ({ ...p })),
    log: s.log.slice(),
    settings: { ...s.settings },
    mana: [{ ...s.mana[0] }, { ...s.mana[1] }],
    pending: s.pending.map((p) => ({ ...p })),
    limbo: s.limbo.map((l) => ({ ...l, piece: { ...l.piece } })),
    bonus: s.bonus ? { ...s.bonus } : null,
    acted: s.acted.slice(),
    // Колоды не меняются на месте (setSpells заменяет массив целиком) — их можно разделять.
    spells: [s.spells[0], s.spells[1]],
  };
}

/**
 * Применить действие. Не меняет исходное состояние, возвращает новое.
 * Бросает RuleError, если действие нарушает правила.
 */
export function applyAction(state: GameState, action: Action): GameState {
  const s = cloneState(state);

  switch (action.type) {
    case 'place': {
      const err = placementError(s, action.defId, action.x, action.y);
      if (err) throw new RuleError(err);
      const pc = newPiece(s, getDef(action.defId), s.setupPlayer, action.x, action.y);
      s.pieces.push(pc);
      say(s, 'place', `Поставлен ${label(pc)}`);
      return s;
    }

    case 'remove': {
      if (s.phase !== 'setup') throw new RuleError('Расстановка уже закончена');
      const pc = pieceAt(s, action);
      if (!pc || pc.owner !== s.setupPlayer) throw new RuleError('Здесь нет вашей фигуры');
      s.pieces = s.pieces.filter((p) => p.id !== pc.id);
      say(s, 'remove', `Убран ${label(pc)}`);
      return s;
    }

    case 'relocate': {
      if (s.phase !== 'setup') throw new RuleError('Расстановка уже закончена');
      const pc = pieceAt(s, action.from);
      if (!pc || pc.owner !== s.setupPlayer) throw new RuleError('Здесь нет вашей фигуры');
      const { x, y } = action.to;
      if (!inBounds({ x, y }) || !setupRows(s.setupPlayer).includes(y)) throw new RuleError('Можно ставить только в свои 2 ряда');
      if (x === pc.x && y === pc.y) return s;
      const other = pieceAt(s, action.to);
      if (other && other.owner !== s.setupPlayer) throw new RuleError('Клетка занята');
      if (other) {
        other.x = pc.x;
        other.y = pc.y;
        other.startY = pc.y;
      }
      pc.x = x;
      pc.y = y;
      pc.startY = y;
      say(s, 'place', other ? `Поменялись местами ${label(pc)} и ${label(other)}` : `Переставлен ${label(pc)}`);
      return s;
    }

    case 'regenerateNodes': {
      if (s.phase !== 'setup') throw new RuleError('Поле можно менять только до боя');
      s.seed = action.seed;
      s.nodes = generateNodes(s.seed, s.settings.mirrorNodes, s.settings.nodeLayout);
      say(s, 'info', 'Новая раскладка узлов');
      return s;
    }

    case 'setSettings': {
      // Настройки компьютера можно менять и в бою; остальные — только до боя.
      const aiOnly = Object.keys(action.settings).every((k) => k === 'vsAi' || k === 'aiPlayer' || k === 'aiDepth');
      if (s.phase !== 'setup' && !aiOnly) throw new RuleError('Настройки можно менять только до боя');
      const nodesChanged =
        (action.settings.mirrorNodes !== undefined && action.settings.mirrorNodes !== s.settings.mirrorNodes) ||
        (action.settings.nodeLayout !== undefined && action.settings.nodeLayout !== s.settings.nodeLayout);
      s.settings = { ...s.settings, ...action.settings };
      const deck = s.settings.spellDeck;
      s.spells = [s.spells[0].slice(0, deck), s.spells[1].slice(0, deck)];
      if (nodesChanged) s.nodes = generateNodes(s.seed, s.settings.mirrorNodes, s.settings.nodeLayout);
      return s;
    }

    case 'setSpells': {
      if (s.phase !== 'setup') throw new RuleError('Чары выбираются до боя');
      const list = action.spells;
      if (list.length > s.settings.spellDeck) throw new RuleError(`В колоде не больше ${s.settings.spellDeck} чар`);
      if (new Set(list).size !== list.length || list.some((id) => !SPELLS[id])) throw new RuleError('Неверная колода чар');
      s.spells = s.setupPlayer === 0 ? [list.slice(), s.spells[1]] : [s.spells[0], list.slice()];
      return s;
    }

    case 'spell': {
      const err = spellError(s, s.current, action.spellId);
      if (err) throw new RuleError(err);
      const sp = SPELLS[action.spellId];
      if (action.targets.length !== sp.steps.length) throw new RuleError('Не выбраны все цели');
      for (let i = 0; i < sp.steps.length; i++) {
        const valid = spellTargets(s, s.current, action.spellId, action.targets.slice(0, i));
        if (!valid.some((p) => samePos(p, action.targets[i]))) throw new RuleError('Неподходящая цель');
      }
      castSpell(s, s.current, action.spellId, action.targets);
      endTurn(s);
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
        s.current = s.settings.firstPlayer;
        s.turn = 1;
        s.mana = [emptyMana(s.settings.startMana), emptyMana(s.settings.startMana)];
        say(s, 'battleStart', `Бой начался. Ходит ${PLAYER_NAME[s.current].toLowerCase()}.`);
        startTurn(s);
      }
      return s;
    }

    case 'move': {
      const pc = actingPiece(s, action.pieceId, 'move');
      const to = { x: action.x, y: action.y };
      if (!legalMoves(s, pc).some((p) => samePos(p, to))) throw new RuleError('Так ходить нельзя');
      const before = label(pc);
      pc.from = { x: pc.x, y: pc.y };
      pc.x = to.x;
      pc.y = to.y;
      pc.lastMovedTurn = s.turn;
      s.acted.push(pc.id);
      say(s, 'move', `${before} → ${squareName(to)}`);
      endTurn(s);
      return s;
    }

    case 'attack': {
      const pc = actingPiece(s, action.pieceId, 'attack');
      const target = attackTargets(s, pc).find((t) => t.id === action.targetId);
      if (!target) throw new RuleError('Эту цель атаковать нельзя');
      s.acted.push(pc.id);
      performAttack(s, pc, target);
      endTurn(s);
      return s;
    }

    case 'ability': {
      if (s.bonus) throw new RuleError('Сначала используйте дополнительное действие или завершите ход');
      const pc = actingPiece(s, action.pieceId, 'ability');
      const err = abilityError(s, pc, action.abilityId);
      if (err) throw new RuleError(err);
      const a = ABILITIES[action.abilityId];
      if (action.targets.length !== a.steps.length) throw new RuleError('Не выбраны все цели');
      for (let i = 0; i < a.steps.length; i++) {
        const valid = abilityTargets(s, pc, action.abilityId, action.targets.slice(0, i));
        if (!valid.some((p) => samePos(p, action.targets[i]))) throw new RuleError('Неподходящая цель');
      }
      if (pc.element) s.mana[pc.owner][pc.element] -= a.cost;
      s.acted.push(pc.id);
      const cost = a.cost > 0 && pc.element ? ` (−${a.cost}${ELEMENT_INFO[pc.element].icon})` : '';
      say(s, 'ability', `${label(pc)}: ${a.name}${cost}`);
      withKingMagicCap(() => a.apply(s, pc, action.targets));
      if (!s.bonus) endTurn(s);
      return s;
    }

    case 'skip': {
      if (s.phase !== 'battle') throw new RuleError('Сейчас не бой');
      say(s, 'skip', s.bonus ? `${PLAYER_NAME[s.current]} завершает ход` : `${PLAYER_NAME[s.current]} пропускает ход`);
      endTurn(s);
      return s;
    }

    case 'debugMana': {
      const m = s.mana[action.player];
      m[action.element] = Math.max(0, m[action.element] + action.delta);
      return s;
    }

    case 'debugHp': {
      const pc = pieceById(s, action.pieceId);
      if (!pc) throw new RuleError('Фигура не найдена');
      pc.hp = Math.max(1, Math.min(pc.maxHp, pc.hp + action.delta));
      return s;
    }
  }
}

function actingPiece(s: GameState, pieceId: number, kind: 'move' | 'attack' | 'ability'): Piece {
  if (s.phase !== 'battle') throw new RuleError('Сейчас не бой');
  const pc = pieceById(s, pieceId);
  if (!pc) throw new RuleError('Фигура не найдена');
  if (pc.owner !== s.current) throw new RuleError('Сейчас ход соперника');
  if (isStone(pc)) throw new RuleError('Камень не действует');
  if (s.bonus) {
    if (s.bonus.pieceId !== pc.id) throw new RuleError('Сейчас дополнительное действие другой фигуры');
    if (kind === 'ability') throw new RuleError('Дополнительное действие — только ход или атака');
    if (s.bonus.allow !== 'any' && s.bonus.allow !== kind) {
      throw new RuleError(s.bonus.allow === 'move' ? 'Сейчас можно только переместиться' : 'Сейчас можно только атаковать');
    }
  }
  return pc;
}

/** Начало хода текущего игрока: отложенный урон, возврат из времени, регенерация, мана. */
function startTurn(s: GameState): void {
  const p = s.current;
  say(s, 'turn', `Ход ${s.turn}: ${PLAYER_NAME[p].toLowerCase()}`);

  // Снимок HP фигур соперника — для Перемотки в его следующем ходу.
  for (const pc of s.pieces) if (pc.owner !== p) pc.hpSnapshot = pc.hp;

  // Возврат из прыжка во времени.
  const staying = [];
  for (const entry of s.limbo) {
    if (entry.returnOnTurnOf !== p) {
      staying.push(entry);
      continue;
    }
    const home = { x: entry.piece.x, y: entry.piece.y };
    const spot = !pieceAt(s, home) ? home : neighbors(home).find((c) => !pieceAt(s, c));
    if (!spot) {
      staying.push(entry);
      say(s, 'effect', `${getDef(entry.piece.defId).name} не может вернуться — все клетки заняты`);
      continue;
    }
    s.pieces.push({ ...entry.piece, x: spot.x, y: spot.y });
    say(s, 'effect', `${label({ ...entry.piece, x: spot.x, y: spot.y })} возвращается из времени`);
  }
  s.limbo = staying;

  // Отложенный урон.
  const due = s.pending.filter((e) => e.onTurnOf === p);
  s.pending = s.pending.filter((e) => e.onTurnOf !== p);
  for (const e of due) {
    const target = pieceById(s, e.targetId);
    if (!target) continue;
    say(s, 'effect', `${label(target)}: ${e.label}`);
    damage(s, target, e.amount, 'effect', e.sourceId, e.magic);
    if (s.phase === 'over') return;
  }

  // Живая вода и аура прилива.
  for (const pc of s.pieces) {
    if (pc.owner !== p || isStone(pc)) continue;
    let regen = getDef(pc.defId).passive.regen ? 1 : 0;
    const tide = s.pieces.some(
      (k) => k.owner === p && k.id !== pc.id && getDef(k.defId).passive.auraRegen &&
        Math.max(Math.abs(k.x - pc.x), Math.abs(k.y - pc.y)) === 1,
    );
    if (tide) regen += 1;
    if (regen > 0 && pc.hp < pc.maxHp) heal(s, pc, regen, 'живая вода');
  }

  // Мана с узлов.
  const income = incomePreview(s, p);
  const parts: string[] = [];
  for (const e of ELEMENTS) {
    if (income[e] > 0) {
      s.mana[p][e] += income[e];
      parts.push(`+${income[e]}${ELEMENT_INFO[e].icon}`);
    }
  }
  if (parts.length) say(s, 'info', `Мана: ${parts.join(' ')}`);
}

function endTurn(s: GameState): void {
  if (s.phase !== 'battle') return;
  for (const pc of s.pieces) {
    if (pc.owner === s.current && getDef(pc.defId).passive.idleAtk === 'tower' && !s.acted.includes(pc.id)) {
      pc.idle = Math.min(3, pc.idle + 1);
    }
  }
  s.acted = [];
  s.bonus = null;
  s.current = other(s.current);
  s.turn++;
  startTurn(s);
  // Остановка времени: игрок получает начало хода (мана, эффекты), но не действует.
  if (s.phase === 'battle' && s.skipTurnOf === s.current) {
    s.skipTurnOf = null;
    say(s, 'skip', `${PLAYER_NAME[s.current]} пропускает ход: время остановлено`);
    endTurn(s);
  }
}
