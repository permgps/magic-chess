import { describe, expect, it } from 'vitest';
import { abilityError, abilityTargets, ABILITIES } from './abilities';
import { inBounds } from './board';
import { applyAction, createGame, RuleError, standardArmyActions } from './game';
import { attackTargets, legalMoves } from './movement';
import { getDef, PIECE_DEFS } from './pieces';
import { makeRng } from './rng';
import { SPELLS, spellError, spellTargets, suggestSpells } from './spells';
import type { Action, GameState, Pos } from './types';

/** Все допустимые действия текущего игрока (для способностей — со случайными целями). */
function randomAction(s: GameState, rng: () => number): Action {
  const pick = <T>(xs: T[]) => xs[Math.floor(rng() * xs.length)];
  const own = s.pieces.filter((p) => p.owner === s.current && p.type !== 'S' && (!s.bonus || s.bonus.pieceId === p.id));
  const options: Action[] = [];
  for (const pc of own) {
    if (!s.bonus || s.bonus.allow !== 'attack') {
      for (const m of legalMoves(s, pc)) options.push({ type: 'move', pieceId: pc.id, ...m });
    }
    if (!s.bonus || s.bonus.allow !== 'move') {
      for (const t of attackTargets(s, pc)) options.push({ type: 'attack', pieceId: pc.id, targetId: t.id });
    }
    if (s.bonus) continue;
    for (const id of getDef(pc.defId).abilities) {
      if (abilityError(s, pc, id)) continue;
      const targets = [];
      let ok = true;
      for (let i = 0; i < ABILITIES[id].steps.length; i++) {
        const valid = abilityTargets(s, pc, id, targets);
        if (valid.length === 0) {
          ok = false;
          break;
        }
        targets.push(pick(valid));
      }
      // Способности чаще, чтобы проверить их все.
      if (ok) for (let k = 0; k < 6; k++) options.push({ type: 'ability', pieceId: pc.id, abilityId: id, targets });
    }
  }
  if (!s.bonus) {
    for (const id of s.spells[s.current]) {
      if (spellError(s, s.current, id)) continue;
      const targets: Pos[] = [];
      for (let i = 0; i < SPELLS[id].steps.length; i++) targets.push(pick(spellTargets(s, s.current, id, targets)));
      for (let k = 0; k < 6; k++) options.push({ type: 'spell', spellId: id, targets });
    }
  }
  options.push({ type: 'skip' });
  return pick(options);
}

function checkInvariants(s: GameState): void {
  const seen = new Set<string>();
  for (const pc of s.pieces) {
    expect(inBounds(pc)).toBe(true);
    const key = `${pc.x},${pc.y}`;
    expect(seen.has(key)).toBe(false);
    seen.add(key);
    expect(pc.hp).toBeLessThanOrEqual(pc.maxHp);
    if (s.phase !== 'over') expect(pc.hp).toBeGreaterThan(0);
  }
  for (const m of s.mana) for (const v of Object.values(m)) expect(v).toBeGreaterThanOrEqual(0);
  if (s.phase === 'battle') {
    expect(s.pieces.some((p) => p.owner === 0 && p.type === 'K') || s.limbo.length > 0).toBe(true);
    expect(s.pieces.some((p) => p.owner === 1 && p.type === 'K') || s.limbo.length > 0).toBe(true);
  }
}

describe('случайные партии', () => {
  it('30 партий со случайными армиями и действиями проходят без ошибок движка', () => {
    let finished = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const rng = makeRng(seed);
      let s = createGame({ seed, settings: { startMana: seed % 3 === 0 ? 16 : 4, friendlyFire: seed % 2 === 0 } });
      for (const owner of [0, 1] as const) {
        const army = standardArmyActions(owner, (type) => {
          const options = PIECE_DEFS.filter((d) => d.type === type);
          return options[Math.floor(rng() * options.length)].id;
        });
        for (const a of army) s = applyAction(s, a);
        s = applyAction(s, { type: 'setSpells', spells: suggestSpells(s, owner, rng) });
        s = applyAction(s, { type: 'finishSetup' });
      }
      for (let ply = 0; ply < 300 && s.phase === 'battle'; ply++) {
        const action = randomAction(s, rng);
        try {
          s = applyAction(s, action);
        } catch (e) {
          if (!(e instanceof RuleError)) throw e;
          throw new Error(`seed ${seed}, ход ${s.turn}: допустимое действие отклонено: ${e.message} ${JSON.stringify(action)}`);
        }
        checkInvariants(s);
      }
      if (s.phase === 'over') finished++;
    }
    expect(finished).toBeGreaterThan(0);
  }, 120_000);
});
