import { describe, expect, it } from 'vitest';
import { attackTargets, legalMoves } from './movement';
import { at, battle, names } from './testUtils';

const moves = (specs: Parameters<typeof battle>[0], square: string) => {
  const s = battle(specs);
  return names(legalMoves(s, at(s, square)));
};
const targets = (specs: Parameters<typeof battle>[0], square: string) => {
  const s = battle(specs);
  return names(attackTargets(s, at(s, square)));
};

describe('ходы', () => {
  it('король: 1 клетка в любую сторону', () => {
    expect(moves([['K', 0, 'e4']], 'e4')).toEqual(['d3', 'd4', 'd5', 'e3', 'e5', 'f3', 'f4', 'f5']);
  });

  it('король в углу', () => {
    expect(moves([['K', 0, 'a1']], 'a1')).toEqual(['a2', 'b1', 'b2']);
  });

  it('ферзь: до 3 клеток по прямым и диагоналям', () => {
    const m = moves([['Q', 0, 'd4']], 'd4');
    expect(m).toHaveLength(24);
    expect(m).toContain('d7');
    expect(m).not.toContain('d8');
    expect(m).toContain('g7');
    expect(m).not.toContain('h4');
  });

  it('ферзь не проходит сквозь фигуры', () => {
    const m = moves([['Q', 0, 'd4'], ['P', 0, 'd6'], ['P', 1, 'f6']], 'd4');
    expect(m).toContain('d5');
    expect(m).not.toContain('d6');
    expect(m).not.toContain('d7');
    expect(m).toContain('e5');
    expect(m).not.toContain('f6');
    expect(m).not.toContain('g7');
  });

  it('ладья: до 4 клеток по прямым', () => {
    expect(moves([['R', 0, 'a1']], 'a1')).toEqual(['a2', 'a3', 'a4', 'a5', 'b1', 'c1', 'd1', 'e1']);
  });

  it('слон: до 4 клеток по диагоналям', () => {
    expect(moves([['B', 0, 'c1']], 'c1')).toEqual(['a3', 'b2', 'd2', 'e3', 'f4', 'g5']);
  });

  it('конь перепрыгивает фигуры', () => {
    const specs: Parameters<typeof battle>[0] = [
      ['N', 0, 'b1'], ['P', 0, 'a2'], ['P', 0, 'b2'], ['P', 0, 'c2'], ['P', 0, 'c1'],
    ];
    expect(moves(specs, 'b1')).toEqual(['a3', 'c3', 'd2']);
  });

  it('конь не прыгает на занятую клетку', () => {
    expect(moves([['N', 0, 'b1'], ['P', 1, 'c3']], 'b1')).toEqual(['a3', 'd2']);
  });

  it('пешка синего с исходного ряда: на 1 или 2 вперёд (вверх)', () => {
    expect(moves([['P', 0, 'e2']], 'e2')).toEqual(['e3', 'e4']);
  });

  it('пешка красного ходит вниз', () => {
    expect(moves([['P', 1, 'e7']], 'e7')).toEqual(['e5', 'e6']);
  });

  it('пешка не с исходного ряда — только на 1', () => {
    const s = battle([['P', 0, 'e2'], ['K', 1, 'a8']]);
    const pawn = at(s, 'e2');
    pawn.y -= 1; // как будто уже сходила на e3
    expect(names(legalMoves(s, pawn))).toEqual(['e4']);
  });

  it('пешка не прыгает через фигуру и не ходит на занятую клетку', () => {
    expect(moves([['P', 0, 'e2'], ['P', 1, 'e3']], 'e2')).toEqual([]);
    expect(moves([['P', 0, 'e2'], ['P', 1, 'e4']], 'e2')).toEqual(['e3']);
  });
});

describe('атака', () => {
  it('ладья бьёт первую фигуру на линии, вторая закрыта', () => {
    expect(targets([['R', 0, 'a1'], ['P', 1, 'a4'], ['P', 1, 'a5']], 'a1')).toEqual(['a4']);
  });

  it('своя фигура закрывает линию атаки', () => {
    expect(targets([['R', 0, 'a1'], ['P', 0, 'a3'], ['P', 1, 'a4']], 'a1')).toEqual([]);
  });

  it('атака не дальше длины хода', () => {
    expect(targets([['R', 0, 'a1'], ['P', 1, 'a6']], 'a1')).toEqual([]);
    expect(targets([['R', 0, 'a1'], ['P', 1, 'e1']], 'a1')).toEqual(['e1']);
  });

  it('слон бьёт по диагонали, ферзь — по всем линиям до 3', () => {
    expect(targets([['B', 0, 'c1'], ['P', 1, 'g5'], ['P', 1, 'c3']], 'c1')).toEqual(['g5']);
    expect(targets([['Q', 0, 'd4'], ['P', 1, 'd7'], ['P', 1, 'd8'], ['P', 1, 'a1'], ['P', 1, 'h4']], 'd4')).toEqual([
      'a1',
      'd7',
    ]);
  });

  it('король бьёт 8 соседних клеток', () => {
    expect(targets([['K', 0, 'e4'], ['P', 1, 'd5'], ['P', 1, 'f3'], ['P', 1, 'e6']], 'e4')).toEqual(['d5', 'f3']);
  });

  it('конь бьёт клетки прыжка даже через фигуры', () => {
    const specs: Parameters<typeof battle>[0] = [
      ['N', 0, 'b1'], ['P', 0, 'a2'], ['P', 0, 'b2'], ['P', 0, 'c2'], ['P', 1, 'c3'], ['P', 1, 'b3'],
    ];
    expect(targets(specs, 'b1')).toEqual(['c3']);
  });

  it('пешка синего бьёт 3 клетки впереди', () => {
    const specs: Parameters<typeof battle>[0] = [
      ['P', 0, 'e4'],
      ['P', 1, 'd5'], ['P', 1, 'e5'], ['P', 1, 'f5'],
      ['P', 1, 'd4'], ['P', 1, 'f4'], ['P', 1, 'e3'],
    ];
    expect(targets(specs, 'e4')).toEqual(['d5', 'e5', 'f5']);
  });

  it('пешка красного бьёт вниз', () => {
    expect(targets([['P', 1, 'e5'], ['P', 0, 'd4'], ['P', 0, 'e6']], 'e5')).toEqual(['d4']);
  });

  it('свои фигуры не цели', () => {
    expect(targets([['K', 0, 'e4'], ['P', 0, 'e5']], 'e4')).toEqual([]);
  });
});
