import { describe, expect, it } from 'vitest';
import { chooseAction, legalActions } from './ai';
import { applyAction, arrangeOnNodes, createGame, standardArmyActions } from './game';
import { PIECE_DEFS } from './pieces';
import { makeRng } from './rng';
import { at, battle } from './testUtils';
import type { GameState } from './types';

function startGame(seed: number): GameState {
  const rng = makeRng(seed);
  let s = createGame({ seed });
  for (const owner of [0, 1] as const) {
    const army = standardArmyActions(owner, (t) => {
      const o = PIECE_DEFS.filter((d) => d.type === t);
      return o[Math.floor(rng() * o.length)].id;
    });
    for (const a of arrangeOnNodes(s, owner, army)) s = applyAction(s, a);
    s = applyAction(s, { type: 'finishSetup' });
  }
  return s;
}

describe('компьютер', () => {
  it('все перечисленные действия допустимы', () => {
    const s = startGame(7);
    for (const a of legalActions(s)) expect(() => applyAction(s, a)).not.toThrow();
  });

  it('добивает короля, если может', () => {
    const s = battle([['R', 0, 'a1'], ['K', 1, 'a5', 1], ['K', 0, 'h1'], ['P', 1, 'h7']]);
    const r = chooseAction(s, { depth: 2 });
    expect(r.action).toEqual({ type: 'attack', pieceId: at(s, 'a1').id, targetId: at(s, 'a5').id });
  });

  it('уводит короля из-под смертельного удара', () => {
    // Красная ладья добьёт синего короля с 1 HP, если он останется на линии.
    const s = battle([['K', 0, 'e1', 1], ['R', 1, 'e4'], ['K', 1, 'h8'], ['P', 0, 'a2']]);
    const r = chooseAction(s, { depth: 2 });
    const after = applyAction(s, r.action);
    const reply = chooseAction(after, { depth: 1 });
    expect(applyAction(after, reply.action).phase).toBe('battle');
  });

  it('из равных лучших действий выбирает случайно', () => {
    const s = startGame(3);
    const picks = new Set<string>();
    for (let i = 0; i < 12; i++) picks.add(JSON.stringify(chooseAction(s, { depth: 1 }).action));
    const r = chooseAction(s, { depth: 1 });
    if (r.ties > 1) expect(picks.size).toBeGreaterThan(1);
  });

  it('глубина 1 обыгрывает случайные ходы', () => {
    let wins = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const rng = makeRng(seed * 31);
      let s = startGame(seed);
      for (let ply = 0; ply < 300 && s.phase === 'battle'; ply++) {
        if (s.current === 0) {
          s = applyAction(s, chooseAction(s, { depth: 1, random: rng }).action);
        } else {
          const acts = legalActions(s);
          s = applyAction(s, acts[Math.floor(rng() * acts.length)]);
        }
      }
      if (s.phase === 'over' && s.winner === 0) wins++;
    }
    expect(wins).toBeGreaterThanOrEqual(3);
  }, 60_000);
});

describe('компьютер в эндшпиле', () => {
  const dist = (s: GameState) => {
    const [a, b] = [0, 1].map((o) => s.pieces.find((p) => p.type === 'K' && p.owner === o)!);
    return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  };
  it('с перевесом ведёт своего короля к вражескому', () => {
    let s = battle([['K', 0, 'a1'], ['K', 1, 'h8', 1]]);
    const d0 = dist(s);
    s = applyAction(s, chooseAction(s, { depth: 3, timeMs: 2000, random: makeRng(1) }).action);
    expect(dist(s)).toBeLessThan(d0);
  });
});
