import { cellsInRadius, chebyshev, DIAG, dirTo, inBounds, KNIGHT_JUMPS, neighbors, ORTHO, squareName } from './board';
import { affects, damage, heal, kill, label, newPiece, performAttack, push, say, spawnStone } from './combat';
import { ELEMENT_INFO } from './elements';
import {
  enemiesOnLines,
  firstOnLine,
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
    id: 'fire_breath', name: 'Огненное дыхание', cost: 3,
    text: '2 урона всем фигурам на прямой из 3 клеток в выбранном направлении.',
    prompts: ['Выберите направление (соседняя клетка по прямой)'],
    steps: [orthoDirections],
    apply(s, c, [t]) {
      const d = dirTo(c, t);
      for (let n = 1; n <= 3; n++) {
        const pc = pieceAt(s, step(c, d, n));
        if (pc && affects(s, c, pc)) damage(s, pc, 2, 'ability', c.id);
      }
    },
  },
  {
    id: 'fireball', name: 'Огненный шар', cost: 3,
    text: '2 урона цели на своей диагонали и 1 урон её соседям.',
    prompts: ['Выберите врага на своей диагонали'],
    steps: [enemyOnOwnLines('diag')],
    apply(s, c, [t]) {
      const target = at(s, t);
      const around = neighbors(t).map((p) => pieceAt(s, p)).filter((p): p is Piece => !!p);
      damage(s, target, 2, 'ability', c.id);
      for (const p of around) if (affects(s, c, p)) damage(s, p, 1, 'ability', c.id);
    },
  },
  {
    id: 'fire_leap', name: 'Огненный прыжок', cost: 2,
    text: 'Прыжок конём, затем 1 урон всем врагам вокруг точки приземления.',
    prompts: ['Выберите клетку для прыжка'],
    steps: [knightCells],
    apply(s, c, [t]) {
      teleport(s, c, t);
      const around = neighbors(t).map((p) => pieceAt(s, p)).filter((p): p is Piece => !!p && p.owner !== c.owner);
      for (const p of around) damage(s, p, 1, 'ability', c.id);
    },
  },

  // ---------- Вода ----------
  {
    id: 'tsunami', name: 'Цунами', cost: 5,
    text: 'Все враги в радиусе 2 отталкиваются на 1 клетку; врезавшиеся получают 1 урон.',
    prompts: [],
    steps: [],
    apply(s, c) {
      const victims = s.pieces
        .filter((p) => p.owner !== c.owner && chebyshev(p, c) <= 2)
        .sort((a, b) => chebyshev(b, c) - chebyshev(a, c));
      for (const p of victims) push(s, p, dirTo(c, p), 1, 1, c.id);
    },
  },
  {
    id: 'wave', name: 'Волна', cost: 3,
    text: 'Первая фигура на прямой отталкивается на 2 клетки; удар о препятствие — 1 урон.',
    prompts: ['Выберите первую фигуру на прямой'],
    steps: [
      (s, c) => {
        const { range } = lineOf(c);
        return ORTHO.map((d) => firstOnLine(s, c, d, range)).filter((p): p is Piece => !!p).map(pos);
      },
    ],
    apply(s, c, [t]) {
      push(s, at(s, t), dirTo(c, t), 2, 1, c.id);
    },
  },
  {
    id: 'heal', name: 'Исцеление', cost: 2,
    text: '+3 HP своей фигуре в радиусе 2.',
    prompts: ['Выберите свою раненую фигуру'],
    steps: [alliesInRadius(2, { self: true, filter: (_s, p) => p.hp < p.maxHp })],
    apply(s, _c, [t]) {
      heal(s, at(s, t), 3, 'исцеление');
    },
  },
  {
    id: 'pull', name: 'Утянуть', cost: 3,
    text: 'Притягивает врага с прямой (до 3 клеток) вплотную к себе.',
    prompts: ['Выберите врага на прямой, не вплотную'],
    steps: [(s, c) => enemiesOnLines(s, c, ORTHO, 3).filter((p) => isUnit(p) && chebyshev(p, c) > 1).map(pos)],
    apply(s, c, [t]) {
      const target = at(s, t);
      const d = dirTo(c, t);
      teleport(s, target, step(c, d));
    },
  },

  // ---------- Воздух ----------
  {
    id: 'gust', name: 'Порыв', cost: 2,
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
    id: 'lightning', name: 'Молния', cost: 3,
    text: '3 урона врагу в радиусе 4, сквозь фигуры.',
    prompts: ['Выберите врага в радиусе 4'],
    steps: [enemiesInRadius(4)],
    apply(s, c, [t]) {
      damage(s, at(s, t), 3, 'ability', c.id);
    },
  },
  {
    id: 'chain_lightning', name: 'Цепная молния', cost: 4,
    text: '2 урона первому врагу на прямой и 1 урон ещё одному врагу рядом с ним (самому раненому).',
    prompts: ['Выберите врага на прямой'],
    steps: [enemyOnOwnLines('ortho')],
    apply(s, c, [t]) {
      const first = at(s, t);
      const second = neighbors(t)
        .map((p) => pieceAt(s, p))
        .filter((p): p is Piece => !!p && p.owner !== c.owner && p.id !== first.id)
        .sort((a, b) => a.hp - b.hp)[0];
      damage(s, first, 2, 'ability', c.id);
      if (second) damage(s, second, 1, 'ability', c.id);
    },
  },
  {
    id: 'tailwind', name: 'Попутный ветер', cost: 2,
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
    id: 'raid', name: 'Налёт', cost: 2,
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
    id: 'quake', name: 'Землетрясение', cost: 4,
    text: '2 урона всем фигурам вокруг (8 клеток).',
    prompts: [],
    steps: [],
    apply(s, c) {
      const around = neighbors(c).map((p) => pieceAt(s, p)).filter((p): p is Piece => !!p);
      for (const p of around) if (affects(s, c, p)) damage(s, p, 2, 'ability', c.id);
    },
  },
  {
    id: 'ram', name: 'Таран', cost: 3,
    text: 'Удар по первому врагу на прямой на Атк+2 с отталкиванием на 1.',
    prompts: ['Выберите врага на прямой'],
    steps: [enemyOnOwnLines('ortho')],
    apply(s, c, [t]) {
      const target = at(s, t);
      const d = dirTo(c, t);
      performAttack(s, c, target, 2);
      const still = pieceAt(s, t);
      if (still && still.id === target.id && s.phase !== 'over') push(s, still, d, 1, 0);
    },
  },
  {
    id: 'stone_wall', name: 'Каменная стена', cost: 3,
    text: 'Камень-препятствие (4 HP) на пустой клетке в радиусе 2.',
    prompts: ['Выберите пустую клетку'],
    steps: [emptyInRadius(2)],
    apply(s, c, [t]) {
      spawnStone(s, c.owner, t);
    },
  },
  {
    id: 'burrow', name: 'Подкоп', cost: 2,
    text: 'Перемещается на любую пустую клетку в радиусе 3.',
    prompts: ['Выберите пустую клетку'],
    steps: [emptyInRadius(3)],
    apply(s, c, [t]) {
      teleport(s, c, t);
    },
  },

  // ---------- Смерть ----------
  {
    id: 'raise_dead', name: 'Поднять мёртвых', cost: 4,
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
    id: 'reap', name: 'Смертельный удар', cost: 5,
    text: 'Уничтожает врага с HP ≤ 3 на своей линии атаки (кроме короля).',
    prompts: ['Выберите врага с HP ≤ 3'],
    steps: [(s, c) => enemiesOnLines(s, c, lineOf(c).dirs, lineOf(c).range)
      .filter((p) => isUnit(p) && p.type !== 'K' && p.hp <= 3 && !isInStasis(s, p))
      .map(pos)],
    apply(s, c, [t]) {
      const target = at(s, t);
      say(s, 'effect', `${label(target)} уничтожен смертельным ударом`);
      kill(s, target, c.id, true);
    },
  },
  {
    id: 'drain', name: 'Высасывание', cost: 3,
    text: '2 урона первому врагу на прямой, сам лечится на 2.',
    prompts: ['Выберите врага на прямой'],
    steps: [enemyOnOwnLines('ortho')],
    apply(s, c, [t]) {
      const r = damage(s, at(s, t), 2, 'ability', c.id);
      if (r.hit) heal(s, c, 2, 'высасывание');
    },
  },
  {
    id: 'curse', name: 'Проклятие', cost: 2,
    text: 'Враг на диагонали получает −1 Атк до конца партии.',
    prompts: ['Выберите врага на своей диагонали'],
    steps: [enemyOnOwnLines('diag')],
    apply(s, _c, [t]) {
      const target = at(s, t);
      target.curse++;
      say(s, 'effect', `${label(target)} проклят: −1 Атк`);
    },
  },

  // ---------- Иллюзия ----------
  {
    id: 'mask_swap', name: 'Подмена', cost: 3,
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
    id: 'mind_swap', name: 'Морок разума', cost: 4,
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
    id: 'false_trail', name: 'Ложный след', cost: 2,
    text: 'Телепорт на любую пустую клетку в радиусе 3.',
    prompts: ['Выберите пустую клетку'],
    steps: [emptyInRadius(3)],
    apply(s, c, [t]) {
      teleport(s, c, t);
    },
  },
  {
    id: 'blind', name: 'Ослепление', cost: 2,
    text: 'Враг рядом не может атаковать в свой следующий ход.',
    prompts: ['Выберите соседнего врага'],
    steps: [enemiesInRadius(1)],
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
    id: 'haste', name: 'Ускорение', cost: 4,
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
    id: 'stasis', name: 'Стазис', cost: 3,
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
    id: 'rewind', name: 'Перемотка', cost: 3,
    text: 'Своя фигура в радиусе 3 восстанавливает HP, потерянные за последний ход соперника.',
    prompts: ['Выберите свою фигуру, раненную в прошлом ходу'],
    steps: [alliesInRadius(3, { self: true, filter: (_s, p) => p.hp < Math.min(p.hpSnapshot, p.maxHp) })],
    apply(s, _c, [t]) {
      const pc = at(s, t);
      heal(s, pc, Math.min(pc.hpSnapshot, pc.maxHp) - pc.hp, 'перемотка');
    },
  },
  {
    id: 'time_jump', name: 'Прыжок во времени', cost: 3,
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
    id: 'bless', name: 'Благословение', cost: 3,
    text: 'Своя фигура в радиусе 2 полностью исцеляется.',
    prompts: ['Выберите свою раненую фигуру'],
    steps: [alliesInRadius(2, { self: true, filter: (_s, p) => p.hp < p.maxHp })],
    apply(s, _c, [t]) {
      const pc = at(s, t);
      heal(s, pc, pc.maxHp - pc.hp, 'благословение');
    },
  },
  {
    id: 'holy_ray', name: 'Луч света', cost: 4,
    text: '3 урона всем врагам на прямой до 4 клеток, сквозь фигуры.',
    prompts: ['Выберите направление (соседняя клетка по прямой)'],
    steps: [orthoDirections],
    apply(s, c, [t]) {
      const d = dirTo(c, t);
      for (let n = 1; n <= 4; n++) {
        const pc = pieceAt(s, step(c, d, n));
        if (pc && pc.owner !== c.owner) damage(s, pc, 3, 'ability', c.id);
      }
    },
  },
  {
    id: 'shield', name: 'Щит света', cost: 2,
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
    id: 'cleanse', name: 'Очищение', cost: 2,
    text: 'Своя фигура в радиусе 2: снимает все негативные эффекты и лечит на 2.',
    prompts: ['Выберите свою фигуру'],
    steps: [alliesInRadius(2, { self: true })],
    apply(s, _c, [t]) {
      const pc = at(s, t);
      pc.delayedUntil = 0;
      pc.blindUntil = 0;
      pc.curse = 0;
      s.pending = s.pending.filter((p) => p.targetId !== pc.id);
      say(s, 'effect', `${label(pc)} очищен`);
      heal(s, pc, 2, 'очищение');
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

export const ABILITIES: Record<AbilityId, AbilityDef> = Object.fromEntries(LIST.map((a) => [a.id, a])) as Record<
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
