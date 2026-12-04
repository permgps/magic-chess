import { describe, expect, it } from 'vitest';
import { ABILITIES, PIECE_DEFS, SPELLS } from '../engine';
import { findTerms } from './glossary';

describe('термины в логе', () => {
  it('находит каждое название фигуры, магии и чар целиком', () => {
    for (const name of [...PIECE_DEFS.map((d) => d.name), ...Object.values(ABILITIES).map((a) => a.name), ...Object.values(SPELLS).map((s) => s.name)]) {
      expect(findTerms(`Лог: ${name} (синий)`)).toEqual([name]);
    }
  });

  it('строки лога: названия и состояния', () => {
    expect(findTerms('Чары мага: Гранитный покров (−12⛰️)')).toEqual(['Гранитный покров']);
    expect(findTerms('Свои фигуры покрываются гранитом: +1 броня')).toEqual(['броня']);
    expect(findTerms('Некромант (красный) f5 атакует Пиромант (синий) d3 (3)')).toEqual(['Некромант', 'Пиромант']);
    expect(findTerms('Ладья (синий): щит поглотил удар')).toEqual(['Ладья', 'щит']);
  });

  it('не цепляет части слов', () => {
    expect(findTerms('Ход 45: синий')).toEqual([]);
    expect(findTerms('Мана: +1🔥 +1💧')).toEqual([]);
  });
});
