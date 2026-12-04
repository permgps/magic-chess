import { describe, expect, it } from 'vitest';
import { legalActions } from './ai';
import { sq } from './board';
import { ELEMENTS } from './elements';
import { applyAction, createGame, RuleError } from './game';
import { attackTargets, legalMoves, pieceAt } from './movement';
import { SPELL_IDS, SPELLS, suggestSpells } from './spells';
import { at, battle, type BattleOpts, type Spec } from './testUtils';
import type { GameState, SpellId } from './types';

/** Бой с колодой чар у обоих игроков и запасом маны 20 в каждой стихии. */
function b(specs: Spec[], deck: SpellId[], opts: BattleOpts = {}): GameState {
  const s = battle(specs, opts);
  s.spells = [deck, deck];
  for (const p of [0, 1] as const) for (const e of ELEMENTS) s.mana[p][e] = 20;
  return s;
}
const cast = (s: GameState, id: SpellId, ...targets: string[]) =>
  applyAction(s, { type: 'spell', spellId: id, targets: targets.map(sq) });
const skip = (s: GameState) => applyAction(s, { type: 'skip' });
const empty = (s: GameState, square: string) => pieceAt(s, sq(square)) === undefined;
const kings: Spec[] = [['K', 0, 'e1'], ['K', 1, 'e8']];

describe('колода чар', () => {
  it('выбирается при расстановке, не больше spellDeck, без повторов', () => {
    let s = createGame();
    s = applyAction(s, { type: 'setSpells', spells: ['plague', 'fog', 'judgement'] });
    expect(s.spells[0]).toEqual(['plague', 'fog', 'judgement']);
    expect(() => applyAction(s, { type: 'setSpells', spells: ['plague', 'fog', 'judgement', 'granite'] })).toThrow(RuleError);
    expect(() => applyAction(s, { type: 'setSpells', spells: ['plague', 'plague'] })).toThrow(RuleError);
  });

  it('уменьшение колоды в настройках обрезает выбранные чары', () => {
    let s = applyAction(createGame(), { type: 'setSpells', spells: ['plague', 'fog', 'judgement'] });
    s = applyAction(s, { type: 'setSettings', settings: { spellDeck: 1 } });
    expect(s.spells[0]).toEqual(['plague']);
  });

  it('подбор колоды: нужного размера, без повторов, в основном по стихиям армии', () => {
    let s = createGame();
    for (const [def, x] of [['fire_king', 4], ['fire_rook', 0], ['fire_bishop', 2]] as const) {
      s = applyAction(s, { type: 'place', defId: def, x, y: 7 });
    }
    const deck = suggestSpells(s, 0, () => 0.3);
    expect(deck).toHaveLength(3);
    expect(new Set(deck).size).toBe(3);
    expect(deck.filter((id) => SPELLS[id].element === 'fire')).toHaveLength(2);
  });
});

describe('применение чар', () => {
  it('тратит ману своей стихии и передаёт ход', () => {
    const s = cast(b([...kings, ['R', 1, 'a8']], ['rockfall']), 'rockfall', 'a8');
    expect(s.mana[0].earth).toBe(20 - SPELLS.rockfall.cost);
    expect(at(s, 'a8').hp).toBe(1);
    expect(s.current).toBe(1);
  });

  it('нельзя: чар нет в колоде, не хватает маны, идёт дополнительное действие', () => {
    const s = b([...kings, ['R', 1, 'a8']], ['rockfall']);
    expect(() => cast(s, 'plague')).toThrow(/колоде/);
    s.mana[0].earth = 3;
    expect(() => cast(s, 'rockfall', 'a8')).toThrow(/маны/);
  });

  it('по королю одни чары наносят не больше 1 урона', () => {
    let s = cast(b([...kings, ['R', 1, 'e7']], ['thunderstorm', 'plague', 'doom_fire']), 'thunderstorm', 'e8');
    expect(at(s, 'e8').hp).toBe(7);
    expect(at(s, 'e7').hp).toBe(2);
    s = cast(skip(s), 'plague');
    expect(at(s, 'e8').hp).toBe(6);
  });

  it('Судный пожар бьёт всех, и своих тоже (если включён урон по своим)', () => {
    const specs: Spec[] = [...kings, ['R', 0, 'a1'], ['R', 1, 'a8']];
    const s = cast(b(specs, ['doom_fire']), 'doom_fire');
    expect(at(s, 'a1').hp).toBe(3);
    expect(at(s, 'a8').hp).toBe(3);
    expect(at(s, 'e1').hp).toBe(7);
    const s2 = cast(b(specs, ['doom_fire'], { settings: { friendlyFire: false } }), 'doom_fire');
    expect(at(s2, 'a1').hp).toBe(6);
  });

  it('Огненный дождь: 3 урона в квадрате 3×3 вокруг врага', () => {
    const s = cast(b([...kings, ['R', 1, 'c5'], ['R', 1, 'd6'], ['R', 1, 'f5']], ['fire_rain']), 'fire_rain', 'c5');
    expect(at(s, 'c5').hp).toBe(3);
    expect(at(s, 'd6').hp).toBe(3);
    expect(at(s, 'f5').hp).toBe(6);
  });

  it('Ледяные оковы: два своих хода враг не ходит и не атакует', () => {
    let s = cast(b([...kings, ['R', 1, 'a8'], ['R', 0, 'a2']], ['ice_chains']), 'ice_chains', 'a8');
    for (let i = 0; i < 2; i++) {
      expect(legalMoves(s, at(s, 'a8'))).toEqual([]);
      expect(attackTargets(s, at(s, 'a8'))).toEqual([]);
      s = skip(skip(s));
    }
    expect(legalMoves(s, at(s, 'a8')).length).toBeGreaterThan(0);
  });

  it('Ураган отбрасывает врагов ряда на 2 клетки назад; врезавшийся получает 2 урона', () => {
    const s = cast(b([...kings, ['R', 1, 'a5'], ['R', 1, 'c5'], ['P', 1, 'c7'], ['R', 0, 'h5']], ['hurricane']), 'hurricane', 'a5');
    expect(at(s, 'a7').type).toBe('R');
    expect(at(s, 'c6').hp).toBe(4);
    expect(at(s, 'h5').owner).toBe(0);
  });

  it('Обвал: при убийстве на клетке остаётся камень', () => {
    const s = cast(b([...kings, ['P', 1, 'b6']], ['rockfall']), 'rockfall', 'b6');
    expect(at(s, 'b6').type).toBe('S');
  });

  it('Кара уничтожает врага с HP ≤ 4, но не короля', () => {
    const s0 = b([...kings, ['R', 1, 'a8', 4], ['R', 1, 'b8']], ['judgement']);
    expect(empty(cast(s0, 'judgement', 'a8'), 'a8')).toBe(true);
    expect(() => cast(s0, 'judgement', 'b8')).toThrow(RuleError);
    expect(() => cast(s0, 'judgement', 'e8')).toThrow(RuleError);
  });

  it('Остановка времени: соперник пропускает ход, но получает ману', () => {
    const s0 = b([...kings], ['time_stop'], { settings: { kingIncome: true } });
    const s = cast(s0, 'time_stop');
    expect(s.current).toBe(0);
    expect(s.turn).toBe(3);
    expect(s.skipTurnOf).toBe(null);
  });

  it('Зов могил: два скелета рядом с королём, если кто-то уже погиб', () => {
    const s0 = b([...kings], ['grave_call']);
    expect(() => cast(s0, 'grave_call')).toThrow(/погиб/);
    s0.deaths = 1;
    const s = cast(s0, 'grave_call');
    expect(s.pieces.filter((p) => p.defId === 'death_skeleton' && p.owner === 0)).toHaveLength(2);
  });

  it('Гранитный покров и Тысяча отражений усиливают всех своих', () => {
    let s = cast(b([...kings, ['R', 0, 'a1']], ['granite', 'mass_mirage']), 'granite');
    expect(at(s, 'a1').armor).toBe(1);
    s = cast(skip(s), 'mass_mirage');
    expect(at(s, 'a1').mirage).toBe(1);
  });

  it('компьютер видит чары: все его действия с чарами допустимы', () => {
    const s = b([...kings, ['R', 1, 'a8'], ['P', 1, 'c6']], SPELL_IDS.slice(0, 16));
    s.deaths = 1;
    const spells = legalActions(s).filter((a) => a.type === 'spell');
    expect(spells.length).toBeGreaterThan(10);
    for (const a of spells) expect(() => applyAction(s, a)).not.toThrow();
  });
});
