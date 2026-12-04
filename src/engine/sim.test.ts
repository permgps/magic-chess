/**
 * Симуляция партий «компьютер против компьютера» для проверки баланса.
 * Обычный прогон тестов её пропускает. Запуск:
 *   SIM=1 SIM_LAYOUT=center SIM_DECK=3 SIM_KCAP=2 SIM_GAMES=10 SIM_SEED=1 SIM_DEPTH=3 npx vitest run src/engine/sim.test.ts
 * Каждая партия дописывается строкой JSON в файл SIM_OUT (по умолчанию sim-results.jsonl).
 */
// @ts-ignore — типы Node в проекте не подключены; симуляция запускается только под vitest
import { appendFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import { ABILITIES } from './abilities';
import { chooseAction } from './ai';
import { applyAction, arrangeOnNodes, createGame, incomePreview, standardArmyActions } from './game';
import { PIECE_DEFS } from './pieces';
import { makeRng } from './rng';
import { SPELLS, suggestSpells } from './spells';
import type { GameState, NodeLayout } from './types';

declare const process: { env: Record<string, string | undefined> };
const env = process.env;

interface GameStats {
  seed: number;
  winner: number | null;
  plies: number;
  income: number; // средний доход маны за ход одного игрока
  spells: number; // заклинаний за партию
  spellCost: number; // потрачено маны на заклинания
  attacks: number;
  advance: number; // среднее продвижение фигур от своего заднего ряда (в рядах)
  deaths: number;
  kingMagicDmg: number;
  charms: number; // чар мага за партию
  charmCost: number;
  charmIds: string[];
  decks: string[][];
  starter: number; // кто ходит первым
  kingHp: number[]; // HP королей в конце
  material: number[]; // сумма HP фигур (без королей и камней) в конце
  pieces: number[]; // число фигур (без камней) в конце
  snap: Record<number, { material: number[]; kingHp: number[] }>; // срезы по полуходам
  firstDeath: number; // полуход первой гибели
}

function playGame(seed: number, layout: NodeLayout, depth: number, maxPlies: number, deck: number, kingMagicCap: number): GameStats {
  const rng = makeRng(seed * 7919);
  let s: GameState = createGame({ seed, settings: { nodeLayout: layout, spellDeck: deck, kingMagicCap } });
  for (const owner of [0, 1] as const) {
    const army = standardArmyActions(owner, (type) => {
      const options = PIECE_DEFS.filter((d) => d.type === type);
      return options[Math.floor(rng() * options.length)].id;
    });
    for (const a of arrangeOnNodes(s, owner, army)) s = applyAction(s, a);
    s = applyAction(s, { type: 'setSpells', spells: suggestSpells(s, owner, rng) });
    s = applyAction(s, { type: 'finishSetup' });
  }
  const st: GameStats = {
    seed, winner: null, plies: 0, income: 0, spells: 0, spellCost: 0, attacks: 0, advance: 0, deaths: 0, kingMagicDmg: 0,
    charms: 0, charmCost: 0, charmIds: [], decks: [],
    starter: s.current, kingHp: [], material: [], pieces: [], snap: {}, firstDeath: -1,
  };
  const side = (st0: GameState) => ({
    material: [0, 1].map((o) => st0.pieces.filter((p) => p.owner === o && p.type !== 'K' && p.type !== 'S').reduce((a, p) => a + p.hp, 0)),
    kingHp: [0, 1].map((o) => st0.pieces.find((p) => p.owner === o && p.type === 'K')?.hp ?? 0),
  });
  let incomeSamples = 0;
  let advSamples = 0;
  let lastTurn = -1;
  for (let ply = 0; ply < maxPlies && s.phase === 'battle'; ply++) {
    if (s.turn !== lastTurn) {
      lastTurn = s.turn;
      const inc = incomePreview(s, s.current);
      st.income += Object.values(inc).reduce((a, b) => a + b, 0);
      incomeSamples++;
    }
    for (const pc of s.pieces) {
      if (pc.type === 'K' || pc.type === 'S') continue;
      st.advance += pc.owner === 0 ? 7 - pc.y : pc.y;
      advSamples++;
    }
    const { action } = chooseAction(s, { depth, timeMs: 1500, random: rng });
    if (action.type === 'ability') {
      st.spells++;
      st.spellCost += ABILITIES[action.abilityId].cost;
    } else if (action.type === 'spell') {
      st.charms++;
      st.charmCost += SPELLS[action.spellId].cost;
      st.charmIds.push(action.spellId);
    } else if (action.type === 'attack') st.attacks++;
    const enemyKing = s.pieces.find((p) => p.type === 'K' && p.owner !== s.current);
    const kingHp = enemyKing?.hp ?? 0;
    s = applyAction(s, action);
    if ((action.type === 'ability' || action.type === 'spell') && enemyKing) {
      const after = s.pieces.find((p) => p.id === enemyKing.id)?.hp ?? 0;
      st.kingMagicDmg += Math.max(0, kingHp - after);
    }
    st.plies = ply + 1;
    if (st.firstDeath < 0 && s.deaths > 0) st.firstDeath = st.plies;
    if (st.plies % 50 === 0) st.snap[st.plies] = side(s);
  }
  const end = side(s);
  st.kingHp = end.kingHp;
  st.material = end.material;
  st.pieces = [0, 1].map((o) => s.pieces.filter((p) => p.owner === o && p.type !== 'S').length);
  st.winner = s.phase === 'over' ? s.winner : null;
  st.income /= Math.max(1, incomeSamples);
  st.advance /= Math.max(1, advSamples);
  st.deaths = s.deaths;
  st.decks = [s.spells[0], s.spells[1]];
  return st;
}

describe.skipIf(!env.SIM)('симуляция', () => {
  it('партии компьютер против компьютера', () => {
    const layout = (env.SIM_LAYOUT ?? 'all') as NodeLayout;
    const games = Number(env.SIM_GAMES ?? 4);
    const first = Number(env.SIM_SEED ?? 1);
    const depth = Number(env.SIM_DEPTH ?? 3);
    const maxPlies = Number(env.SIM_PLIES ?? 200);
    const deck = Number(env.SIM_DECK ?? 3);
    const kcap = Number(env.SIM_KCAP ?? 2);
    for (let i = 0; i < games; i++) {
      const r = playGame(first + i, layout, depth, maxPlies, deck, kcap);
      appendFileSync(env.SIM_OUT ?? 'sim-results.jsonl', JSON.stringify({ layout, depth, deck, kcap, ...r }) + '\n');
    }
  }, 3_600_000);
});
