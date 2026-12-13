// Issue: strata-f4a (email accounts can reset a forgotten password), ADR-0002 §3.
import { describe, expect, it } from 'vitest';
import html from '../../../reset-password/index.html?raw';
import { resetParams } from '../../../src/pages/reset-password/logic';

describe('resetParams', () => {
  it('reads the token and email Pulse puts in its link', () => {
    expect(resetParams('?token=abc123&email=sandy%40example.com')).toEqual({ token: 'abc123', email: 'sandy@example.com' });
  });

  it('is null when either is missing or empty', () => {
    expect(resetParams('?token=abc123')).toBeNull();
    expect(resetParams('?email=a%40b.c')).toBeNull();
    expect(resetParams('?token=&email=a%40b.c')).toBeNull();
    expect(resetParams('')).toBeNull();
  });

  it('refuses an overlong token rather than sending it on', () => {
    expect(resetParams(`?token=${'a'.repeat(300)}&email=a%40b.c`)).toBeNull();
  });
});

describe('reset-password/index.html', () => {
  it('is not indexed, sends no referrer, and offers the password manager a new password', () => {
    expect(html).toContain('<meta name="robots" content="noindex" />');
    expect(html).toContain('<meta name="referrer" content="no-referrer" />');
    expect(html).toMatch(/<input id="password" name="password" type="password" autocomplete="new-password"/);
  });
});
