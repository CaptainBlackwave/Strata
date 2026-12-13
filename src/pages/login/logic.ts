/**
 * Rules for the /login page (ADR-0002 §3), where Pulse sends the browser back after Google sign-in.
 * Pure: `main.ts` does the DOM and the network.
 */

/** Pulse's fixed `oauth_error` codes (OAuthController). Anything else reads as `failed`. */
export const ERRORS = ['account_exists', 'email_unverified', 'registration_closed', 'refused', 'failed'] as const;
export type ReturnError = (typeof ERRORS)[number];

/** What the page was opened for. */
export type ReturnStep = { kind: 'success' } | { kind: 'exchange'; code: string } | { kind: 'error'; reason: ReturnError } | { kind: 'none' };

/** Pulse's hand-off code: 64 hex characters, in the #fragment so it stays out of logs. */
const HANDOFF = /^#([0-9a-f]{64})$/;

/** Reads Pulse's return address: `?oauth_success=1`, `?oauth_return=1#<code>` or `?oauth_error=<code>`. */
export function returnStep(search: string, hash: string): ReturnStep {
  const q = new URLSearchParams(search);
  if (q.get('oauth_success') === '1') return { kind: 'success' };
  if (q.get('oauth_return') === '1') {
    const m = HANDOFF.exec(hash);
    return m ? { kind: 'exchange', code: m[1] } : { kind: 'error', reason: 'failed' };
  }
  const error = q.get('oauth_error');
  if (error !== null) return { kind: 'error', reason: (ERRORS as readonly string[]).includes(error) ? (error as ReturnError) : 'failed' };
  return { kind: 'none' };
}

/** The game: the site root of the page's own origin. */
export function gameUrl(pageUrl: string): string {
  return new URL('/', pageUrl).href;
}
