import { describe, expect, it } from 'vitest';
import { createGame, generateNodes } from '../engine';
import { parseSave, serializeState } from './storage';

/** Сохранение v0.8: раскладка «все клетки», версии правил ещё нет. */
function oldSave(phase: 'setup' | 'battle'): string {
  const s = createGame({ seed: 7, settings: { nodeLayout: 'all' } });
  s.phase = phase;
  const settings: Record<string, unknown> = { ...s.settings };
  delete settings.rulesVersion;
  return serializeState({ ...s, settings } as unknown as typeof s);
}

describe('перевод старых сохранений', () => {
  it('расстановка: включается раскладка «центр» и поле перегенерируется', () => {
    const s = parseSave(oldSave('setup'));
    expect(s.settings.nodeLayout).toBe('center');
    expect(s.nodes).toEqual(generateNodes(7, true, 'center'));
  });

  it('начатый бой доигрывается на старом поле, следующая партия — по новым правилам', () => {
    const s = parseSave(oldSave('battle'));
    expect(s.settings.nodeLayout).toBe('center');
    expect(s.nodes).toEqual(generateNodes(7, true, 'all'));
  });

  it('новые сохранения не трогаются', () => {
    const s = createGame({ seed: 7, settings: { nodeLayout: 'tiered' } });
    expect(parseSave(serializeState(s)).settings.nodeLayout).toBe('tiered');
  });
});
