import { describe, expect, it } from 'vitest';
import { sq } from './board';
import { ELEMENTS } from './elements';
import { applyAction, RuleError } from './game';
import { attackTargets, legalMoves, pieceAt } from './movement';
import { at, battle, uniformNodes, type BattleOpts, type Spec } from './testUtils';
import type { AbilityId, GameState } from './types';

/** Бой на узлах Смерти (без бонусов совпадения для большинства фигур) и с запасом маны у обоих. */
function b(specs: Spec[], opts: BattleOpts = {}): GameState {
  const s = battle(specs, { nodes: uniformNodes('death'), ...opts });
  for (const p of [0, 1] as const) for (const e of ELEMENTS) s.mana[p][e] = 10;
  return s;
}
const cast = (s: GameState, from: string, id: AbilityId, ...targets: string[]) =>
  applyAction(s, { type: 'ability', pieceId: at(s, from).id, abilityId: id, targets: targets.map(sq) });
const attack = (s: GameState, from: string, to: string) =>
  applyAction(s, { type: 'attack', pieceId: at(s, from).id, targetId: at(s, to).id });
const move = (s: GameState, from: string, to: string) =>
  applyAction(s, { type: 'move', pieceId: at(s, from).id, ...sq(to) });
const skip = (s: GameState) => applyAction(s, { type: 'skip' });
const empty = (s: GameState, square: string) => pieceAt(s, sq(square)) === undefined;

describe('общие правила способностей', () => {
  it('списывает ману своей стихии и передаёт ход', () => {
    const s = cast(b([['air_queen', 0, 'a1'], ['R', 1, 'd4']]), 'a1', 'lightning', 'd4');
    expect(s.mana[0].air).toBe(4);
    expect(s.current).toBe(1);
  });

  it('без маны нельзя', () => {
    const s = b([['air_queen', 0, 'a1'], ['R', 1, 'd4']]);
    s.mana[0].air = 5;
    expect(() => cast(s, 'a1', 'lightning', 'd4')).toThrow(/маны/);
  });

  it('неподходящая цель отклоняется', () => {
    expect(() => cast(b([['air_queen', 0, 'a1'], ['R', 1, 'h8']]), 'a1', 'lightning', 'h8')).toThrow(RuleError);
  });
});

describe('Огонь', () => {
  it('Огненное дыхание бьёт всех на линии из 3 клеток', () => {
    const specs: Spec[] = [['fire_rook', 0, 'a1'], ['P', 1, 'a2'], ['P', 0, 'a3'], ['P', 1, 'a4'], ['P', 1, 'a5']];
    const s = cast(b(specs), 'a1', 'fire_breath', 'a2');
    expect(empty(s, 'a2') && empty(s, 'a3') && empty(s, 'a4')).toBe(true);
    expect(empty(s, 'a5')).toBe(false);
    const s2 = cast(b(specs, { settings: { friendlyFire: false } }), 'a1', 'fire_breath', 'a2');
    expect(empty(s2, 'a3')).toBe(false);
  });

  it('Огненный шар: 4 урона цели и 2 соседям', () => {
    const s = cast(b([['fire_bishop', 0, 'c1'], ['R', 1, 'e3'], ['R', 1, 'f4'], ['R', 0, 'f2']]), 'c1', 'fireball', 'e3');
    expect(at(s, 'e3').hp).toBe(2);
    expect(at(s, 'f4').hp).toBe(4);
    expect(at(s, 'f2').hp).toBe(4);
  });

  it('Огненный прыжок: прыжок и 2 урона врагам вокруг', () => {
    const s = cast(b([['fire_knight', 0, 'b1'], ['R', 1, 'd4'], ['P', 0, 'b2']]), 'b1', 'fire_leap', 'c3');
    expect(at(s, 'c3').defId).toBe('fire_knight');
    expect(at(s, 'd4').hp).toBe(4);
    expect(at(s, 'b2').hp).toBe(2);
  });
});

describe('Вода', () => {
  it('Цунами отталкивает врагов в радиусе 2; врезавшиеся получают урон', () => {
    const s = cast(
      b([['water_queen', 0, 'd4'], ['P', 1, 'e5'], ['P', 1, 'd6'], ['R', 1, 'c3'], ['P', 0, 'b2']]),
      'd4', 'tsunami',
    );
    expect(at(s, 'g7').type).toBe('P');
    expect(at(s, 'd8').type).toBe('P');
    expect(at(s, 'c3').hp).toBe(4);
  });

  it('Волна отталкивает первую фигуру на 3 клетки', () => {
    const s = cast(b([['water_rook', 0, 'a1'], ['R', 1, 'a3']]), 'a1', 'wave', 'a3');
    expect(at(s, 'a6').type).toBe('R');
    const s2 = cast(b([['water_rook', 0, 'a1'], ['R', 1, 'a3'], ['P', 1, 'a4']]), 'a1', 'wave', 'a3');
    expect(at(s2, 'a3').hp).toBe(4);
  });

  it('Исцеление: +4 HP', () => {
    expect(at(cast(b([['water_bishop', 0, 'c1'], ['R', 0, 'b2', 1]]), 'c1', 'heal', 'b2'), 'b2').hp).toBe(5);
  });

  it('Утянуть: враг оказывается вплотную и не может уйти', () => {
    const s = cast(b([['water_knight', 0, 'a1'], ['R', 1, 'a4']]), 'a1', 'pull', 'a4');
    expect(at(s, 'a2').owner).toBe(1);
    expect(legalMoves(s, at(s, 'a2'))).toEqual([]);
  });
});

describe('Воздух', () => {
  it('Порыв сдвигает любую фигуру', () => {
    const s = cast(b([['air_king', 0, 'e1'], ['P', 1, 'e3']]), 'e1', 'gust', 'e3', 'f3');
    expect(at(s, 'f3').owner).toBe(1);
  });

  it('Молния: 5 урона в радиусе 4', () => {
    expect(at(cast(b([['air_queen', 0, 'a1'], ['R', 1, 'd4']]), 'a1', 'lightning', 'd4'), 'd4').hp).toBe(1);
  });

  it('Цепная молния: 4 урона цели и 2 соседу', () => {
    const s = cast(b([['air_rook', 0, 'a1'], ['R', 1, 'a4'], ['R', 1, 'b4']]), 'a1', 'chain_lightning', 'a4');
    expect(at(s, 'a4').hp).toBe(2);
    expect(at(s, 'b4').hp).toBe(4);
  });

  it('Попутный ветер: своя фигура сразу ходит, другие действовать не могут', () => {
    let s = cast(b([['air_bishop', 0, 'c1'], ['R', 0, 'b2'], ['P', 0, 'h2']]), 'c1', 'tailwind', 'b2');
    expect(s.current).toBe(0);
    expect(() => move(s, 'h2', 'h3')).toThrow(RuleError);
    s = move(s, 'b2', 'b6');
    expect(s.current).toBe(1);
  });

  it('Налёт: прыжок и сразу атака', () => {
    let s = cast(b([['air_knight', 0, 'b1'], ['P', 1, 'd5']]), 'b1', 'raid', 'c3');
    expect(s.current).toBe(0);
    s = attack(s, 'c3', 'd5');
    expect(empty(s, 'd5')).toBe(true);
    expect(s.current).toBe(1);
  });
});

describe('Земля', () => {
  it('Землетрясение: 3 урона всем вокруг', () => {
    const s = cast(b([['earth_queen', 0, 'd4'], ['P', 1, 'd5'], ['P', 0, 'c3']]), 'd4', 'quake');
    expect(empty(s, 'd5') && empty(s, 'c3')).toBe(true);
  });

  it('Таран: удар Атк+3 и отталкивание', () => {
    const s = cast(b([['earth_rook', 0, 'a1'], ['R', 1, 'a3']]), 'a1', 'ram', 'a3');
    expect(at(s, 'a4').hp).toBe(1);
  });

  it('Каменная стена ставит камень', () => {
    const s = cast(b([['earth_bishop', 0, 'c1']]), 'c1', 'stone_wall', 'c3');
    expect(at(s, 'c3').type).toBe('S');
  });

  it('Подкоп: перемещение в радиусе 3', () => {
    expect(at(cast(b([['earth_knight', 0, 'b1']]), 'b1', 'burrow', 'e3'), 'e3').defId).toBe('earth_knight');
  });
});

describe('Смерть', () => {
  it('Поднять мёртвых — только если кто-то уже погиб', () => {
    const s = b([['death_king', 0, 'e1']]);
    expect(() => cast(s, 'e1', 'raise_dead', 'e2')).toThrow(/погиб/);
    s.deaths = 1;
    expect(at(cast(s, 'e1', 'raise_dead', 'e2'), 'e2').defId).toBe('death_skeleton');
  });

  it('Смертельный удар уничтожает врага с HP ≤ 4', () => {
    expect(empty(cast(b([['death_queen', 0, 'd1'], ['R', 1, 'd4', 4]]), 'd1', 'reap', 'd4'), 'd4')).toBe(true);
    expect(() => cast(b([['death_queen', 0, 'd1'], ['R', 1, 'd4', 5]]), 'd1', 'reap', 'd4')).toThrow(RuleError);
  });

  it('Высасывание: 4 урона и лечение себя', () => {
    const s = cast(b([['death_rook', 0, 'a1', 1], ['R', 1, 'a4']]), 'a1', 'drain', 'a4');
    expect(at(s, 'a4').hp).toBe(2);
    expect(at(s, 'a1').hp).toBe(5);
  });

  it('Проклятие: −2 Атк навсегда', () => {
    const s = cast(b([['death_bishop', 0, 'c1'], ['R', 1, 'e3']]), 'c1', 'curse', 'e3');
    expect(at(s, 'e3').curse).toBe(2);
  });
});

describe('Иллюзия', () => {
  it('Подмена: король меняется местами со своей фигурой', () => {
    const s = cast(b([['illusion_king', 0, 'e1'], ['R', 0, 'a1']]), 'e1', 'mask_swap', 'a1');
    expect(at(s, 'a1').type).toBe('K');
    expect(at(s, 'e1').type).toBe('R');
  });

  it('Морок разума меняет местами двух врагов', () => {
    const s = cast(b([['illusion_queen', 0, 'd1'], ['P', 1, 'd4'], ['R', 1, 'e4']]), 'd1', 'mind_swap', 'd4', 'e4');
    expect(at(s, 'd4').type).toBe('R');
    expect(at(s, 'e4').type).toBe('P');
  });

  it('Ложный след: телепорт в радиусе 3', () => {
    expect(at(cast(b([['illusion_bishop', 0, 'c1']]), 'c1', 'false_trail', 'f4'), 'f4').defId).toBe('illusion_bishop');
  });

  it('Ослепление: враг не может атаковать следующий ход, но может ходить', () => {
    const s = cast(b([['illusion_knight', 0, 'b1'], ['R', 1, 'b2']]), 'b1', 'blind', 'b2');
    expect(attackTargets(s, at(s, 'b2'))).toEqual([]);
    expect(legalMoves(s, at(s, 'b2')).length).toBeGreaterThan(0);
  });

  it('Обманка меняется местами с соседней своей фигурой бесплатно', () => {
    const s = cast(b([['illusion_trickster', 0, 'e2'], ['R', 0, 'e1']]), 'e2', 'trick_swap', 'e1');
    expect(at(s, 'e2').type).toBe('R');
  });
});

describe('Время', () => {
  it('Ускорение: своя фигура сразу делает действие', () => {
    let s = cast(b([['time_king', 0, 'e1'], ['R', 0, 'c1']]), 'e1', 'haste', 'c1');
    expect(s.current).toBe(0);
    s = move(s, 'c1', 'c3');
    expect(s.current).toBe(1);
  });

  it('Стазис: враг не действует свой следующий ход, урон в это время не проходит', () => {
    const s0 = b([['time_queen', 0, 'd1'], ['R', 1, 'd5'], ['Q', 0, 'g5']]);
    // Отложенный урон, который сработает в начале хода красного — в стазисе он не проходит.
    s0.pending.push({ targetId: at(s0, 'd5').id, amount: 1, onTurnOf: 1, sourceId: 0, label: 'тест' });
    let s = cast(s0, 'd1', 'stasis', 'd5');
    expect(legalMoves(s, at(s, 'd5'))).toEqual([]);
    expect(attackTargets(s, at(s, 'd5'))).toEqual([]);
    s = skip(s);
    expect(at(s, 'd5').hp).toBe(6);
    s = attack(s, 'g5', 'd5');
    expect(at(s, 'd5').hp).toBe(3);
  });

  it('Перемотка возвращает HP, потерянные за ход соперника', () => {
    let s = skip(b([['time_bishop', 0, 'c1'], ['R', 0, 'c2'], ['Q', 1, 'c5']]));
    s = attack(s, 'c5', 'c2');
    expect(at(s, 'c2').hp).toBe(3);
    s = cast(s, 'c1', 'rewind', 'c2');
    expect(at(s, 'c2').hp).toBe(6);
  });

  it('Прыжок во времени: исчезает и возвращается в начале своего хода', () => {
    let s = cast(b([['time_knight', 0, 'b1']]), 'b1', 'time_jump');
    expect(empty(s, 'b1')).toBe(true);
    s = skip(s);
    expect(at(s, 'b1').defId).toBe('time_knight');
  });
});

describe('Свет', () => {
  it('Благословение полностью исцеляет', () => {
    expect(at(cast(b([['light_king', 0, 'e1'], ['R', 0, 'd1', 1]]), 'e1', 'bless', 'd1'), 'd1').hp).toBe(6);
  });

  it('Луч света бьёт всех врагов на линии до 4 клеток сквозь фигуры', () => {
    const s = cast(
      b([['light_queen', 0, 'd1'], ['P', 1, 'd2'], ['P', 0, 'd3'], ['P', 1, 'd4'], ['P', 1, 'd5'], ['P', 1, 'd6']]),
      'd1', 'holy_ray', 'd2',
    );
    expect(empty(s, 'd2') && empty(s, 'd4') && empty(s, 'd5')).toBe(true);
    expect(empty(s, 'd3') || empty(s, 'd6')).toBe(false);
  });

  it('Щит света поглощает следующий удар', () => {
    let s = cast(b([['light_bishop', 0, 'c1'], ['R', 0, 'b2'], ['Q', 1, 'b5']]), 'c1', 'shield', 'b2');
    s = attack(s, 'b5', 'b2');
    expect(at(s, 'b2').hp).toBe(6);
    expect(at(s, 'b2').shield).toBe(false);
  });

  it('Очищение снимает эффекты и лечит на 3', () => {
    const s0 = b([['light_knight', 0, 'b1'], ['R', 0, 'b2', 2]]);
    at(s0, 'b2').curse = 1;
    at(s0, 'b2').delayedUntil = 99;
    const s = cast(s0, 'b1', 'cleanse', 'b2');
    expect(at(s, 'b2').curse).toBe(0);
    expect(at(s, 'b2').delayedUntil).toBe(0);
    expect(at(s, 'b2').hp).toBe(5);
  });

  it('Оруженосец заслоняет короля', () => {
    const s = cast(b([['light_squire', 0, 'e2'], ['K', 0, 'e1']]), 'e2', 'squire_swap', 'e1');
    expect(at(s, 'e2').type).toBe('K');
  });
});

describe('магия фигур по королю', () => {
  it('одно применение наносит королю не больше kingMagicCap (2) урона', () => {
    const s0 = b([['air_queen', 0, 'a1'], ['K', 1, 'd4'], ['K', 0, 'h1']]);
    const hp = at(s0, 'd4').hp;
    expect(at(cast(s0, 'a1', 'lightning', 'd4'), 'd4').hp).toBe(hp - 2);
  });

  it('ограничение не мешает бить остальных на линии', () => {
    const s0 = b([['light_queen', 0, 'a1'], ['R', 1, 'a3'], ['K', 1, 'a5'], ['K', 0, 'h1']]);
    const s = cast(s0, 'a1', 'holy_ray', 'a2');
    expect(at(s, 'a3').hp).toBe(at(s0, 'a3').hp - 4);
    expect(at(s, 'a5').hp).toBe(at(s0, 'a5').hp - 2);
  });

  it('kingMagicCap = 0 — без ограничения', () => {
    const s0 = b([['air_queen', 0, 'a1'], ['K', 1, 'd4'], ['K', 0, 'h1']], { settings: { kingMagicCap: 0 } });
    expect(at(cast(s0, 'a1', 'lightning', 'd4'), 'd4').hp).toBe(at(s0, 'd4').hp - 5);
  });
});
