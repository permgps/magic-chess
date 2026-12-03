import { describe, expect, it } from 'vitest';
import { BOARD_SIZE } from './index';

describe('engine', () => {
  it('uses an 8×8 board', () => {
    expect(BOARD_SIZE).toBe(8);
  });
});
