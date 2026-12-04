import {
  DEFAULT_SETTINGS,
  ELEMENT_INFO,
  generateNodes,
  getDef,
  hasDef,
  PLAYER_NAME,
  RULES_VERSION,
  SPELLS,
  squareName,
  type GameState,
} from '../engine';

const AUTOSAVE_KEY = 'magic-chess-autosave';
const FORMAT = 'magic-chess';
const VERSION = 1;

export function serializeState(state: GameState): string {
  return JSON.stringify({ format: FORMAT, version: VERSION, savedAt: new Date().toISOString(), state }, null, 1);
}

/** Разобрать сохранение. Бросает Error с понятным сообщением, если файл не подходит. */
export function parseSave(text: string): GameState {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Файл не похож на сохранение: это не JSON');
  }
  const d = data as { format?: string; version?: number; state?: GameState };
  if (d.format !== FORMAT || !d.state) throw new Error('Это не сохранение «Магических шахмат»');
  if (d.version !== VERSION) throw new Error(`Сохранение другой версии (${d.version}), загрузить нельзя`);
  const s = d.state;
  if (!Array.isArray(s.pieces) || !Array.isArray(s.nodes) || !s.mana || !s.settings) {
    throw new Error('Сохранение повреждено');
  }
  // Сохранения до v0.4 (без kingIncome) — переводим на новые правила маны.
  const old = s.settings && !('kingIncome' in s.settings);
  // Сохранения до v0.9: узлы были на всех клетках, чар не было — переводим на новые правила.
  const oldRules = (s.settings.rulesVersion ?? 0) < RULES_VERSION;
  s.settings = { ...DEFAULT_SETTINGS, ...s.settings };
  if (old) s.settings.startMana = DEFAULT_SETTINGS.startMana;
  if (oldRules) {
    s.settings.rulesVersion = RULES_VERSION;
    s.settings.nodeLayout = DEFAULT_SETTINGS.nodeLayout;
    s.settings.spellDeck = DEFAULT_SETTINGS.spellDeck;
    // Во время расстановки поле можно сменить сразу; начатый бой доигрывается на старом поле.
    if (s.phase === 'setup') s.nodes = generateNodes(s.seed, s.settings.mirrorNodes, s.settings.nodeLayout);
  }
  // Сохранения до v0.9: чар мага не было.
  if (!Array.isArray(s.spells)) s.spells = [[], []];
  if (s.skipTurnOf === undefined) s.skipTurnOf = null;
  for (const pc of s.pieces) if (!hasDef(pc.defId)) throw new Error(`Неизвестная фигура в сохранении: ${pc.defId}`);
  return s;
}

export function saveAutosave(state: GameState): void {
  try {
    localStorage.setItem(AUTOSAVE_KEY, serializeState(state));
  } catch {
    // Хранилище недоступно или переполнено — автосохранение не критично.
  }
}

export function loadAutosave(): GameState | null {
  try {
    const text = localStorage.getItem(AUTOSAVE_KEY);
    return text ? parseSave(text) : null;
  } catch {
    return null;
  }
}

export function downloadText(filename: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Текст партии для замечаний: настройки, армии, лог. */
export function logAsText(state: GameState): string {
  const lines: string[] = [];
  lines.push('Магические шахматы — лог партии');
  lines.push(`Seed поля: ${state.seed}; фаза: ${state.phase}; ход: ${state.turn}`);
  const st = state.settings;
  lines.push(
    `Настройки: урон по своим ${st.friendlyFire ? 'вкл' : 'выкл'}, зеркальные узлы ${st.mirrorNodes ? 'вкл' : 'выкл'}, ` +
      `стартовая мана ${st.startMana}, мана от короля ${st.kingIncome ? 'вкл' : 'выкл'}, первым ходит ${PLAYER_NAME[st.firstPlayer].toLowerCase()}`,
  );
  lines.push('');
  lines.push('Узлы (ряд 8 сверху):');
  state.nodes.forEach((row, y) => lines.push(`${8 - y}: ${row.map((e) => (e ? ELEMENT_INFO[e].name.slice(0, 3) : '---')).join(' ')}`));
  lines.push('');
  for (const p of [0, 1] as const) {
    const deck = state.spells[p].map((id) => SPELLS[id].name).join(', ') || 'нет';
    lines.push(`Чары мага (${PLAYER_NAME[p].toLowerCase()}): ${deck}`);
  }
  lines.push('');
  lines.push('Фигуры сейчас:');
  for (const pc of state.pieces) {
    lines.push(`  ${PLAYER_NAME[pc.owner]}: ${getDef(pc.defId).name} ${squareName(pc)} — HP ${pc.hp}/${pc.maxHp}`);
  }
  lines.push('');
  lines.push('Лог:');
  for (const e of state.log) lines.push(`${e.turn > 0 ? `[${e.turn}] ` : ''}${e.text}`);
  return lines.join('\n');
}
