// Story: strata-o3f. The old address (captainblackwave.github.io/Strata/) sends players here with their
// save in the address fragment (#carry=<save code>). The decision is DOM-free and tested here.
import { describe, expect, it } from 'vitest';
import { carryId, decideCarry, parseCarry, withoutCarry } from '../../../../src/ui/logic/carry';

const CODE = 'STRATA1:eyJsZXZlbCI6MTJ9';

describe('parseCarry (strata-o3f)', () => {
  it('reads the save code from #carry=, decoded', () => {
    expect(parseCarry('#carry=' + encodeURIComponent(CODE))).toBe(CODE);
    expect(parseCarry('#x=1&carry=' + encodeURIComponent(CODE))).toBe(CODE);
  });
  it('is null without a carry, with an empty one or with a broken escape', () => {
    expect(parseCarry('')).toBeNull();
    expect(parseCarry('#')).toBeNull();
    expect(parseCarry('#carry=')).toBeNull();
    expect(parseCarry('#win')).toBeNull();
    expect(parseCarry('#carry=%E0%A4%A')).toBeNull();
  });
});

describe('withoutCarry (strata-o3f)', () => {
  it('drops the carry from the fragment and keeps anything else', () => {
    expect(withoutCarry('#carry=abc')).toBe('');
    expect(withoutCarry('#x=1&carry=abc')).toBe('#x=1');
    expect(withoutCarry('#win')).toBe('#win');
    expect(withoutCarry('')).toBe('');
  });
});

describe('carryId (strata-o3f)', () => {
  it('is the same for the same code, spaces ignored, and differs for another code', () => {
    expect(carryId(CODE)).toBe(carryId(` ${CODE.slice(0, 10)}\n${CODE.slice(10)} `));
    expect(carryId(CODE)).not.toBe(carryId(CODE + 'A'));
    expect(carryId(CODE)).toMatch(/^[0-9a-f]{8}$/);
  });
});

describe('decideCarry (strata-o3f)', () => {
  const fresh = { level: 1, best: {}, tutorialDone: false };
  const played = { level: 7, best: { '1': 5 }, tutorialDone: true };
  const carried = { level: 12 };

  it('ignores a code that is not a save, and one this device already took or was offered', () => {
    expect(decideCarry({ id: 'a', imported: null, stored: false, local: fresh, last: null })).toBe('ignore');
    expect(decideCarry({ id: 'a', imported: carried, stored: true, local: played, last: 'a' })).toBe('ignore');
  });
  it('applies it at once on a device with no progress of its own', () => {
    expect(decideCarry({ id: 'a', imported: carried, stored: false, local: fresh, last: null })).toBe('apply');
    expect(decideCarry({ id: 'a', imported: carried, stored: true, local: fresh, last: 'b' })).toBe('apply');
  });
  it('asks first when this device has progress, so nothing is replaced without a tap', () => {
    expect(decideCarry({ id: 'a', imported: carried, stored: true, local: played, last: null })).toBe('ask');
    expect(decideCarry({ id: 'a', imported: carried, stored: true, local: { ...fresh, tutorialDone: true }, last: null })).toBe('ask');
    expect(decideCarry({ id: 'a', imported: carried, stored: true, local: { ...fresh, best: { '1': 4 } }, last: null })).toBe('ask');
  });
});

describe('the carry mark (strata-o3f)', () => {
  it('is kept apart from the save and read back, and blocked storage is harmless', async () => {
    const { readCarryMark, writeCarryMark, SAVE_KEY } = await import('../../../../src/ui/storage');
    const data = new Map<string, string>();
    const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
    expect(readCarryMark(store)).toBeNull();
    writeCarryMark('0a1b2c3d', store);
    expect(readCarryMark(store)).toBe('0a1b2c3d');
    expect(data.has(SAVE_KEY)).toBe(false);
    const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
    expect(() => writeCarryMark('x', blocked)).not.toThrow();
    expect(readCarryMark(blocked)).toBeNull();
  });
});
