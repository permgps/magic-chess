import { describe, expect, it } from 'vitest';
import { sq } from './board';
import { ELEMENTS } from './elements';
import { applyAction, createGame, generateNodes, incomePreview } from './game';
import { attackTargets, effectiveAtk, legalMoves, pieceAt } from './movement';
import { getDef } from './pieces';
import { at, battle, names, uniformNodes, type BattleOpts, type Spec } from './testUtils';
import type { GameState } from './types';

const attack = (s: GameState, from: string, to: string) =>
  applyAction(s, { type: 'attack', pieceId: at(s, from).id, targetId: at(s, to).id });
const move = (s: GameState, from: string, to: string) =>
  applyAction(s, { type: 'move', pieceId: at(s, from).id, ...sq(to) });
const skip = (s: GameState) => applyAction(s, { type: 'skip' });
const deathNodes: BattleOpts = { nodes: uniformNodes('death') };
const b = (specs: Spec[], opts: BattleOpts = deathNodes) => battle(specs, opts);

describe('узлы силы', () => {
  it('каждый ряд — перестановка 8 стихий; нижняя половина — зеркало верхней', () => {
    const rows = generateNodes(42, true);
    for (const row of rows) expect([...row].sort()).toEqual([...ELEMENTS].sort());
    expect(rows[7]).toEqual(rows[0]);
    expect(rows[4]).toEqual(rows[3]);
  });

  it('одинаковый seed — одинаковая раскладка, разный — разная', () => {
    expect(generateNodes(7, true)).toEqual(generateNodes(7, true));
    expect(generateNodes(7, true)).not.toEqual(generateNodes(8, true));
  });

  it('раскладка center: в рядах расстановки узлов нет, в рядах 3–6 — перестановки стихий', () => {
    const rows = generateNodes(42, true, 'center');
    for (const y of [0, 1, 6, 7]) expect(rows[y].every((e) => e === null)).toBe(true);
    for (const y of [2, 3, 4, 5]) expect([...rows[y]].sort()).toEqual([...ELEMENTS].sort());
    expect(rows.slice(2, 6)).toEqual(generateNodes(42, true).slice(2, 6));
  });

  it('смена раскладки в настройках перегенерирует узлы', () => {
    const s = applyAction(createGame({ seed: 5 }), { type: 'setSettings', settings: { nodeLayout: 'center' } });
    expect(s.nodes).toEqual(generateNodes(5, true, 'center'));
  });

  it('переключение зеркальности перегенерирует узлы', () => {
    const s = applyAction(createGame({ seed: 5 }), { type: 'setSettings', settings: { mirrorNodes: false } });
    expect(s.nodes).toEqual(generateNodes(5, false, 'center'));
  });
});

describe('мана', () => {
  it('+1 за фигуру на узле своей стихии в начале своего хода, мана копится', () => {
    let s = b([['fire_rook', 0, 'a1']], { nodes: uniformNodes('fire') });
    expect(s.mana[0].fire).toBe(1);
    s = skip(skip(s));
    expect(s.mana[0].fire).toBe(2);
    expect(s.mana[1].fire).toBe(0);
  });

  it('фигура на чужом узле маны не даёт', () => {
    expect(b([['fire_rook', 0, 'a1']], { nodes: uniformNodes('water') }).mana[0].fire).toBe(0);
  });

  it('Гном-шахтёр даёт +2', () => {
    expect(b([['earth_miner', 0, 'a2']], { nodes: uniformNodes('earth') }).mana[0].earth).toBe(2);
  });

  it('раскладка tiered: в рядах 3–6 узел даёт +2, в рядах расстановки +1', () => {
    const s = b([['fire_rook', 0, 'a1'], ['fire_spark', 0, 'b4'], ['earth_miner', 0, 'c5']], {
      nodes: uniformNodes('fire').map((row) => row.map((e, x) => (x === 2 ? 'earth' : e))),
      settings: { nodeLayout: 'tiered' },
    });
    const inc = incomePreview(s, 0);
    expect(inc.fire).toBe(1 + 2);
    expect(inc.earth).toBe(3); // шахтёр: свои +2 и ещё +1 за середину поля
  });

  it('прогноз дохода', () => {
    const s = b([['fire_rook', 1, 'a8'], ['fire_spark', 1, 'b7']], { nodes: uniformNodes('fire') });
    expect(incomePreview(s, 1).fire).toBe(2);
  });
});

describe('бонус совпадения', () => {
  it('+1 к атаке на узле своей стихии', () => {
    expect(effectiveAtk(b([['fire_rook', 0, 'a1']], { nodes: uniformNodes('fire') }), at(b([['fire_rook', 0, 'a1']], { nodes: uniformNodes('fire') }), 'a1'))).toBe(4);
    const s = b([['fire_rook', 0, 'a1']]);
    expect(effectiveAtk(s, at(s, 'a1'))).toBe(3);
  });

  it('Светлячок лишает атакующего бонуса узла', () => {
    const s = b([['fire_rook', 0, 'a1'], ['light_firefly', 1, 'a3']], { nodes: uniformNodes('fire') });
    expect(effectiveAtk(s, at(s, 'a1'), at(s, 'a3'))).toBe(3);
  });
});

describe('черты стихий', () => {
  it('Огонь: Атк +1, HP −1', () => {
    expect(getDef('fire_queen').atk).toBe(4);
    expect(getDef('fire_queen').hp).toBe(4);
  });

  it('Земля: дальность −1 и броня 1', () => {
    const s = b([['earth_rook', 0, 'a1'], ['Q', 1, 'd4']], { nodes: uniformNodes('death'), current: 1 });
    expect(names(legalMoves(s, at(s, 'a1')))).toContain('a4');
    expect(names(legalMoves(s, at(s, 'a1')))).not.toContain('a5');
    const s2 = b([['earth_rook', 0, 'a1'], ['Q', 1, 'a4']], { current: 1 });
    expect(at(attack(s2, 'a4', 'a1'), 'a1').hp).toBe(7 - 2);
  });

  it('Воздух: перелетает фигуры, но атаку фигуры по-прежнему закрывают', () => {
    const s = b([['air_rook', 0, 'a1'], ['P', 0, 'a2'], ['P', 1, 'a3']]);
    const m = names(legalMoves(s, at(s, 'a1')));
    expect(m).toContain('a4');
    expect(m).not.toContain('a2');
    expect(attackTargets(s, at(s, 'a1'))).toEqual([]);
  });

  it('Вода: +1 HP в начале своего хода', () => {
    expect(at(b([['water_rook', 0, 'a1', 3]]), 'a1').hp).toBe(4);
  });

  it('Смерть: убив врага, лечится на 2', () => {
    const s = attack(b([['death_rook', 0, 'a1', 3], ['P', 1, 'a3']]), 'a1', 'a3');
    expect(at(s, 'a1').hp).toBe(5);
  });

  it('Иллюзия: первая атака промахивается; у Фантома — две', () => {
    let s = b([['Q', 0, 'a1'], ['illusion_rook', 1, 'a4']]);
    s = attack(s, 'a1', 'a4');
    expect(at(s, 'a4').hp).toBe(5);
    s = attack(skip(s), 'a1', 'a4');
    expect(at(s, 'a4').hp).toBe(2);
    expect(getDef('illusion_phantom').mirage).toBe(2);
  });

  it('Время: раненый враг не может ходить следующий ход, но может атаковать', () => {
    const s = attack(b([['time_rook', 0, 'a1'], ['R', 1, 'a4']]), 'a1', 'a4');
    expect(at(s, 'a4').hp).toBe(4);
    expect(legalMoves(s, at(s, 'a4'))).toEqual([]);
    expect(attackTargets(s, at(s, 'a4')).length).toBe(1);
    const later = skip(skip(s));
    expect(legalMoves(later, at(later, 'a4')).length).toBeGreaterThan(0);
  });

  it('Свет: ответный удар, если атакующий в пределах его атаки', () => {
    const s = attack(b([['B', 0, 'c1'], ['light_bishop', 1, 'e3']]), 'c1', 'e3');
    expect(at(s, 'e3').hp).toBe(2);
    expect(at(s, 'c1').hp).toBe(2);
  });
});

describe('свойства', () => {
  it('аура Владыки пламени: +1 Атк соседним огненным', () => {
    const s = b([['fire_king', 0, 'b1'], ['fire_rook', 0, 'a1'], ['R', 0, 'c1']]);
    expect(effectiveAtk(s, at(s, 'a1'))).toBe(4);
    expect(effectiveAtk(s, at(s, 'c1'))).toBe(2);
  });

  it('аура прилива: соседи тоже лечатся', () => {
    expect(at(b([['water_king', 0, 'b1'], ['R', 0, 'a1', 3]]), 'a1').hp).toBe(4);
  });

  it('аура Горного короля: соседям +1 броня', () => {
    const s = attack(b([['earth_king', 0, 'b1'], ['R', 0, 'a1'], ['Q', 1, 'a4']], { ...deathNodes, current: 1 }), 'a4', 'a1');
    expect(at(s, 'a1').hp).toBe(4);
  });

  it('Феникс возрождается на свободном огненном узле за 4🔥', () => {
    const nodes = uniformNodes('death');
    nodes[0][7] = 'fire';
    const s0 = b([['Q', 0, 'd2'], ['fire_queen', 1, 'd5', 1]], { nodes });
    s0.mana[1].fire = 4;
    const s = attack(s0, 'd2', 'd5');
    expect(at(s, 'h8').defId).toBe('fire_queen');
    expect(at(s, 'h8').hp).toBe(2);
    // 4🔥 потрачено; +1🔥 в начале хода красного — Феникс уже стоит на огненном узле.
    expect(s.mana[1].fire).toBe(1);
  });

  it('Скелет восстаёт один раз', () => {
    let s = attack(b([['Q', 0, 'd2'], ['death_skeleton', 1, 'd5']]), 'd2', 'd5');
    expect(at(s, 'd5').hp).toBe(1);
    s = attack(skip(s), 'd2', 'd5');
    expect(pieceAt(s, sq('d5'))).toBeUndefined();
  });

  it('Паладин: соседние враги могут атаковать только его', () => {
    const s = b([['R', 0, 'a1'], ['light_rook', 1, 'b2'], ['P', 1, 'a3']]);
    expect(attackTargets(s, at(s, 'a1'))).toEqual([]);
    const s2 = b([['R', 0, 'a1'], ['light_rook', 1, 'b1'], ['P', 1, 'a3']]);
    expect(names(attackTargets(s2, at(s2, 'a1')))).toEqual(['b1']);
  });

  it('Зеркальный страж отражает 1 урон любому атакующему', () => {
    const s0 = b([['R', 0, 'a1'], ['illusion_rook', 1, 'a4']]);
    at(s0, 'a4').mirage = 0;
    expect(at(attack(s0, 'a1', 'a4'), 'a1').hp).toBe(5);
  });

  it('Медуза жалит только вплотную', () => {
    expect(at(attack(b([['R', 0, 'a1'], ['water_jelly', 1, 'a2']]), 'a1', 'a2'), 'a1').hp).toBe(5);
    expect(at(attack(b([['R', 0, 'a1'], ['water_jelly', 1, 'a4']]), 'a1', 'a4'), 'a1').hp).toBe(6);
  });

  it('Искра при гибели бьёт соседних врагов', () => {
    const s = attack(b([['Q', 0, 'd2'], ['P', 0, 'e4'], ['fire_spark', 1, 'd5']]), 'd2', 'd5');
    expect(at(s, 'e4').hp).toBe(1);
  });

  it('Капля при гибели лечит своих соседей', () => {
    const s = attack(b([['Q', 0, 'd2'], ['water_drop', 1, 'd5'], ['P', 1, 'e6', 1]]), 'd2', 'd5');
    expect(at(s, 'e6').hp).toBe(2);
  });

  it('Чумная крыса бьёт всех соседей; без урона по своим — только врагов', () => {
    const specs: Spec[] = [['Q', 0, 'd2'], ['P', 0, 'e4'], ['death_rat', 1, 'd5'], ['P', 1, 'e6']];
    const s = attack(b(specs), 'd2', 'd5');
    expect(at(s, 'e4').hp).toBe(1);
    expect(at(s, 'e6').hp).toBe(1);
    const s2 = attack(b(specs, { ...deathNodes, settings: { friendlyFire: false } }), 'd2', 'd5');
    expect(at(s2, 'e6').hp).toBe(2);
  });

  it('Глиняный солдат оставляет камень', () => {
    const s = attack(b([['Q', 0, 'd2'], ['earth_clay', 1, 'd5', 1]]), 'd2', 'd5');
    expect(at(s, 'd5').type).toBe('S');
    expect(at(s, 'd5').owner).toBe(1);
  });

  it('Факельщик поджигает: ещё 1 урон в начале хода хозяина цели', () => {
    const s = attack(b([['fire_torch', 0, 'e4'], ['R', 1, 'e5']]), 'e4', 'e5');
    expect(at(s, 'e5').hp).toBe(6 - 2 - 1);
  });

  it('Эхо: ещё 1 урон в начале следующего хода атакующего', () => {
    let s = attack(b([['time_echo', 0, 'e4'], ['R', 1, 'e5']]), 'e4', 'e5');
    expect(at(s, 'e5').hp).toBe(5);
    s = skip(s);
    expect(at(s, 'e5').hp).toBe(4);
  });

  it('Сквозняк отталкивает цель', () => {
    const s = attack(b([['air_draft', 0, 'e4'], ['P', 1, 'e5']]), 'e4', 'e5');
    expect(at(s, 'e6').hp).toBe(1);
  });

  it('Шут сдвигает цель вбок', () => {
    const s = attack(b([['illusion_jester', 0, 'e4'], ['R', 1, 'e5']]), 'e4', 'e5');
    expect(at(s, 'd5').type).toBe('R');
  });

  it('Кошмар сжигает ману стихии цели', () => {
    const s0 = b([['death_knight', 0, 'b1'], ['fire_rook', 1, 'c3']]);
    s0.mana[1].fire = 2;
    expect(attack(s0, 'b1', 'c3').mana[1].fire).toBe(1);
  });

  it('Страж часов копит атаку, пока стоит без дела', () => {
    const s = skip(skip(b([['time_rook', 0, 'a1']])));
    expect(effectiveAtk(s, at(s, 'a1'))).toBe(3);
  });

  it('Часовой: +1 Атк, если в прошлый ход не двигался', () => {
    let s = b([['time_sentinel', 0, 'e2']]);
    expect(effectiveAtk(s, at(s, 'e2'))).toBe(2);
    s = skip(move(s, 'e2', 'e3'));
    expect(effectiveAtk(s, at(s, 'e3'))).toBe(1);
  });

  it('Послушник рядом с королём: +1 Атк', () => {
    const s = b([['light_novice', 0, 'e2'], ['K', 0, 'e1']]);
    expect(effectiveAtk(s, at(s, 'e2'))).toBe(2);
  });

  it('Огненный бес бьёт на 2 клетки вперёд', () => {
    const s = b([['fire_imp', 0, 'e2'], ['P', 1, 'g4'], ['P', 1, 'e5']]);
    expect(names(attackTargets(s, at(s, 'e2')))).toEqual(['g4']);
  });

  it('варианты пешек: Пёрышко, Стриж, Песчинка, Зомби', () => {
    const s = b([
      ['air_feather', 0, 'b3'], ['air_swift', 0, 'd3'], ['time_sand', 0, 'f2'], ['death_zombie', 0, 'h2'],
    ]);
    expect(names(legalMoves(s, at(s, 'b3')))).toEqual(['a4', 'b4', 'b5', 'c4']);
    expect(names(legalMoves(s, at(s, 'd3')))).toEqual(['d4', 'd5']);
    expect(names(legalMoves(s, at(s, 'f2')))).toEqual(['f3', 'f4', 'f5']);
    expect(names(legalMoves(s, at(s, 'h2')))).toEqual(['h3']);
  });
});
