export type Element = 'fire' | 'water' | 'air' | 'earth' | 'death' | 'illusion' | 'time' | 'light';

export const ELEMENTS: Element[] = ['fire', 'water', 'air', 'earth', 'death', 'illusion', 'time', 'light'];

export const ELEMENT_INFO: Record<Element, { name: string; icon: string; color: string }> = {
  fire: { name: 'Огонь', icon: '🔥', color: '#f6c2b0' },
  water: { name: 'Вода', icon: '💧', color: '#b9d6f4' },
  air: { name: 'Воздух', icon: '🌪️', color: '#d7ece8' },
  earth: { name: 'Земля', icon: '⛰️', color: '#dccba8' },
  death: { name: 'Смерть', icon: '💀', color: '#c9c2d4' },
  illusion: { name: 'Иллюзия', icon: '🎭', color: '#e8d0f2' },
  time: { name: 'Время', icon: '⏳', color: '#f1e3ab' },
  light: { name: 'Свет', icon: '☀️', color: '#fbf3cf' },
};

export interface Trait {
  name: string;
  text: string;
  /** Сдвиг HP, атаки и дальности хода линейных фигур (ферзь, ладья, слон). */
  hp: number;
  atk: number;
  range: number;
}

/** Общие черты стихий (раздел 4 дизайн-документа). */
export const TRAITS: Record<Element, Trait> = {
  fire: { name: 'Пламя', text: 'Бьёт сильнее, но хрупче: Атк +1, HP −1.', hp: -1, atk: 1, range: 0 },
  water: { name: 'Живая вода', text: 'В начале своего хода +1 HP (не выше максимума).', hp: 0, atk: 0, range: 0 },
  air: {
    name: 'Полёт',
    text: 'При перемещении пролетает над фигурами (атаку фигуры по-прежнему останавливают). HP −1.',
    hp: -1, atk: 0, range: 0,
  },
  earth: { name: 'Камень', text: 'Броня 1: каждый полученный удар слабее на 1. HP +1, дальность хода −1.', hp: 1, atk: 0, range: -1 },
  death: { name: 'Жатва', text: 'Убив врага, восстанавливает 2 HP.', hp: 0, atk: 0, range: 0 },
  illusion: { name: 'Мираж', text: 'Первая атака врага по этой фигуре за партию промахивается. HP −1.', hp: -1, atk: 0, range: 0 },
  time: {
    name: 'Задержка',
    text: 'Враг, получивший от неё урон, не может перемещаться в свой следующий ход (атаковать может).',
    hp: 0, atk: 0, range: 0,
  },
  light: { name: 'Ответный удар', text: 'Если атакующий в пределах её собственной атаки — бьёт в ответ.', hp: 0, atk: 0, range: 0 },
};
