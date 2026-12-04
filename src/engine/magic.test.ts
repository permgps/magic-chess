import { describe, expect, it } from 'vitest';
import { sq } from './board';
import { ELEMENTS } from './elements';
import { applyAction, createBattle, createGame } from './game';
import { attackTargets, effectiveAtk, legalMoves } from './movement';
import { PIECE_DEFS } from './pieces';
import { at, battle, uniformNodes, type BattleOpts, type Spec } from './testUtils';
import type { AbilityId, GameState } from './types';

function b(specs: Spec[], opts: BattleOpts = {}): GameState {
  const s = battle(specs, { nodes: uniformNodes('death'), ...opts });
  for (const p of [0, 1] as const) for (const e of ELEMENTS) s.mana[p][e] = 10;
  return s;
}
const cast = (s: GameState, from: string, id: AbilityId, ...targets: string[]) =>
  applyAction(s, { type: 'ability', pieceId: at(s, from).id, abilityId: id, targets: targets.map(sq) });

describe('магия у каждой фигуры', () => {
  it('у всех 64 фигур есть хотя бы одна способность', () => {
    expect(PIECE_DEFS.filter((d) => d.abilities.length === 0).map((d) => d.name)).toEqual([]);
  });

  it('Огненная стрела бьёт первого врага на диагонали до 4 клеток', () => {
    const s = cast(b([['fire_imp', 0, 'a2'], ['R', 1, 'e6']]), 'a2', 'fire_bolt', 'e6');
    expect(at(s, 'e6').hp).toBe(1);
  });

  it('Испепеление: 4 урона сразу и 2 в начале хода хозяина цели', () => {
    const s0 = b([['fire_queen', 0, 'd1'], ['R', 1, 'd4']]);
    at(s0, 'd4').maxHp = at(s0, 'd4').hp = 10;
    const s = cast(s0, 'd1', 'incinerate', 'd4');
    expect(at(s, 'd4').hp).toBe(10 - 6);
  });

  it('Пикирование: перелёт вперёд и сразу атака', () => {
    const s0 = b([['air_swift', 0, 'a2'], ['P', 0, 'a3'], ['P', 1, 'b6', 5]]);
    let s = cast(s0, 'a2', 'dive', 'a5');
    expect(s.current).toBe(0);
    expect(s.bonus?.allow).toBe('attack');
    s = applyAction(s, { type: 'attack', pieceId: at(s, 'a5').id, targetId: at(s, 'b6').id });
    expect(at(s, 'b6').hp).toBeLessThan(5);
    expect(s.current).toBe(1);
  });

  it('Копать: +1 мана Земли, на узле Земли +2', () => {
    expect(cast(b([['earth_miner', 0, 'a2']]), 'a2', 'dig').mana[0].earth).toBe(11);
    expect(cast(b([['earth_miner', 0, 'a2']], { nodes: uniformNodes('earth') }), 'a2', 'dig').mana[0].earth).toBe(12);
  });

  it('Ужас: враг не ходит и не атакует свой ход', () => {
    const s = cast(b([['death_knight', 0, 'a1'], ['R', 1, 'b3'], ['P', 0, 'b2']]), 'a1', 'terror', 'b3');
    expect(legalMoves(s, at(s, 'b3'))).toEqual([]);
    expect(attackTargets(s, at(s, 'b3'))).toEqual([]);
  });

  it('Кувырок: Шут меняется местами с соседним врагом', () => {
    const s0 = b([['illusion_jester', 0, 'a2'], ['P', 1, 'b3']]);
    const s = cast(s0, 'a2', 'tumble', 'b3');
    expect(at(s, 'a2').id).toBe(at(s0, 'b3').id);
    expect(at(s, 'b3').id).toBe(at(s0, 'a2').id);
  });

  it('Бой часов: Страж часов сразу получает +3 Атк', () => {
    const s0 = b([['time_rook', 0, 'a1']]);
    const before = effectiveAtk(s0, at(s0, 'a1'));
    const s = cast(s0, 'a1', 'toll');
    expect(effectiveAtk(s, at(s, 'a1'))).toBe(before + 3);
  });

  it('Уйти в панцирь: щит поглощает удар', () => {
    let s = cast(b([['water_crab', 0, 'a2'], ['R', 1, 'a5']]), 'a2', 'shell');
    const hp = at(s, 'a2').hp;
    s = applyAction(s, { type: 'attack', pieceId: at(s, 'a5').id, targetId: at(s, 'a2').id });
    expect(at(s, 'a2').hp).toBe(hp);
    expect(at(s, 'a2').shield).toBe(false);
  });
});

describe('ускоренная мана', () => {
  it('по умолчанию у игроков по 3 маны каждой стихии', () => {
    expect(createGame({ seed: 1 }).settings.startMana).toBe(3);
    const s = createBattle([{ def: 'plain_K', owner: 0, x: 4, y: 7 }, { def: 'plain_K', owner: 1, x: 4, y: 0 }]);
    expect(s.mana[0].fire).toBe(3);
    expect(s.mana[1].light).toBe(3);
  });

  it('король приносит +1 ману своей стихии каждый ход (настройка)', () => {
    const specs: Spec[] = [['fire_king', 0, 'e1'], ['K', 1, 'e8']];
    expect(battle(specs, { nodes: uniformNodes('death'), settings: { kingIncome: true } }).mana[0].fire).toBe(1);
    expect(battle(specs, { nodes: uniformNodes('death') }).mana[0].fire).toBe(0);
  });
});

describe('состояния при расстановке', () => {
  it('у только что поставленной фигуры нет стазиса, задержки и ослепления', async () => {
    const { isBlind, isDelayed, isInStasis } = await import('./movement');
    let s = createGame({ seed: 1 });
    s = applyAction(s, { type: 'place', defId: 'fire_king', ...sq('e1') });
    const pc = s.pieces[0];
    expect([isBlind(s, pc), isDelayed(s, pc), isInStasis(s, pc)]).toEqual([false, false, false]);
  });
});

describe('магия пробивает броню', () => {
  it('заклинание наносит полный урон бронированной цели, атака — с учётом брони', () => {
    const s0 = b([['earth_pebble', 1, 'e6'], ['fire_imp', 0, 'e4'], ['plain_Q', 0, 'h3']]);
    const pebble = at(s0, 'e6');
    pebble.maxHp = pebble.hp = 10; // броня 2
    expect(at(cast(s0, 'e4', 'fire_bolt', 'e6'), 'e6').hp).toBe(5);
    const s1 = applyAction(s0, { type: 'move', pieceId: at(s0, 'h3').id, ...sq('h6') });
    const s2 = applyAction(applyAction(s1, { type: 'skip' }), { type: 'attack', pieceId: at(s1, 'h6').id, targetId: pebble.id });
    expect(at(s2, 'e6').hp).toBe(10 - Math.max(0, effectiveAtk(s1, at(s1, 'h6')) - 2));
  });

  it('отложенный урон от магии тоже пробивает броню', () => {
    const s0 = b([['fire_torch', 0, 'e4'], ['earth_pebble', 1, 'e6']]);
    at(s0, 'e6').maxHp = at(s0, 'e6').hp = 6;
    const s = cast(s0, 'e4', 'ignite', 'e6');
    expect(at(s, 'e6').hp).toBe(2);
  });
});
