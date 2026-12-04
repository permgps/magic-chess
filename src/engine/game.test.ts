import { describe, expect, it } from 'vitest';
import { sq } from './board';
import { RuleError, applyAction, createGame } from './game';
import { at, battle } from './testUtils';
import type { Action, GameState } from './types';

function run(s: GameState, ...actions: Action[]): GameState {
  return actions.reduce(applyAction, s);
}

const place = (t: string, square: string): Action => ({
  type: 'place',
  defId: t.length === 1 ? `plain_${t}` : t,
  ...sq(square),
});

describe('расстановка', () => {
  it('синий ставит только в ряды 1–2, красный — в 7–8', () => {
    let s = createGame();
    s = run(s, place('K', 'e1'), place('P', 'a2'));
    expect(() => applyAction(s, place('P', 'a3'))).toThrow(RuleError);

    s = run(s, { type: 'finishSetup' });
    expect(s.setupPlayer).toBe(1);
    expect(() => applyAction(s, place('K', 'e2'))).toThrow(RuleError);
    s = run(s, place('K', 'e8'), place('P', 'a7'));
    expect(s.pieces.filter((p) => p.owner === 1)).toHaveLength(2);
  });

  it('нельзя ставить на занятую клетку', () => {
    const s = run(createGame(), place('K', 'e1'));
    expect(() => applyAction(s, place('Q', 'e1'))).toThrow(RuleError);
  });

  it('шахматная квота', () => {
    let s = run(createGame(), place('R', 'a1'), place('R', 'h1'));
    expect(() => applyAction(s, place('R', 'b1'))).toThrow(/не больше 2/);
    s = run(s, place('K', 'e1'));
    expect(() => applyAction(s, place('K', 'd1'))).toThrow(RuleError);
    s = run(s, place('Q', 'd1'));
    expect(() => applyAction(s, place('Q', 'c1'))).toThrow(RuleError);
  });

  it('без короля закончить расстановку нельзя', () => {
    const s = run(createGame(), place('Q', 'd1'));
    expect(() => applyAction(s, { type: 'finishSetup' })).toThrow(/Король/);
  });

  it('свою фигуру можно убрать', () => {
    const s = run(createGame(), place('K', 'e1'), { type: 'remove', ...sq('e1') });
    expect(s.pieces).toHaveLength(0);
  });

  it('фигуру можно перенести, а с другой своей — поменять местами', () => {
    let s = run(createGame(), place('K', 'e1'), place('Q', 'd1'));
    const king = at(s, 'e1').id;
    s = run(s, { type: 'relocate', from: sq('e1'), to: sq('e2') });
    expect(at(s, 'e2').id).toBe(king);
    expect(at(s, 'e2').startY).toBe(sq('e2').y);
    expect(s.pieces.some((p) => p.x === sq('e1').x && p.y === sq('e1').y)).toBe(false);
    s = run(s, { type: 'relocate', from: sq('e2'), to: sq('d1') });
    expect(at(s, 'd1').id).toBe(king);
    expect(at(s, 'e2').type).toBe('Q');
    expect(s.pieces).toHaveLength(2);
    expect(() => applyAction(s, { type: 'relocate', from: sq('d1'), to: sq('d3') })).toThrow(RuleError);
  });

  it('после расстановки обоих начинается бой, первым ходит синий', () => {
    const s = run(
      createGame(),
      place('K', 'e1'),
      { type: 'finishSetup' },
      place('K', 'e8'),
      { type: 'finishSetup' },
    );
    expect(s.phase).toBe('battle');
    expect(s.current).toBe(0);
    expect(s.turn).toBe(1);
  });
});

describe('бой', () => {
  it('ход передаёт очередь сопернику', () => {
    const s0 = battle([['K', 0, 'e1'], ['K', 1, 'e8']]);
    const s1 = applyAction(s0, { type: 'move', pieceId: at(s0, 'e1').id, ...sq('e2') });
    expect(at(s1, 'e2').type).toBe('K');
    expect(s1.current).toBe(1);
    expect(s1.turn).toBe(2);
  });

  it('нельзя ходить чужой фигурой и нельзя ходить не по правилам', () => {
    const s = battle([['K', 0, 'e1'], ['K', 1, 'e8']]);
    expect(() => applyAction(s, { type: 'move', pieceId: at(s, 'e8').id, ...sq('e7') })).toThrow(/соперника/);
    expect(() => applyAction(s, { type: 'move', pieceId: at(s, 'e1').id, ...sq('e3') })).toThrow(RuleError);
  });

  it('атака снимает HP по силе атаки, атакующий остаётся на месте', () => {
    const s0 = battle([['K', 0, 'e1'], ['Q', 0, 'd1'], ['K', 1, 'e8'], ['R', 1, 'd4']]);
    const s1 = applyAction(s0, { type: 'attack', pieceId: at(s0, 'd1').id, targetId: at(s0, 'd4').id });
    expect(at(s1, 'd4').hp).toBe(6 - 3);
    expect(at(s1, 'd1').type).toBe('Q');
    expect(s1.current).toBe(1);
  });

  it('фигура с 0 HP погибает и снимается с поля', () => {
    const s0 = battle([['K', 0, 'e1'], ['Q', 0, 'd1'], ['K', 1, 'e8'], ['R', 1, 'd4', 3]]);
    const s1 = applyAction(s0, { type: 'attack', pieceId: at(s0, 'd1').id, targetId: at(s0, 'd4').id });
    expect(s1.pieces).toHaveLength(3);
    expect(s1.log.some((e) => e.kind === 'death')).toBe(true);
  });

  it('гибель короля — победа соперника, дальше ходить нельзя', () => {
    const s0 = battle([['K', 0, 'e1'], ['Q', 0, 'e5'], ['K', 1, 'e8', 2]]);
    const s1 = applyAction(s0, { type: 'attack', pieceId: at(s0, 'e5').id, targetId: at(s0, 'e8').id });
    expect(s1.phase).toBe('over');
    expect(s1.winner).toBe(0);
    expect(() => applyAction(s1, { type: 'skip' })).toThrow(RuleError);
  });

  it('нельзя атаковать недоступную цель', () => {
    const s = battle([['K', 0, 'e1'], ['R', 0, 'a1'], ['K', 1, 'e8'], ['P', 1, 'a6']]);
    expect(() => applyAction(s, { type: 'attack', pieceId: at(s, 'a1').id, targetId: at(s, 'a6').id })).toThrow(
      RuleError,
    );
  });

  it('пропуск хода', () => {
    const s = applyAction(battle([['K', 0, 'e1'], ['K', 1, 'e8']]), { type: 'skip' });
    expect(s.current).toBe(1);
  });

  it('applyAction не меняет исходное состояние', () => {
    const s0 = battle([['K', 0, 'e1'], ['K', 1, 'e8']]);
    const before = JSON.stringify(s0);
    applyAction(s0, { type: 'move', pieceId: at(s0, 'e1').id, ...sq('e2') });
    expect(JSON.stringify(s0)).toBe(before);
  });
});

describe('случайная армия на своих узлах', () => {
  it('ставит больше фигур на узлы своей стихии, король — в заднем ряду, клетки не повторяются', async () => {
    const { arrangeOnNodes, standardArmyActions } = await import('./game');
    const { PIECE_DEFS, getDef } = await import('./pieces');
    const { makeRng } = await import('./rng');
    let better = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const rng = makeRng(seed);
      const s = createGame({ seed, settings: { nodeLayout: 'all' } });
      const owner = (seed % 2) as 0 | 1;
      const army = standardArmyActions(owner, (type) => {
        const options = PIECE_DEFS.filter((d) => d.type === type);
        return options[Math.floor(rng() * options.length)].id;
      });
      const arranged = arrangeOnNodes(s, owner, army);
      const matches = (list: typeof army) =>
        list.filter((a) => a.type === 'place' && s.nodes[a.y][a.x] === getDef(a.defId).element).length;
      expect(matches(arranged)).toBeGreaterThanOrEqual(matches(army));
      if (matches(arranged) > matches(army)) better++;
      const places = arranged.filter((a) => a.type === 'place');
      expect(new Set(places.map((a) => `${a.x},${a.y}`)).size).toBe(16);
      expect(places.map((a) => a.defId).sort()).toEqual(army.map((a) => (a.type === 'place' ? a.defId : '')).sort());
      const king = places.find((a) => getDef(a.defId).type === 'K')!;
      expect(king.y).toBe(owner === 0 ? 7 : 0);
      // Расстановка проходит по правилам.
      let st = s;
      if (owner === 1) {
        for (const a of standardArmyActions(0, (t) => `plain_${t}`)) st = applyAction(st, a);
        st = applyAction(st, { type: 'finishSetup' });
      }
      for (const a of arranged) st = applyAction(st, a);
    }
    expect(better).toBeGreaterThan(30);
  });
});

describe('копия состояния', () => {
  it('cloneState совпадает с глубокой копией и не разделяет изменяемые части', async () => {
    const { cloneState } = await import('./game');
    const s = battle([['fire_king', 0, 'e1'], ['K', 1, 'e8'], ['R', 1, 'a8']]);
    s.pending.push({ targetId: 1, amount: 1, onTurnOf: 1, sourceId: 0, label: 'x' });
    s.bonus = { pieceId: 0, allow: 'any' };
    const c = cloneState(s);
    expect(c).toEqual(structuredClone(s));
    c.pieces[0].hp = 99;
    c.mana[0].fire = 99;
    c.pending[0].amount = 99;
    c.bonus!.allow = 'move';
    c.settings.startMana = 99;
    expect(s.pieces[0].hp).not.toBe(99);
    expect(s.mana[0].fire).not.toBe(99);
    expect(s.pending[0].amount).toBe(1);
    expect(s.bonus.allow).toBe('any');
    expect(s.settings.startMana).not.toBe(99);
  });
});
