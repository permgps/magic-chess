import { ALL_DIRS, cellsInRadius, chebyshev, DIAG, dirTo, forwardDir, inBounds, KNIGHT_JUMPS, neighbors, ORTHO, squareName } from './board';
import { addPending, affects, damage, heal, kill, label, newPiece, performAttack, push, say, spawnStone } from './combat';
import { ELEMENT_INFO } from './elements';
import {
  enemiesOnLines,
  firstOnLine,
  isDelayed,
  isInStasis,
  lineOf,
  nextTurnOf,
  pieceAt,
  step,
} from './movement';
import { getDef } from './pieces';
import type { AbilityId, GameState, Piece, Pos } from './types';

/** Шаг выбора цели: какие клетки можно выбрать (с учётом уже выбранных). */
type TargetStep = (s: GameState, caster: Piece, chosen: Pos[]) => Pos[];

export interface AbilityDef {
  id: AbilityId;
  name: string;
  cost: number;
  text: string;
  /** Подсказки к шагам выбора цели. */
  prompts: string[];
  steps: TargetStep[];
  /** Дополнительное условие применения; строка — причина, почему нельзя. */
  condition?: (s: GameState, caster: Piece) => string | null;
  apply: (s: GameState, caster: Piece, targets: Pos[]) => void;
}

// ---------------------------------------------------------------- помощники выбора целей
const pos = (p: Pos): Pos => ({ x: p.x, y: p.y });
const free = (s: GameState, p: Pos) => inBounds(p) && !pieceAt(s, p);
const at = (s: GameState, p: Pos) => pieceAt(s, p)!;
const isUnit = (pc: Piece | undefined): pc is Piece => !!pc && pc.type !== 'S';

const enemiesInRadius = (r: number): TargetStep => (s, c) =>
  s.pieces.filter((p) => p.owner !== c.owner && isUnit(p) && chebyshev(p, c) <= r).map(pos);

const alliesInRadius = (r: number, opts: { self?: boolean; filter?: (s: GameState, p: Piece) => boolean } = {}): TargetStep =>
  (s, c) =>
    s.pieces
      .filter(
        (p) =>
          p.owner === c.owner &&
          isUnit(p) &&
          chebyshev(p, c) <= r &&
          (opts.self || p.id !== c.id) &&
          (!opts.filter || opts.filter(s, p)),
      )
      .map(pos);

const emptyInRadius = (r: number): TargetStep => (s, c) => cellsInRadius(c, r).filter((p) => free(s, p));

const knightCells: TargetStep = (s, c) => KNIGHT_JUMPS.map((d) => step(c, d)).filter((p) => free(s, p));

/** Соседние клетки по прямым — выбор направления. */
const orthoDirections: TargetStep = (_s, c) => ORTHO.map((d) => step(c, d)).filter(inBounds);

/** Первая вражеская фигура на линиях фигуры (как обычная атака). */
const enemyOnOwnLines = (dirs: 'ortho' | 'diag' | 'own'): TargetStep => (s, c) => {
  const line = lineOf(c);
  const d = dirs === 'ortho' ? ORTHO : dirs === 'diag' ? DIAG : line.dirs;
  return enemiesOnLines(s, c, d, line.range).filter(isUnit).map(pos);
};

function swap(a: Piece, b: Piece): void {
  const ax = a.x;
  const ay = a.y;
  a.x = b.x;
  a.y = b.y;
  b.x = ax;
  b.y = ay;
}

function teleport(s: GameState, pc: Piece, to: Pos): void {
  pc.x = to.x;
  pc.y = to.y;
  pc.lastMovedTurn = s.turn;
  say(s, 'effect', `${getDef(pc.defId).name} перемещается на ${squareName(to)}`);
}

// ---------------------------------------------------------------- способности
const LIST: AbilityDef[] = [
  // ---------- Огонь ----------
  {
    id: 'fire_breath', name: 'Огненное дыхание', cost: 6,
    text: '3 урона всем фигурам на прямой из 3 клеток в выбранном направлении.',
    prompts: ['Выберите направление (соседняя клетка по прямой)'],
    steps: [orthoDirections],
    apply(s, c, [t]) {
      const d = dirTo(c, t);
      for (let n = 1; n <= 3; n++) {
        const pc = pieceAt(s, step(c, d, n));
        if (pc && affects(s, c, pc)) damage(s, pc, 3, 'ability', c.id);
      }
    },
  },
  {
    id: 'fireball', name: 'Огненный шар', cost: 6,
    text: '4 урона цели на своей диагонали и 2 урона её соседям.',
    prompts: ['Выберите врага на своей диагонали'],
    steps: [enemyOnOwnLines('diag')],
    apply(s, c, [t]) {
      const target = at(s, t);
      const around = neighbors(t).map((p) => pieceAt(s, p)).filter((p): p is Piece => !!p);
      damage(s, target, 4, 'ability', c.id);
      for (const p of around) if (affects(s, c, p)) damage(s, p, 2, 'ability', c.id);
    },
  },
  {
    id: 'fire_leap', name: 'Огненный прыжок', cost: 4,
    text: 'Прыжок конём, затем 2 урона всем врагам вокруг точки приземления.',
    prompts: ['Выберите клетку для прыжка'],
    steps: [knightCells],
    apply(s, c, [t]) {
      teleport(s, c, t);
      const around = neighbors(t).map((p) => pieceAt(s, p)).filter((p): p is Piece => !!p && p.owner !== c.owner);
      for (const p of around) damage(s, p, 2, 'ability', c.id);
    },
  },

  // ---------- Вода ----------
  {
    id: 'tsunami', name: 'Цунами', cost: 8,
    text: 'Все враги в радиусе 2 отталкиваются на 2 клетки; врезавшиеся получают 2 урона.',
    prompts: [],
    steps: [],
    apply(s, c) {
      const victims = s.pieces
        .filter((p) => p.owner !== c.owner && chebyshev(p, c) <= 2)
        .sort((a, b) => chebyshev(b, c) - chebyshev(a, c));
      for (const p of victims) push(s, p, dirTo(c, p), 2, 2, c.id);
    },
  },
  {
    id: 'wave', name: 'Волна', cost: 5,
    text: 'Первая фигура на прямой отталкивается на 3 клетки; удар о препятствие — 2 урона.',
    prompts: ['Выберите первую фигуру на прямой'],
    steps: [
      (s, c) => {
        const { range } = lineOf(c);
        return ORTHO.map((d) => firstOnLine(s, c, d, range)).filter((p): p is Piece => !!p).map(pos);
      },
    ],
    apply(s, c, [t]) {
      push(s, at(s, t), dirTo(c, t), 3, 2, c.id);
    },
  },
  {
    id: 'heal', name: 'Исцеление', cost: 5,
    text: '+4 HP своей фигуре в радиусе 2.',
    prompts: ['Выберите свою раненую фигуру'],
    steps: [alliesInRadius(2, { self: true, filter: (_s, p) => p.hp < p.maxHp })],
    apply(s, _c, [t]) {
      heal(s, at(s, t), 4, 'исцеление');
    },
  },
  {
    id: 'pull', name: 'Утянуть', cost: 4,
    text: 'Притягивает врага с прямой (до 3 клеток) вплотную к себе; в свой следующий ход он не сможет уйти.',
    prompts: ['Выберите врага на прямой, не вплотную'],
    steps: [(s, c) => enemiesOnLines(s, c, ORTHO, 3).filter((p) => isUnit(p) && chebyshev(p, c) > 1).map(pos)],
    apply(s, c, [t]) {
      const target = at(s, t);
      const d = dirTo(c, t);
      teleport(s, target, step(c, d));
      target.delayedUntil = nextTurnOf(s, target.owner);
    },
  },

  // ---------- Воздух ----------
  {
    id: 'gust', name: 'Порыв', cost: 3,
    text: 'Сдвигает любую фигуру в радиусе 3 на 1 клетку.',
    prompts: ['Выберите фигуру', 'Выберите, куда её сдвинуть'],
    steps: [
      (s, c) => s.pieces.filter((p) => p.id !== c.id && isUnit(p) && chebyshev(p, c) <= 3).map(pos),
      (s, _c, [t]) => neighbors(t).filter((p) => free(s, p)),
    ],
    apply(s, _c, [t, to]) {
      teleport(s, at(s, t), to);
    },
  },
  {
    id: 'lightning', name: 'Молния', cost: 6,
    text: '5 урона врагу в радиусе 4, сквозь фигуры.',
    prompts: ['Выберите врага в радиусе 4'],
    steps: [enemiesInRadius(4)],
    apply(s, c, [t]) {
      damage(s, at(s, t), 5, 'ability', c.id);
    },
  },
  {
    id: 'chain_lightning', name: 'Цепная молния', cost: 7,
    text: '4 урона первому врагу на прямой и 2 урона ещё одному врагу рядом с ним (самому раненому).',
    prompts: ['Выберите врага на прямой'],
    steps: [enemyOnOwnLines('ortho')],
    apply(s, c, [t]) {
      const first = at(s, t);
      const second = neighbors(t)
        .map((p) => pieceAt(s, p))
        .filter((p): p is Piece => !!p && p.owner !== c.owner && p.id !== first.id)
        .sort((a, b) => a.hp - b.hp)[0];
      damage(s, first, 4, 'ability', c.id);
      if (second) damage(s, second, 2, 'ability', c.id);
    },
  },
  {
    id: 'tailwind', name: 'Попутный ветер', cost: 3,
    text: 'Своя фигура в радиусе 2 сразу перемещается (без атаки).',
    prompts: ['Выберите свою фигуру'],
    steps: [alliesInRadius(2)],
    apply(s, _c, [t]) {
      const pc = at(s, t);
      s.bonus = { pieceId: pc.id, allow: 'move' };
      say(s, 'effect', `${label(pc)} получает дополнительный ход`);
    },
  },
  {
    id: 'raid', name: 'Налёт', cost: 4,
    text: 'Прыжок конём и сразу атака одним действием.',
    prompts: ['Выберите клетку для прыжка'],
    steps: [knightCells],
    apply(s, c, [t]) {
      teleport(s, c, t);
      s.bonus = { pieceId: c.id, allow: 'attack' };
      say(s, 'effect', `${label(c)} может сразу атаковать`);
    },
  },

  // ---------- Земля ----------
  {
    id: 'quake', name: 'Землетрясение', cost: 7,
    text: '3 урона всем фигурам вокруг (8 клеток).',
    prompts: [],
    steps: [],
    apply(s, c) {
      const around = neighbors(c).map((p) => pieceAt(s, p)).filter((p): p is Piece => !!p);
      for (const p of around) if (affects(s, c, p)) damage(s, p, 3, 'ability', c.id);
    },
  },
  {
    id: 'ram', name: 'Таран', cost: 5,
    text: 'Удар по первому врагу на прямой на Атк+3 с отталкиванием на 1.',
    prompts: ['Выберите врага на прямой'],
    steps: [enemyOnOwnLines('ortho')],
    apply(s, c, [t]) {
      const target = at(s, t);
      const d = dirTo(c, t);
      performAttack(s, c, target, 3);
      const still = pieceAt(s, t);
      if (still && still.id === target.id && s.phase !== 'over') push(s, still, d, 1, 0);
    },
  },
  {
    id: 'stone_wall', name: 'Каменная стена', cost: 4,
    text: 'Камень-препятствие (4 HP) на пустой клетке в радиусе 2.',
    prompts: ['Выберите пустую клетку'],
    steps: [emptyInRadius(2)],
    apply(s, c, [t]) {
      spawnStone(s, c.owner, t);
    },
  },
  {
    id: 'burrow', name: 'Подкоп', cost: 3,
    text: 'Перемещается на любую пустую клетку в радиусе 3.',
    prompts: ['Выберите пустую клетку'],
    steps: [emptyInRadius(3)],
    apply(s, c, [t]) {
      teleport(s, c, t);
    },
  },

  // ---------- Смерть ----------
  {
    id: 'raise_dead', name: 'Поднять мёртвых', cost: 6,
    text: 'Пешка-скелет на пустой клетке рядом (если в партии уже кто-то погиб).',
    prompts: ['Выберите пустую клетку рядом'],
    steps: [emptyInRadius(1)],
    condition: (s) => (s.deaths > 0 ? null : 'Ещё никто не погиб'),
    apply(s, c, [t]) {
      const pc = newPiece(s, getDef('death_skeleton'), c.owner, t.x, t.y);
      s.pieces.push(pc);
      say(s, 'effect', `Поднят ${label(pc)}`);
    },
  },
  {
    id: 'reap', name: 'Смертельный удар', cost: 8,
    text: 'Уничтожает врага с HP ≤ 4 на своей линии атаки (кроме короля).',
    prompts: ['Выберите врага с HP ≤ 4'],
    steps: [(s, c) => enemiesOnLines(s, c, lineOf(c).dirs, lineOf(c).range)
      .filter((p) => isUnit(p) && p.type !== 'K' && p.hp <= 4 && !isInStasis(s, p))
      .map(pos)],
    apply(s, c, [t]) {
      const target = at(s, t);
      say(s, 'effect', `${label(target)} уничтожен смертельным ударом`);
      kill(s, target, c.id, true);
    },
  },
  {
    id: 'drain', name: 'Высасывание', cost: 6,
    text: '4 урона первому врагу на прямой, сам лечится на 4.',
    prompts: ['Выберите врага на прямой'],
    steps: [enemyOnOwnLines('ortho')],
    apply(s, c, [t]) {
      const r = damage(s, at(s, t), 4, 'ability', c.id);
      if (r.hit) heal(s, c, 4, 'высасывание');
    },
  },
  {
    id: 'curse', name: 'Проклятие', cost: 4,
    text: 'Враг на диагонали получает −2 Атк до конца партии.',
    prompts: ['Выберите врага на своей диагонали'],
    steps: [enemyOnOwnLines('diag')],
    apply(s, _c, [t]) {
      const target = at(s, t);
      target.curse += 2;
      say(s, 'effect', `${label(target)} проклят: −2 Атк`);
    },
  },

  // ---------- Иллюзия ----------
  {
    id: 'mask_swap', name: 'Подмена', cost: 4,
    text: 'Меняется местами со своей фигурой в радиусе 4.',
    prompts: ['Выберите свою фигуру'],
    steps: [alliesInRadius(4)],
    apply(s, c, [t]) {
      const pc = at(s, t);
      swap(c, pc);
      say(s, 'effect', `${getDef(c.defId).name} и ${getDef(pc.defId).name} меняются местами`);
    },
  },
  {
    id: 'mind_swap', name: 'Морок разума', cost: 6,
    text: 'Меняет местами две вражеские фигуры в радиусе 4.',
    prompts: ['Выберите первого врага', 'Выберите второго врага'],
    steps: [enemiesInRadius(4), (s, c, [first]) => enemiesInRadius(4)(s, c, []).filter((p) => p.x !== first.x || p.y !== first.y)],
    apply(s, _c, [a, b]) {
      const pa = at(s, a);
      const pb = at(s, b);
      swap(pa, pb);
      say(s, 'effect', `${getDef(pa.defId).name} и ${getDef(pb.defId).name} меняются местами`);
    },
  },
  {
    id: 'false_trail', name: 'Ложный след', cost: 3,
    text: 'Телепорт на любую пустую клетку в радиусе 3.',
    prompts: ['Выберите пустую клетку'],
    steps: [emptyInRadius(3)],
    apply(s, c, [t]) {
      teleport(s, c, t);
    },
  },
  {
    id: 'blind', name: 'Ослепление', cost: 3,
    text: 'Враг в радиусе 2 не может атаковать в свой следующий ход.',
    prompts: ['Выберите врага в радиусе 2'],
    steps: [enemiesInRadius(2)],
    apply(s, _c, [t]) {
      const target = at(s, t);
      target.blindUntil = nextTurnOf(s, target.owner);
      say(s, 'effect', `${label(target)} ослеплён`);
    },
  },
  {
    id: 'trick_swap', name: 'Подмена места', cost: 0,
    text: 'Вместо хода меняется местами с соседней своей фигурой.',
    prompts: ['Выберите соседнюю свою фигуру'],
    steps: [alliesInRadius(1)],
    apply(s, c, [t]) {
      const pc = at(s, t);
      swap(c, pc);
      say(s, 'effect', `${getDef(c.defId).name} меняется местами с ${getDef(pc.defId).name}`);
    },
  },

  // ---------- Время ----------
  {
    id: 'haste', name: 'Ускорение', cost: 6,
    text: 'Своя фигура в радиусе 2 сразу делает дополнительное действие (ход или атаку).',
    prompts: ['Выберите свою фигуру'],
    steps: [alliesInRadius(2)],
    apply(s, _c, [t]) {
      const pc = at(s, t);
      s.bonus = { pieceId: pc.id, allow: 'any' };
      say(s, 'effect', `${label(pc)} ускорен: дополнительное действие`);
    },
  },
  {
    id: 'stasis', name: 'Стазис', cost: 5,
    text: 'Враг в радиусе 4 на свой следующий ход замирает — не действует и не получает урона.',
    prompts: ['Выберите врага в радиусе 4'],
    steps: [enemiesInRadius(4)],
    apply(s, _c, [t]) {
      const target = at(s, t);
      target.stasisUntil = nextTurnOf(s, target.owner);
      say(s, 'effect', `${label(target)} в стазисе`);
    },
  },
  {
    id: 'rewind', name: 'Перемотка', cost: 5,
    text: 'Своя фигура в радиусе 3 восстанавливает HP, потерянные за последний ход соперника.',
    prompts: ['Выберите свою фигуру, раненную в прошлом ходу'],
    steps: [alliesInRadius(3, { self: true, filter: (_s, p) => p.hp < Math.min(p.hpSnapshot, p.maxHp) })],
    apply(s, _c, [t]) {
      const pc = at(s, t);
      heal(s, pc, Math.min(pc.hpSnapshot, pc.maxHp) - pc.hp, 'перемотка');
    },
  },
  {
    id: 'time_jump', name: 'Прыжок во времени', cost: 4,
    text: 'Исчезает с поля и возвращается в начале своего следующего хода на ту же или соседнюю клетку.',
    prompts: [],
    steps: [],
    apply(s, c) {
      s.pieces = s.pieces.filter((p) => p.id !== c.id);
      s.limbo.push({ piece: { ...c }, returnOnTurnOf: c.owner });
      say(s, 'effect', `${label(c)} исчезает во времени`);
    },
  },

  // ---------- Свет ----------
  {
    id: 'bless', name: 'Благословение', cost: 8,
    text: 'Своя фигура в радиусе 2 полностью исцеляется.',
    prompts: ['Выберите свою раненую фигуру'],
    steps: [alliesInRadius(2, { self: true, filter: (_s, p) => p.hp < p.maxHp })],
    apply(s, _c, [t]) {
      const pc = at(s, t);
      heal(s, pc, pc.maxHp - pc.hp, 'благословение');
    },
  },
  {
    id: 'holy_ray', name: 'Луч света', cost: 8,
    text: '4 урона всем врагам на прямой до 4 клеток, сквозь фигуры.',
    prompts: ['Выберите направление (соседняя клетка по прямой)'],
    steps: [orthoDirections],
    apply(s, c, [t]) {
      const d = dirTo(c, t);
      for (let n = 1; n <= 4; n++) {
        const pc = pieceAt(s, step(c, d, n));
        if (pc && pc.owner !== c.owner) damage(s, pc, 4, 'ability', c.id);
      }
    },
  },
  {
    id: 'shield', name: 'Щит света', cost: 4,
    text: 'Своя фигура в радиусе 3 полностью поглощает следующий удар.',
    prompts: ['Выберите свою фигуру'],
    steps: [alliesInRadius(3, { self: true, filter: (_s, p) => !p.shield })],
    apply(s, _c, [t]) {
      const pc = at(s, t);
      pc.shield = true;
      say(s, 'effect', `${label(pc)} под щитом`);
    },
  },
  {
    id: 'cleanse', name: 'Очищение', cost: 4,
    text: 'Своя фигура в радиусе 2: снимает все негативные эффекты и лечит на 3.',
    prompts: ['Выберите свою фигуру'],
    steps: [alliesInRadius(2, { self: true })],
    apply(s, _c, [t]) {
      const pc = at(s, t);
      pc.delayedUntil = 0;
      pc.blindUntil = 0;
      pc.curse = 0;
      s.pending = s.pending.filter((p) => p.targetId !== pc.id);
      say(s, 'effect', `${label(pc)} очищен`);
      heal(s, pc, 3, 'очищение');
    },
  },
  {
    id: 'squire_swap', name: 'Заслонить короля', cost: 0,
    text: 'Вместо хода меняется местами с соседним своим королём.',
    prompts: ['Выберите своего короля рядом'],
    steps: [(s, c) => s.pieces.filter((p) => p.owner === c.owner && p.type === 'K' && chebyshev(p, c) === 1).map(pos)],
    apply(s, c, [t]) {
      swap(c, at(s, t));
      say(s, 'effect', `${label(c)} заслоняет короля`);
    },
  },
];


// ---------------------------------------------------------------- v0.3: магия для фигур, у которых были только свойства
const alive = (s: GameState, pc: Piece) => s.pieces.some((p) => p.id === pc.id);
const enemiesAround = (s: GameState, c: Piece, r: number) =>
  s.pieces.filter((p) => p.owner !== c.owner && isUnit(p) && chebyshev(p, c) <= r);
const alliesAround = (s: GameState, c: Piece, r: number) =>
  s.pieces.filter((p) => p.owner === c.owner && isUnit(p) && chebyshev(p, c) <= r);
const wounded = (p: Piece) => p.hp < p.maxHp;

const EXTRA: AbilityDef[] = [
  // ---------- Огонь ----------
  {
    id: 'flame_crown', name: 'Жар трона', cost: 6,
    text: '2 урона всем врагам в радиусе 2.',
    prompts: [], steps: [],
    condition: (s, c) => (enemiesAround(s, c, 2).length ? null : 'Нет врагов в радиусе 2'),
    apply(s, c) {
      for (const p of enemiesAround(s, c, 2)) damage(s, p, 2, 'ability', c.id);
    },
  },
  {
    id: 'incinerate', name: 'Испепеление', cost: 7,
    text: '4 урона врагу в радиусе 3 и поджог: ещё 2 урона в начале хода его хозяина.',
    prompts: ['Выберите врага в радиусе 3'],
    steps: [enemiesInRadius(3)],
    apply(s, c, [t]) {
      const target = at(s, t);
      damage(s, target, 4, 'ability', c.id);
      if (alive(s, target) && !isOverState(s)) addPending(s, target, 2, target.owner, c.id, 'поджог', true);
    },
  },
  {
    id: 'flash', name: 'Вспышка', cost: 5,
    text: '5 урона соседнему врагу — в любую сторону, даже назад.',
    prompts: ['Выберите соседнего врага'],
    steps: [enemiesInRadius(1)],
    apply(s, c, [t]) {
      damage(s, at(s, t), 5, 'ability', c.id);
    },
  },
  {
    id: 'ignite', name: 'Поджечь', cost: 4,
    text: 'Враг в радиусе 2 получит 4 урона в начале хода своего хозяина.',
    prompts: ['Выберите врага в радиусе 2'],
    steps: [enemiesInRadius(2)],
    apply(s, c, [t]) {
      const target = at(s, t);
      addPending(s, target, 4, target.owner, c.id, 'поджог', true);
    },
  },
  {
    id: 'fire_bolt', name: 'Огненная стрела', cost: 6,
    text: '5 урона первому врагу на любой прямой или диагонали до 4 клеток.',
    prompts: ['Выберите врага на линии'],
    steps: [(s, c) => enemiesOnLines(s, c, ALL_DIRS, 4).filter(isUnit).map(pos)],
    apply(s, c, [t]) {
      damage(s, at(s, t), 5, 'ability', c.id);
    },
  },

  // ---------- Вода ----------
  {
    id: 'royal_tide', name: 'Прилив', cost: 6,
    text: '+3 HP себе и всем своим фигурам рядом.',
    prompts: [], steps: [],
    condition: (s, c) => (alliesAround(s, c, 1).some(wounded) ? null : 'Никто рядом не ранен'),
    apply(s, c) {
      for (const p of alliesAround(s, c, 1)) heal(s, p, 3, 'прилив');
    },
  },
  {
    id: 'splash_heal', name: 'Брызги', cost: 3,
    text: '+3 HP соседней своей фигуре.',
    prompts: ['Выберите соседнюю раненую свою фигуру'],
    steps: [alliesInRadius(1, { filter: (_s, p) => wounded(p) })],
    apply(s, _c, [t]) {
      heal(s, at(s, t), 3, 'брызги');
    },
  },
  {
    id: 'shell', name: 'Уйти в панцирь', cost: 3,
    text: 'Краб получает щит: следующий удар по нему поглощается полностью.',
    prompts: [], steps: [],
    condition: (_s, c) => (c.shield ? 'Щит уже есть' : null),
    apply(s, c) {
      c.shield = true;
      say(s, 'effect', `${label(c)} прячется в панцирь`);
    },
  },
  {
    id: 'sting', name: 'Стрекало', cost: 3,
    text: '2 урона соседнему врагу; он не сможет переместиться в свой следующий ход.',
    prompts: ['Выберите соседнего врага'],
    steps: [enemiesInRadius(1)],
    apply(s, c, [t]) {
      const target = at(s, t);
      const r = damage(s, target, 2, 'ability', c.id);
      if (r.hit && alive(s, target)) {
        target.delayedUntil = nextTurnOf(s, target.owner);
        say(s, 'effect', `${label(target)} парализован`);
      }
    },
  },

  // ---------- Воздух ----------
  {
    id: 'flutter', name: 'Вспорхнуть', cost: 2,
    text: 'Перелетает на любую пустую клетку в радиусе 2.',
    prompts: ['Выберите пустую клетку'],
    steps: [emptyInRadius(2)],
    apply(s, c, [t]) {
      teleport(s, c, t);
    },
  },
  {
    id: 'blow', name: 'Сдуть', cost: 3,
    text: 'Соседняя фигура отлетает на 2 клетки от него; ударившись, получает 2 урона.',
    prompts: ['Выберите соседнюю фигуру'],
    steps: [(s, c) => s.pieces.filter((p) => p.id !== c.id && isUnit(p) && chebyshev(p, c) === 1).map(pos)],
    apply(s, c, [t]) {
      push(s, at(s, t), dirTo(c, t), 2, 2, c.id);
    },
  },
  {
    id: 'dive', name: 'Пикирование', cost: 4,
    text: 'Пролетает до 3 клеток вперёд над фигурами и сразу может атаковать.',
    prompts: ['Выберите пустую клетку впереди'],
    steps: [
      (s, c) =>
        [1, 2, 3].map((n) => ({ x: c.x, y: c.y + n * forwardDir(c.owner) })).filter((p) => free(s, p)),
    ],
    apply(s, c, [t]) {
      teleport(s, c, t);
      s.bonus = { pieceId: c.id, allow: 'attack' };
      say(s, 'effect', `${label(c)} может сразу атаковать`);
    },
  },

  // ---------- Земля ----------
  {
    id: 'stoneskin', name: 'Каменная кожа', cost: 6,
    text: 'Своя фигура в радиусе 2 получает +1 броню до конца партии (не больше 2).',
    prompts: ['Выберите свою фигуру'],
    steps: [alliesInRadius(2, { self: true, filter: (_s, p) => p.armor < 2 })],
    apply(s, _c, [t]) {
      const pc = at(s, t);
      pc.armor++;
      say(s, 'effect', `${label(pc)}: броня ${pc.armor}`);
    },
  },
  {
    id: 'pebble_throw', name: 'Бросок камня', cost: 5,
    text: '4 урона врагу в радиусе 2, через фигуры.',
    prompts: ['Выберите врага в радиусе 2'],
    steps: [enemiesInRadius(2)],
    apply(s, c, [t]) {
      damage(s, at(s, t), 4, 'ability', c.id);
    },
  },
  {
    id: 'dig', name: 'Копать', cost: 0,
    text: 'Вместо хода добывает ману Земли: +1, а на узле Земли +2.',
    prompts: [], steps: [],
    apply(s, c) {
      const n = s.nodes[c.y][c.x] === 'earth' ? 2 : 1;
      s.mana[c.owner].earth += n;
      say(s, 'effect', `${label(c)} добывает +${n}${ELEMENT_INFO.earth.icon}`);
    },
  },
  {
    id: 'clay_wall', name: 'Глиняный вал', cost: 3,
    text: 'Камень-препятствие (4 HP) на пустой соседней клетке.',
    prompts: ['Выберите пустую соседнюю клетку'],
    steps: [emptyInRadius(1)],
    apply(s, c, [t]) {
      spawnStone(s, c.owner, t);
    },
  },

  // ---------- Смерть ----------
  {
    id: 'terror', name: 'Ужас', cost: 5,
    text: 'Враг в радиусе 3 в свой следующий ход не может ни перемещаться, ни атаковать.',
    prompts: ['Выберите врага в радиусе 3'],
    steps: [enemiesInRadius(3)],
    apply(s, _c, [t]) {
      const target = at(s, t);
      target.delayedUntil = nextTurnOf(s, target.owner);
      target.blindUntil = nextTurnOf(s, target.owner);
      say(s, 'effect', `${label(target)} скован ужасом`);
    },
  },
  {
    id: 'reassemble', name: 'Собрать кости', cost: 3,
    text: '+2 HP и снова готов к «Восстанию», если уже вставал.',
    prompts: [], steps: [],
    condition: (_s, c) => (c.revived || wounded(c) ? null : 'Скелет цел и «Восстание» не использовано'),
    apply(s, c) {
      if (c.revived) {
        c.revived = false;
        say(s, 'effect', `${label(c)} снова готов восстать`);
      }
      heal(s, c, 2, 'кости');
    },
  },
  {
    id: 'bite', name: 'Укус', cost: 4,
    text: '3 урона соседнему врагу; зомби лечится на 2.',
    prompts: ['Выберите соседнего врага'],
    steps: [enemiesInRadius(1)],
    apply(s, c, [t]) {
      const r = damage(s, at(s, t), 3, 'ability', c.id);
      if (r.hit && alive(s, c)) heal(s, c, 2, 'укус');
    },
  },
  {
    id: 'infect', name: 'Зараза', cost: 4,
    text: '2 урона соседнему врагу сейчас и ещё 2 в начале хода его хозяина.',
    prompts: ['Выберите соседнего врага'],
    steps: [enemiesInRadius(1)],
    apply(s, c, [t]) {
      const target = at(s, t);
      damage(s, target, 2, 'ability', c.id);
      if (alive(s, target) && !isOverState(s)) addPending(s, target, 2, target.owner, c.id, 'зараза', true);
    },
  },

  // ---------- Иллюзия ----------
  {
    id: 'mirror_shield', name: 'Зеркальный покров', cost: 5,
    text: 'Своя фигура в радиусе 2 получает мираж: следующая атака по ней промахнётся.',
    prompts: ['Выберите свою фигуру'],
    steps: [alliesInRadius(2, { self: true, filter: (_s, p) => p.mirage < 2 })],
    apply(s, _c, [t]) {
      const pc = at(s, t);
      pc.mirage++;
      say(s, 'effect', `${label(pc)} окутан миражом`);
    },
  },
  {
    id: 'phantom_veil', name: 'Раствориться', cost: 4,
    text: 'Восстанавливает оба миража Фантома.',
    prompts: [], steps: [],
    condition: (_s, c) => (c.mirage < 2 ? null : 'Оба миража на месте'),
    apply(s, c) {
      c.mirage = 2;
      say(s, 'effect', `${label(c)} снова призрачен`);
    },
  },
  {
    id: 'tumble', name: 'Кувырок', cost: 2,
    text: 'Меняется местами с соседним врагом.',
    prompts: ['Выберите соседнего врага'],
    steps: [enemiesInRadius(1)],
    apply(s, c, [t]) {
      const pc = at(s, t);
      swap(c, pc);
      say(s, 'effect', `${getDef(c.defId).name} кувырком меняется местами с ${getDef(pc.defId).name}`);
    },
  },

  // ---------- Время ----------
  {
    id: 'toll', name: 'Бой часов', cost: 5,
    text: 'Сразу набирает полное накопление: +3 Атк до следующей атаки.',
    prompts: [], steps: [],
    condition: (_s, c) => (c.idle >= 3 ? 'Накопление уже полное' : null),
    apply(s, c) {
      c.idle = 3;
      say(s, 'effect', `${label(c)}: бьют часы, Атк +3`);
    },
  },
  {
    id: 'quicksand', name: 'Зыбучий песок', cost: 3,
    text: 'Враг в радиусе 2 не сможет переместиться в свой следующий ход.',
    prompts: ['Выберите врага в радиусе 2'],
    steps: [enemiesInRadius(2)],
    apply(s, _c, [t]) {
      const target = at(s, t);
      target.delayedUntil = nextTurnOf(s, target.owner);
      say(s, 'effect', `${label(target)} увяз в песке`);
    },
  },
  {
    id: 'postpone', name: 'Отсрочка', cost: 4,
    text: 'Свои фигуры в радиусе 2 избавляются от отложенного урона и задержки.',
    prompts: [], steps: [],
    condition: (s, c) => {
      const near = alliesAround(s, c, 2);
      const any = near.some((p) => s.pending.some((d) => d.targetId === p.id) || isDelayed(s, p));
      return any ? null : 'Рядом нет отложенного урона и задержек';
    },
    apply(s, c) {
      const ids = new Set(alliesAround(s, c, 2).map((p) => p.id));
      s.pending = s.pending.filter((d) => !ids.has(d.targetId));
      for (const p of alliesAround(s, c, 2)) p.delayedUntil = 0;
      say(s, 'effect', `${label(c)}: время отсрочено`);
    },
  },
  {
    id: 'resonance', name: 'Отзвук', cost: 5,
    text: '2 урона врагу в радиусе 2 сейчас и ещё 2 в начале следующего хода Эха.',
    prompts: ['Выберите врага в радиусе 2'],
    steps: [enemiesInRadius(2)],
    apply(s, c, [t]) {
      const target = at(s, t);
      damage(s, target, 2, 'ability', c.id);
      if (alive(s, target) && !isOverState(s)) addPending(s, target, 2, c.owner, c.id, 'отзвук', true);
    },
  },

  // ---------- Свет ----------
  {
    id: 'smite', name: 'Священная кара', cost: 5,
    text: 'Атака по первому врагу на прямой с Атк +3.',
    prompts: ['Выберите врага на прямой'],
    steps: [enemyOnOwnLines('ortho')],
    apply(s, c, [t]) {
      performAttack(s, c, at(s, t), 3);
    },
  },
  {
    id: 'prayer', name: 'Молитва', cost: 4,
    text: '+2 HP себе и всем своим фигурам рядом.',
    prompts: [], steps: [],
    condition: (s, c) => (alliesAround(s, c, 1).some(wounded) ? null : 'Никто рядом не ранен'),
    apply(s, c) {
      for (const p of alliesAround(s, c, 1)) heal(s, p, 2, 'молитва');
    },
  },
  {
    id: 'dazzle', name: 'Ослепительный свет', cost: 4,
    text: 'Все соседние враги не смогут атаковать в свой следующий ход.',
    prompts: [], steps: [],
    condition: (s, c) => (enemiesAround(s, c, 1).length ? null : 'Рядом нет врагов'),
    apply(s, c) {
      for (const p of enemiesAround(s, c, 1)) {
        p.blindUntil = nextTurnOf(s, p.owner);
        say(s, 'effect', `${label(p)} ослеплён`);
      }
    },
  },
];

const isOverState = (s: GameState) => (s.phase as string) === 'over';

export const ABILITIES: Record<AbilityId, AbilityDef> = Object.fromEntries([...LIST, ...EXTRA].map((a) => [a.id, a])) as Record<
  AbilityId,
  AbilityDef
>;

/** Подпись стоимости: «3🔥». */
export function abilityCostLabel(caster: Piece, a: AbilityDef): string {
  if (a.cost === 0 || !caster.element) return 'бесплатно';
  return `${a.cost}${ELEMENT_INFO[caster.element].icon}`;
}

/** Почему фигура не может применить способность сейчас (или null). */
export function abilityError(s: GameState, caster: Piece, id: AbilityId): string | null {
  const a = ABILITIES[id];
  if (!getDef(caster.defId).abilities.includes(id)) return 'У фигуры нет такой способности';
  if (isInStasis(s, caster)) return 'Фигура в стазисе';
  if (caster.element && s.mana[caster.owner][caster.element] < a.cost) return 'Не хватает маны';
  const cond = a.condition?.(s, caster);
  if (cond) return cond;
  if (a.steps.length > 0 && a.steps[0](s, caster, []).length === 0) return 'Нет подходящих целей';
  return null;
}

/** Клетки, доступные на очередном шаге выбора целей. */
export function abilityTargets(s: GameState, caster: Piece, id: AbilityId, chosen: Pos[]): Pos[] {
  const a = ABILITIES[id];
  const stepFn = a.steps[chosen.length];
  return stepFn ? stepFn(s, caster, chosen) : [];
}
