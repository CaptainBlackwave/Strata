// Issue: strata-f4a (Google sign-in returns to /login), ADR-0002 §3.
import { describe, expect, it } from 'vitest';
import html from '../../../login/index.html?raw';
import { gameUrl, returnStep } from '../../../src/pages/login/logic';

const CODE = 'ab12'.repeat(16);

describe('returnStep', () => {
  it('a finished Google sign-in', () => {
    expect(returnStep('?oauth_success=1', '')).toEqual({ kind: 'success' });
  });

  it('a hand-off code to trade (new player, or a two-step account)', () => {
    expect(returnStep('?oauth_return=1', `#${CODE}`)).toEqual({ kind: 'exchange', code: CODE });
  });

  it('a hand-off without a well-formed code is an error, not a request', () => {
    expect(returnStep('?oauth_return=1', '#nope')).toEqual({ kind: 'error', reason: 'failed' });
    expect(returnStep('?oauth_return=1', '')).toEqual({ kind: 'error', reason: 'failed' });
  });

  it('known error codes are kept; anything else is a plain failure, so a link cannot pick the words', () => {
    for (const reason of ['account_exists', 'email_unverified', 'registration_closed', 'refused', 'failed'] as const) {
      expect(returnStep(`?oauth_error=${reason}`, '')).toEqual({ kind: 'error', reason });
    }
    expect(returnStep('?oauth_error=<b>hi</b>', '')).toEqual({ kind: 'error', reason: 'failed' });
  });

  it('opened on its own, it has nothing to do', () => {
    expect(returnStep('', '')).toEqual({ kind: 'none' });
  });
});

describe('gameUrl', () => {
  it('is the game at the site root', () => {
    expect(gameUrl('https://strata.pbbgvault.com/login?oauth_success=1')).toBe('https://strata.pbbgvault.com/');
  });
});

describe('login/index.html', () => {
  it('is not indexed and sends no referrer', () => {
    expect(html).toContain('<meta name="robots" content="noindex" />');
    expect(html).toContain('<meta name="referrer" content="no-referrer" />');
  });
});
