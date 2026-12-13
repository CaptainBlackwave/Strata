// The /delete-account/ page (Google Play account deletion; Strata ADR-0002 §3).
import { describe, expect, it } from 'vitest';
import { afterConfirm, afterRequest, apiBase, initialView, looksLikeEmail, tokenFromHash } from '../../../src/pages/delete-account/logic';

const TOKEN = 'aB3'.repeat(21) + 'z'; // 64 letters and digits, the shape the server sends

describe('tokenFromHash', () => {
  it('reads the token from #token=…', () => {
    expect(tokenFromHash(`#token=${TOKEN}`)).toBe(TOKEN);
  });
  it('ignores a missing, short, long or odd token', () => {
    expect(tokenFromHash('')).toBeNull();
    expect(tokenFromHash('#')).toBeNull();
    expect(tokenFromHash('#token=abc')).toBeNull();
    expect(tokenFromHash(`#token=${TOKEN}x`)).toBeNull();
    expect(tokenFromHash(`#token=${TOKEN.slice(1)}!`)).toBeNull();
  });
});

describe('initialView', () => {
  it('opens on the confirmation when the link carries a token, and on the email form otherwise', () => {
    expect(initialView(`#token=${TOKEN}`)).toBe('confirm');
    expect(initialView('')).toBe('request');
    expect(initialView('#token=nope')).toBe('request');
  });
});

describe('apiBase', () => {
  it('points beside the game, on the same site', () => {
    expect(apiBase('https://strata.pbbgvault.com/delete-account/')).toBe('https://strata.pbbgvault.com/api/plugins/strata-account/');
    expect(apiBase('https://strata.pbbgvault.com/delete-account/#token=x')).toBe('https://strata.pbbgvault.com/api/plugins/strata-account/');
  });
  it('follows the site into a sub-folder', () => {
    expect(apiBase('https://x.test/game/delete-account/')).toBe('https://x.test/game/api/plugins/strata-account/');
  });
});

describe('answers from the server', () => {
  it('a link request always answers 202; anything else is an error', () => {
    expect(afterRequest(202)).toBe('sent');
    expect(afterRequest(429)).toBe('error');
    expect(afterRequest(500)).toBe('error');
  });
  it('a confirmation is deleted, expired or an error', () => {
    expect(afterConfirm(200)).toBe('deleted');
    expect(afterConfirm(410)).toBe('expired');
    expect(afterConfirm(422)).toBe('expired');
    expect(afterConfirm(429)).toBe('error');
    expect(afterConfirm(503)).toBe('error');
  });
});

describe('looksLikeEmail', () => {
  it('accepts an address and trims spaces', () => {
    expect(looksLikeEmail(' sandy@example.test ')).toBe(true);
  });
  it('refuses what is plainly not one', () => {
    for (const v of ['', 'sandy', 'sandy@', '@example.test', 'sandy@example', 'a b@example.test']) expect(looksLikeEmail(v), v).toBe(false);
  });
});
