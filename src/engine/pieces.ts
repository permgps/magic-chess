import { TYPE_TEMPLATES, type AttackRule, type MoveRule } from './config';
import { TRAITS, type Element } from './elements';
import type { AbilityId, PieceType } from './types';

/** Свойства, которые работают сами (без маны). */
export interface Passive {
  // Черты стихий
  regen?: boolean; // Живая вода
  harvest?: boolean; // Жатва
  timeDelay?: boolean; // Задержка
  retaliate?: boolean; // Ответный удар
  // Ауры королей
  auraFireAtk?: boolean;
  auraRegen?: boolean;
  auraArmor?: boolean;
  // Прочее
  phoenix?: boolean;
  revive?: boolean;
  taunt?: boolean;
  reflect?: 'adjacent' | 'any';
  onDeath?: 'spark' | 'drop' | 'plague' | 'clay';
  onHit?: 'burn' | 'push' | 'jester' | 'nightmare' | 'echo';
  idleAtk?: 'tower' | 'sentinel';
  income?: number;
  devotee?: boolean;
  firefly?: boolean;
}

export interface PieceDef {
  id: string;
  name: string;
  type: PieceType;
  element: Element | null;
  hp: number;
  atk: number;
  armor: number;
  mirage: number;
  move: MoveRule;
  attack: AttackRule;
  abilities: AbilityId[];
  passive: Passive;
  /** Описание личного свойства (способности описаны отдельно). */
  text: string;
}

interface Opts {
  text?: string;
  abilities?: AbilityId[];
  passive?: Passive;
  hp?: number;
  armor?: number;
  mirage?: number;
  move?: MoveRule;
  attack?: AttackRule;
}

const ELEMENT_PASSIVE: Partial<Record<Element, Passive>> = {
  water: { regen: true },
  death: { harvest: true },
  time: { timeDelay: true },
  light: { retaliate: true },
};

function make(element: Element, type: PieceType, slug: string, name: string, o: Opts = {}): PieceDef {
  const t = TYPE_TEMPLATES[type];
  const trait = TRAITS[element];
  let move: MoveRule = o.move ?? t.move;
  let attack: AttackRule = o.attack ?? t.attack;
  // Дальность линейных фигур меняется чертой стихии (Земля −1).
  if (trait.range && (type === 'Q' || type === 'R' || type === 'B')) {
    if (move.kind === 'line') move = { ...move, range: Math.max(1, move.range + trait.range) };
    if (attack.kind === 'line') attack = { ...attack, range: Math.max(1, attack.range + trait.range) };
  }
  // Полёт: перемещение над фигурами.
  if (element === 'air' && (move.kind === 'line' || move.kind === 'pawn')) move = { ...move, fly: true };
  return {
    id: `${element}_${slug}`,
    name,
    type,
    element,
    hp: o.hp ?? t.hp + trait.hp,
    atk: t.atk + trait.atk,
    armor: o.armor ?? (element === 'earth' ? 1 : 0),
    mirage: o.mirage ?? (element === 'illusion' ? 1 : 0),
    move,
    attack,
    abilities: o.abilities ?? [],
    passive: { ...ELEMENT_PASSIVE[element], ...o.passive },
    text: o.text ?? '',
  };
}

export const PIECE_DEFS: PieceDef[] = [
  // ---------------- Огонь ----------------
  make('fire', 'K', 'king', 'Владыка пламени', { abilities: ['flame_crown'],
    text: 'Аура: соседние свои огненные фигуры +1 Атк.', passive: { auraFireAtk: true },
  }),
  make('fire', 'Q', 'queen', 'Феникс', { abilities: ['incinerate'],
    text: 'Возрождение: при гибели, если у хозяина есть 4🔥, тратит их и возникает с половиной HP на ближайшем свободном огненном узле.',
    passive: { phoenix: true },
  }),
  make('fire', 'R', 'rook', 'Саламандра', { abilities: ['fire_breath'] }),
  make('fire', 'B', 'bishop', 'Пиромант', { abilities: ['fireball'] }),
  make('fire', 'N', 'knight', 'Пламенный скакун', { abilities: ['fire_leap'] }),
  make('fire', 'P', 'spark', 'Искра', { abilities: ['flash'], text: 'При гибели 1 урон соседним врагам.', passive: { onDeath: 'spark' } }),
  make('fire', 'P', 'torch', 'Факельщик', { abilities: ['ignite'],
    text: 'Поджог: цель его атаки получает ещё 1 урон в начале хода своего хозяина.', passive: { onHit: 'burn' },
  }),
  make('fire', 'P', 'imp', 'Огненный бес', { abilities: ['fire_bolt'],
    text: 'Стрелок: атакует на 2 клетки вперёд (прямо и по диагоналям).', attack: { kind: 'forward', range: 2 },
  }),

  // ---------------- Вода ----------------
  make('water', 'K', 'king', 'Морской царь', { abilities: ['royal_tide'],
    text: 'Аура прилива: соседние свои фигуры тоже восстанавливают +1 HP в начале хода.', passive: { auraRegen: true },
  }),
  make('water', 'Q', 'queen', 'Левиафан', { abilities: ['tsunami'] }),
  make('water', 'R', 'rook', 'Водяной элементаль', { abilities: ['wave'] }),
  make('water', 'B', 'bishop', 'Ундина', { abilities: ['heal'] }),
  make('water', 'N', 'knight', 'Келпи', { abilities: ['pull'] }),
  make('water', 'P', 'drop', 'Капля', { abilities: ['splash_heal'], text: 'При гибели лечит соседних своих на 1.', passive: { onDeath: 'drop' } }),
  make('water', 'P', 'crab', 'Речной краб', { abilities: ['shell'], text: 'Броня 1.', armor: 1 }),
  make('water', 'P', 'jelly', 'Медуза', { abilities: ['sting'],
    text: 'Жжение: атаковавший её вплотную получает 1 урон.', passive: { reflect: 'adjacent' },
  }),

  // ---------------- Воздух ----------------
  make('air', 'K', 'king', 'Повелитель бурь', { abilities: ['gust'] }),
  make('air', 'Q', 'queen', 'Грозовая птица', { abilities: ['lightning'] }),
  make('air', 'R', 'rook', 'Буревестник', { abilities: ['chain_lightning'] }),
  make('air', 'B', 'bishop', 'Сильф', { abilities: ['tailwind'] }),
  make('air', 'N', 'knight', 'Грифон', { abilities: ['raid'] }),
  make('air', 'P', 'feather', 'Пёрышко', { abilities: ['flutter'],
    text: 'Ходит вперёд и по диагоналям вперёд.', move: { kind: 'pawn', range: 1, firstRange: 2, diagonal: true },
  }),
  make('air', 'P', 'draft', 'Сквозняк', { abilities: ['blow'], text: 'Толчок: цель его атаки отлетает на 1 клетку назад.', passive: { onHit: 'push' } }),
  make('air', 'P', 'swift', 'Стриж', { abilities: ['dive'],
    text: 'Всегда может ходить на 2 клетки вперёд.', move: { kind: 'pawn', range: 2, firstRange: 2 },
  }),

  // ---------------- Земля ----------------
  make('earth', 'K', 'king', 'Горный король', { abilities: ['stoneskin'],
    text: 'Аура: соседние свои фигуры +1 броня.', passive: { auraArmor: true },
  }),
  make('earth', 'Q', 'queen', 'Древний голем', { abilities: ['quake'] }),
  make('earth', 'R', 'rook', 'Голем-таран', { abilities: ['ram'] }),
  make('earth', 'B', 'bishop', 'Геомант', { abilities: ['stone_wall'] }),
  make('earth', 'N', 'knight', 'Кротоящер', { abilities: ['burrow'] }),
  make('earth', 'P', 'pebble', 'Камешек', { abilities: ['pebble_throw'], text: 'Броня 2 вместо 1.', armor: 2 }),
  make('earth', 'P', 'miner', 'Гном-шахтёр', { abilities: ['dig'], text: 'На узле Земли даёт +2 маны вместо +1.', passive: { income: 2 } }),
  make('earth', 'P', 'clay', 'Глиняный солдат', { abilities: ['clay_wall'],
    text: 'При гибели оставляет на своей клетке камень-препятствие.', passive: { onDeath: 'clay' },
  }),

  // ---------------- Смерть ----------------
  make('death', 'K', 'king', 'Король-лич', { abilities: ['raise_dead'] }),
  make('death', 'Q', 'queen', 'Жнец', { abilities: ['reap'] }),
  make('death', 'R', 'rook', 'Костяной колосс', { abilities: ['drain'] }),
  make('death', 'B', 'bishop', 'Некромант', { abilities: ['curse'] }),
  make('death', 'N', 'knight', 'Кошмар', { abilities: ['terror'], text: 'Ужас: при атаке враг теряет 1 ману своей стихии.', passive: { onHit: 'nightmare' } }),
  make('death', 'P', 'skeleton', 'Скелет', { abilities: ['reassemble'], text: 'Восстание: при первой гибели остаётся с 1 HP.', passive: { revive: true } }),
  make('death', 'P', 'zombie', 'Зомби', { abilities: ['bite'],
    text: 'Крепкий (HP 4), но никогда не ходит на 2.', hp: 4, move: { kind: 'pawn', range: 1, firstRange: 1 },
  }),
  make('death', 'P', 'rat', 'Чумная крыса', { abilities: ['infect'], text: 'При гибели 1 урон всем соседям, своим тоже.', passive: { onDeath: 'plague' } }),

  // ---------------- Иллюзия ----------------
  make('illusion', 'K', 'king', 'Король масок', { abilities: ['mask_swap'] }),
  make('illusion', 'Q', 'queen', 'Иллюзионистка', { abilities: ['mind_swap'] }),
  make('illusion', 'R', 'rook', 'Зеркальный страж', { abilities: ['mirror_shield'], text: 'Отражение: атаковавший её получает 1 урон.', passive: { reflect: 'any' } }),
  make('illusion', 'B', 'bishop', 'Морок', { abilities: ['false_trail'] }),
  make('illusion', 'N', 'knight', 'Призрачный всадник', { abilities: ['blind'] }),
  make('illusion', 'P', 'phantom', 'Фантом', { abilities: ['phantom_veil'], text: 'Мираж срабатывает дважды.', mirage: 2 }),
  make('illusion', 'P', 'trickster', 'Обманка', { abilities: ['trick_swap'] }),
  make('illusion', 'P', 'jester', 'Шут', { abilities: ['tumble'],
    text: 'Сбить с толку: цель его атаки сдвигается на 1 клетку вбок — по возможности на узел чужой ей стихии.',
    passive: { onHit: 'jester' },
  }),

  // ---------------- Время ----------------
  make('time', 'K', 'king', 'Хронарх', { abilities: ['haste'] }),
  make('time', 'Q', 'queen', 'Хранитель вечности', { abilities: ['stasis'] }),
  make('time', 'R', 'rook', 'Страж часов', { abilities: ['toll'],
    text: 'Накопление: за каждый свой ход без действия +1 Атк (до +3), сбрасывается после атаки.',
    passive: { idleAtk: 'tower' },
  }),
  make('time', 'B', 'bishop', 'Провидец', { abilities: ['rewind'] }),
  make('time', 'N', 'knight', 'Скакун эпох', { abilities: ['time_jump'] }),
  make('time', 'P', 'sand', 'Песчинка', { abilities: ['quicksand'],
    text: 'С исходного ряда может пойти на 3.', move: { kind: 'pawn', range: 1, firstRange: 3 },
  }),
  make('time', 'P', 'sentinel', 'Часовой', { abilities: ['postpone'], text: 'Если в прошлый свой ход не двигался, Атк +1.', passive: { idleAtk: 'sentinel' } }),
  make('time', 'P', 'echo', 'Эхо', { abilities: ['resonance'],
    text: 'Эхо удара: цель его атаки получает ещё 1 урон в начале его следующего хода.', passive: { onHit: 'echo' },
  }),

  // ---------------- Свет ----------------
  make('light', 'K', 'king', 'Светлый государь', { abilities: ['bless'] }),
  make('light', 'Q', 'queen', 'Серафим', { abilities: ['holy_ray'] }),
  make('light', 'R', 'rook', 'Паладин', { abilities: ['smite'], text: 'Страж: враги рядом с ним могут атаковать только его.', passive: { taunt: true } }),
  make('light', 'B', 'bishop', 'Жрица света', { abilities: ['shield'] }),
  make('light', 'N', 'knight', 'Единорог', { abilities: ['cleanse'] }),
  make('light', 'P', 'novice', 'Послушник', { abilities: ['prayer'], text: 'Рядом со своим королём Атк +1.', passive: { devotee: true } }),
  make('light', 'P', 'firefly', 'Светлячок', { abilities: ['dazzle'],
    text: 'Враги, атакующие его, не получают бонус совпадения узла.', passive: { firefly: true },
  }),
  make('light', 'P', 'squire', 'Оруженосец', { abilities: ['squire_swap'] }),
];

/** Фигуры без стихии: чистые шаблоны типов — для тестов и сравнения баланса. */
export const PLAIN_DEFS: PieceDef[] = (['K', 'Q', 'R', 'B', 'N', 'P'] as const).map((type) => {
  const t = TYPE_TEMPLATES[type];
  return {
    id: `plain_${type}`,
    name: t.name,
    type,
    element: null,
    hp: t.hp,
    atk: t.atk,
    armor: 0,
    mirage: 0,
    move: t.move,
    attack: t.attack,
    abilities: [],
    passive: {},
    text: 'Без стихии: базовый шаблон типа.',
  };
});

export const STONE_DEF: PieceDef = {
  id: 'stone',
  name: 'Камень',
  type: 'S',
  element: null,
  hp: TYPE_TEMPLATES.S.hp,
  atk: 0,
  armor: 0,
  mirage: 0,
  move: { kind: 'none' },
  attack: { kind: 'none' },
  abilities: [],
  passive: {},
  text: 'Препятствие: не ходит и не атакует, его можно разрушить.',
};

const DEF_BY_ID: Record<string, PieceDef> = Object.fromEntries(
  [...PIECE_DEFS, ...PLAIN_DEFS, STONE_DEF].map((d) => [d.id, d]),
);

export function getDef(defId: string): PieceDef {
  const d = DEF_BY_ID[defId];
  if (!d) throw new Error(`Unknown piece: ${defId}`);
  return d;
}

export function hasDef(defId: string): boolean {
  return defId in DEF_BY_ID;
}

/** Стандартная фигура данного типа и стихии (для пешки — первая из вариантов). */
export function defFor(element: Element, type: PieceType): PieceDef {
  const d = PIECE_DEFS.find((p) => p.element === element && p.type === type);
  if (!d) throw new Error(`No piece ${type} for ${element}`);
  return d;
}
