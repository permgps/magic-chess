/**
 * Чары мага — заклинания самого игрока, без фигуры.
 * Правила (решение заказчика, v0.9):
 * - перед боем игрок выбирает колоду из нескольких чар (по умолчанию 3);
 * - чары занимают действие хода, как ход фигурой;
 * - мана общая с магией фигур: чары тратят ману своей стихии;
 * - по королю одни чары наносят не больше 1 урона.
 */
import { inBounds, neighbors } from './board';
import { damage, heal, label, newPiece, say, spawnStone } from './combat';
import { ELEMENT_INFO, ELEMENTS, type Element } from './elements';
import { isStone, nextTurnOf, pieceAt, pieceById } from './movement';
import { getDef } from './pieces';
import type { GameState, Piece, PlayerId, Pos, SpellId } from './types';

/** Больше этого урона одни чары по королю не наносят. */
export const KING_SPELL_CAP = 1;

type SpellStep = (s: GameState, owner: PlayerId, chosen: Pos[]) => Pos[];

/** Счётчик урона по королям за одно применение чар. */
interface Cast {
  owner: PlayerId;
  kingDealt: Map<number, number>;
}

export interface SpellDef {
  id: SpellId;
  name: string;
  element: Element;
  cost: number;
  text: string;
  prompts: string[];
  steps: SpellStep[];
  condition?: (s: GameState, owner: PlayerId) => string | null;
  apply: (s: GameState, cast: Cast, targets: Pos[]) => void;
}

// ---------------------------------------------------------------- помощники
const pos = (p: Pos): Pos => ({ x: p.x, y: p.y });
const units = (s: GameState) => s.pieces.filter((p) => !isStone(p));
const enemies = (s: GameState, owner: PlayerId) => units(s).filter((p) => p.owner !== owner);
const allies = (s: GameState, owner: PlayerId) => units(s).filter((p) => p.owner === owner);
const alive = (s: GameState, pc: Piece) => !!pieceById(s, pc.id);

/** Враги — по одному на каждый ряд (или столбец): выбор врага задаёт линию. */
function onePerLine(list: Piece[], key: (p: Piece) => number): Pos[] {
  const seen = new Set<number>();
  const out: Pos[] = [];
  for (const p of list) {
    if (seen.has(key(p))) continue;
    seen.add(key(p));
    out.push(pos(p));
  }
  return out;
}

/** Урон чарами: магический (пробивает броню), по королю — не больше KING_SPELL_CAP за одни чары. */
function hit(s: GameState, cast: Cast, target: Piece, amount: number): void {
  if (s.phase === 'over' || !alive(s, target)) return;
  let n = amount;
  if (target.type === 'K') {
    const done = cast.kingDealt.get(target.id) ?? 0;
    n = Math.min(n, KING_SPELL_CAP - done);
    if (n <= 0) {
      say(s, 'damage', `${label(target)}: чары не могут ранить короля сильнее`);
      return;
    }
  }
  const r = damage(s, target, n, 'ability', undefined, true);
  if (target.type === 'K') cast.kingDealt.set(target.id, (cast.kingDealt.get(target.id) ?? 0) + r.dealt);
}

const friendlyFireOk = (s: GameState, cast: Cast, p: Piece) => p.owner !== cast.owner || s.settings.friendlyFire;

// ---------------------------------------------------------------- список чар
const LIST: SpellDef[] = [
  // ---------- Огонь ----------
  {
    id: 'fire_rain', name: 'Огненный дождь', element: 'fire', cost: 9,
    text: '3 урона всем фигурам в квадрате 3×3 вокруг выбранного врага (свои задевает, если включён урон по своим).',
    prompts: ['Выберите врага — центр огненного дождя'],
    steps: [(s, o) => enemies(s, o).map(pos)],
    apply(s, cast, [t]) {
      const victims = units(s).filter((p) => Math.abs(p.x - t.x) <= 1 && Math.abs(p.y - t.y) <= 1);
      for (const p of victims) if (friendlyFireOk(s, cast, p)) hit(s, cast, p, 3);
    },
  },
  {
    id: 'doom_fire', name: 'Судный пожар', element: 'fire', cost: 13,
    text: '3 урона всем фигурам на поле — и своим тоже, если включён урон по своим.',
    prompts: [], steps: [],
    apply(s, cast) {
      for (const p of units(s)) if (friendlyFireOk(s, cast, p)) hit(s, cast, p, 3);
    },
  },

  // ---------- Вода ----------
  {
    id: 'living_rain', name: 'Живой ливень', element: 'water', cost: 10,
    text: '+2 HP всем своим фигурам.',
    prompts: [], steps: [],
    condition: (s, o) => (allies(s, o).some((p) => p.hp < p.maxHp) ? null : 'Никто не ранен'),
    apply(s, cast) {
      for (const p of allies(s, cast.owner)) heal(s, p, 2, 'живой ливень');
    },
  },
  {
    id: 'ice_chains', name: 'Ледяные оковы', element: 'water', cost: 8,
    text: 'Вражеская фигура где угодно на поле два своих хода не может ни перемещаться, ни атаковать.',
    prompts: ['Выберите врага'],
    steps: [(s, o) => enemies(s, o).map(pos)],
    apply(s, _cast, [t]) {
      const target = pieceAt(s, t)!;
      const until = nextTurnOf(s, target.owner) + 2;
      target.delayedUntil = Math.max(target.delayedUntil, until);
      target.blindUntil = Math.max(target.blindUntil, until);
      say(s, 'effect', `${label(target)} скован льдом на 2 хода`);
    },
  },

  // ---------- Воздух ----------
  {
    id: 'hurricane', name: 'Ураган', element: 'air', cost: 9,
    text: 'Все враги в ряду выбранного врага отлетают на 2 клетки назад, к своему краю; врезавшиеся получают 2 урона.',
    prompts: ['Выберите врага — его ряд накроет ураган'],
    steps: [(s, o) => onePerLine(enemies(s, o), (p) => p.y)],
    apply(s, cast, [t]) {
      // Враги синего (красные) отлетают вверх, враги красного — вниз.
      const dy = cast.owner === 0 ? -1 : 1;
      const row = enemies(s, cast.owner).filter((p) => p.y === t.y);
      for (const pc of row) {
        for (let i = 0; i < 2; i++) {
          const next = { x: pc.x, y: pc.y + dy };
          if (!inBounds(next) || pieceAt(s, next)) {
            say(s, 'effect', `${label(pc)} врезается`);
            hit(s, cast, pc, 2);
            break;
          }
          pc.y = next.y;
        }
      }
    },
  },
  {
    id: 'thunderstorm', name: 'Гроза', element: 'air', cost: 11,
    text: '4 урона всем врагам в столбце выбранного врага.',
    prompts: ['Выберите врага — его столбец накроет гроза'],
    steps: [(s, o) => onePerLine(enemies(s, o), (p) => p.x)],
    apply(s, cast, [t]) {
      for (const p of enemies(s, cast.owner).filter((e) => e.x === t.x)) hit(s, cast, p, 4);
    },
  },

  // ---------- Земля ----------
  {
    id: 'rockfall', name: 'Обвал', element: 'earth', cost: 10,
    text: '5 урона любой вражеской фигуре; если она погибла — на её клетке остаётся камень.',
    prompts: ['Выберите врага'],
    steps: [(s, o) => enemies(s, o).map(pos)],
    apply(s, cast, [t]) {
      const target = pieceAt(s, t)!;
      hit(s, cast, target, 5);
      if (s.phase !== 'over' && !pieceAt(s, t)) spawnStone(s, cast.owner, t);
    },
  },
  {
    id: 'granite', name: 'Гранитный покров', element: 'earth', cost: 12,
    text: 'Все свои фигуры получают +1 броню до конца партии (не больше 2).',
    prompts: [], steps: [],
    condition: (s, o) => (allies(s, o).some((p) => p.armor < 2) ? null : 'У всех уже броня 2'),
    apply(s, cast) {
      for (const p of allies(s, cast.owner)) if (p.armor < 2) p.armor++;
      say(s, 'effect', 'Свои фигуры покрываются гранитом: +1 броня');
    },
  },

  // ---------- Смерть ----------
  {
    id: 'plague', name: 'Мор', element: 'death', cost: 11,
    text: '2 урона всем врагам на поле.',
    prompts: [], steps: [],
    apply(s, cast) {
      for (const p of enemies(s, cast.owner)) hit(s, cast, p, 2);
    },
  },
  {
    id: 'grave_call', name: 'Зов могил', element: 'death', cost: 9,
    text: 'Два скелета встают на пустые клетки рядом со своим королём (если в партии уже кто-то погиб).',
    prompts: [], steps: [],
    condition: (s, o) => {
      if (s.deaths === 0) return 'Ещё никто не погиб';
      const king = s.pieces.find((p) => p.owner === o && p.type === 'K');
      if (!king) return 'Короля нет на поле';
      return neighbors(king).some((c) => !pieceAt(s, c)) ? null : 'Рядом с королём нет места';
    },
    apply(s, cast) {
      const king = s.pieces.find((p) => p.owner === cast.owner && p.type === 'K')!;
      const fwd = cast.owner === 0 ? -1 : 1;
      // Сначала клетки впереди короля.
      const cells = neighbors(king)
        .filter((c) => !pieceAt(s, c))
        .sort((a, b) => (b.y - king.y) * fwd - (a.y - king.y) * fwd || a.x - b.x)
        .slice(0, 2);
      for (const c of cells) {
        const pc = newPiece(s, getDef('death_skeleton'), cast.owner, c.x, c.y);
        s.pieces.push(pc);
        say(s, 'effect', `Поднят ${label(pc)}`);
      }
    },
  },

  // ---------- Иллюзия ----------
  {
    id: 'fog', name: 'Туман', element: 'illusion', cost: 10,
    text: 'Все враги не могут атаковать в свой следующий ход.',
    prompts: [], steps: [],
    apply(s, cast) {
      for (const p of enemies(s, cast.owner)) p.blindUntil = Math.max(p.blindUntil, nextTurnOf(s, p.owner));
      say(s, 'effect', 'Поле затягивает туман: враги не видят целей');
    },
  },
  {
    id: 'mass_mirage', name: 'Тысяча отражений', element: 'illusion', cost: 11,
    text: 'Все свои фигуры получают мираж: следующая атака врага по каждой промахнётся (не больше 2 миражей).',
    prompts: [], steps: [],
    condition: (s, o) => (allies(s, o).some((p) => p.mirage < 2) ? null : 'У всех уже 2 миража'),
    apply(s, cast) {
      for (const p of allies(s, cast.owner)) if (p.mirage < 2) p.mirage++;
      say(s, 'effect', 'Свои фигуры окутаны миражами');
    },
  },

  // ---------- Время ----------
  {
    id: 'time_stop', name: 'Остановка времени', element: 'time', cost: 13,
    text: 'Соперник пропускает свой следующий ход.',
    prompts: [], steps: [],
    condition: (s) => (s.skipTurnOf !== null ? 'Время уже остановлено' : null),
    apply(s, cast) {
      s.skipTurnOf = cast.owner === 0 ? 1 : 0;
      say(s, 'effect', 'Время остановлено: соперник пропустит ход');
    },
  },
  {
    id: 'rollback', name: 'Обратный ход', element: 'time', cost: 9,
    text: 'Все свои фигуры восстанавливают HP, потерянные за последний ход соперника.',
    prompts: [], steps: [],
    condition: (s, o) =>
      allies(s, o).some((p) => p.hp < Math.min(p.hpSnapshot, p.maxHp)) ? null : 'В прошлом ходу соперника никто не ранен',
    apply(s, cast) {
      for (const p of allies(s, cast.owner)) {
        const lost = Math.min(p.hpSnapshot, p.maxHp) - p.hp;
        if (lost > 0) heal(s, p, lost, 'обратный ход');
      }
    },
  },

  // ---------- Свет ----------
  {
    id: 'heaven_light', name: 'Небесный свет', element: 'light', cost: 8,
    text: 'Со всех своих фигур снимаются задержка, ослепление, проклятие и отложенный урон; каждая лечится на 1.',
    prompts: [], steps: [],
    apply(s, cast) {
      const own = allies(s, cast.owner);
      const ids = new Set(own.map((p) => p.id));
      s.pending = s.pending.filter((d) => !ids.has(d.targetId));
      for (const p of own) {
        p.delayedUntil = 0;
        p.blindUntil = 0;
        p.curse = 0;
      }
      say(s, 'effect', 'Небесный свет очищает свои фигуры');
      for (const p of own) heal(s, p, 1, 'небесный свет');
    },
  },
  {
    id: 'judgement', name: 'Кара', element: 'light', cost: 10,
    text: 'Уничтожает вражескую фигуру с HP ≤ 4 где угодно на поле (кроме короля).',
    prompts: ['Выберите врага с HP ≤ 4'],
    steps: [(s, o) => enemies(s, o).filter((p) => p.type !== 'K' && p.hp <= 4).map(pos)],
    apply(s, _cast, [t]) {
      const target = pieceAt(s, t)!;
      // Через обычный урон: стазис и щит защищают, «Восстание» и Феникс срабатывают как обычно.
      damage(s, target, target.hp, 'ability', undefined, true);
    },
  },
];

export const SPELLS: Record<SpellId, SpellDef> = Object.fromEntries(LIST.map((sp) => [sp.id, sp])) as Record<SpellId, SpellDef>;
export const SPELL_IDS: SpellId[] = LIST.map((sp) => sp.id);

export function spellCostLabel(sp: SpellDef): string {
  return `${sp.cost}${ELEMENT_INFO[sp.element].icon}`;
}

/** Почему игрок не может применить чары сейчас (или null). */
export function spellError(s: GameState, owner: PlayerId, id: SpellId): string | null {
  const sp = SPELLS[id];
  if (s.phase !== 'battle') return 'Сейчас не бой';
  if (!s.spells[owner].includes(id)) return 'Этих чар нет в колоде';
  if (s.current !== owner) return 'Сейчас ход соперника';
  if (s.bonus) return 'Сначала используйте дополнительное действие или завершите ход';
  if (s.mana[owner][sp.element] < sp.cost) return 'Не хватает маны';
  const cond = sp.condition?.(s, owner);
  if (cond) return cond;
  if (sp.steps.length > 0 && sp.steps[0](s, owner, []).length === 0) return 'Нет подходящих целей';
  return null;
}

export function spellTargets(s: GameState, owner: PlayerId, id: SpellId, chosen: Pos[]): Pos[] {
  const step = SPELLS[id].steps[chosen.length];
  return step ? step(s, owner, chosen) : [];
}

/** Применить чары (проверки — в applyAction). Мана списывается здесь. */
export function castSpell(s: GameState, owner: PlayerId, id: SpellId, targets: Pos[]): void {
  const sp = SPELLS[id];
  s.mana[owner][sp.element] -= sp.cost;
  say(s, 'ability', `Чары мага: ${sp.name} (−${spellCostLabel(sp)})`);
  sp.apply(s, { owner, kingDealt: new Map() }, targets);
}

/**
 * Колода чар под армию: стихии выбираются с весом по числу фигур этой стихии
 * (стихия короля весит больше — король приносит ману каждый ход), чары внутри стихии — случайно.
 */
export function suggestSpells(s: GameState, owner: PlayerId, random: () => number = Math.random): SpellId[] {
  const n = Math.min(s.settings.spellDeck, SPELL_IDS.length);
  const weight = new Map<Element, number>();
  for (const pc of s.pieces) {
    if (pc.owner !== owner || !pc.element) continue;
    weight.set(pc.element, (weight.get(pc.element) ?? 0) + (pc.type === 'K' ? 4 : 1));
  }
  if (weight.size === 0) for (const e of ELEMENTS) weight.set(e, 1);
  const out: SpellId[] = [];
  for (let guard = 0; out.length < n && guard < 200; guard++) {
    const left = SPELL_IDS.filter((id) => !out.includes(id) && weight.has(SPELLS[id].element));
    if (left.length === 0) break;
    const total = left.reduce((a, id) => a + weight.get(SPELLS[id].element)!, 0);
    let r = random() * total;
    for (const id of left) {
      r -= weight.get(SPELLS[id].element)!;
      if (r <= 0) {
        out.push(id);
        break;
      }
    }
  }
  // Если стихий армии не хватило на всю колоду — добираем любыми.
  for (const id of SPELL_IDS) if (out.length < n && !out.includes(id)) out.push(id);
  return out;
}
