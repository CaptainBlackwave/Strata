import { describe, expect, it } from 'vitest';
import { type SaveProgress, chooseSave } from '../../../src/core/cloud-save';

/** A save's progress, with the fields `chooseSave` compares. */
function progress(level: number, perfect = 0, shells = 0, pours = 0): SaveProgress {
  return {
    level,
    perfect: Array.from({ length: perfect }, (_, i) => i + 1),
    shells: Array.from({ length: shells }, (_, i) => `shell-${i}`),
    stats: { pours },
  };
}

describe('chooseSave (ADR-0002 §4)', () => {
  it('picks the save on the higher level', () => {
    expect(chooseSave(progress(12), progress(9))).toBe('local');
    expect(chooseSave(progress(9), progress(12))).toBe('cloud');
  });

  it('a higher level wins even when the other save has more of everything else', () => {
    expect(chooseSave(progress(10, 0, 0, 0), progress(9, 8, 20, 5000))).toBe('local');
  });

  it('on the same level, more Perfect clears wins', () => {
    expect(chooseSave(progress(10, 3, 0, 0), progress(10, 2, 9, 900))).toBe('local');
    expect(chooseSave(progress(10, 2), progress(10, 3))).toBe('cloud');
  });

  it('then more shells', () => {
    expect(chooseSave(progress(10, 2, 5, 0), progress(10, 2, 4, 900))).toBe('local');
    expect(chooseSave(progress(10, 2, 4), progress(10, 2, 5))).toBe('cloud');
  });

  it('then more lifetime pours', () => {
    expect(chooseSave(progress(10, 2, 4, 301), progress(10, 2, 4, 300))).toBe('local');
    expect(chooseSave(progress(10, 2, 4, 300), progress(10, 2, 4, 301))).toBe('cloud');
  });

  it('asks the player when neither save is ahead on any of them', () => {
    expect(chooseSave(progress(10, 2, 4, 300), progress(10, 2, 4, 300))).toBe('ask');
  });

  it('counts each Perfect level and each shell once', () => {
    const local: SaveProgress = { level: 5, perfect: [1, 1, 2], shells: ['a', 'a'], stats: { pours: 0 } };
    expect(chooseSave(local, progress(5, 2, 1))).toBe('ask');
  });

  it('a fresh device with no progress never beats a cloud save with some', () => {
    expect(chooseSave(progress(1), progress(1, 0, 0, 12))).toBe('cloud');
  });
});
