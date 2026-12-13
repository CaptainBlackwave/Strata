/**
 * The delete-account page's rules, kept free of the DOM so they run under Vitest
 * (Strata ADR-0002 §3; strata-backend's strata-account plugin). The page itself is `main.ts`.
 */

/** What the page shows. */
export type View = 'request' | 'sent' | 'confirm' | 'deleted' | 'expired' | 'error';

/** A link's token: exactly 64 letters and digits (strata-account's `Str::random(64)`). */
const TOKEN = /^[A-Za-z0-9]{64}$/;

/**
 * The token from the address's fragment (`#token=…`), or null. The token sits in the fragment so it
 * never reaches a server log; anything that is not a well-formed token is ignored.
 * Example: `tokenFromHash('#token=' + 'a'.repeat(64))` gives the 64 a's.
 */
export function tokenFromHash(hash: string): string | null {
  const value = new URLSearchParams(hash.replace(/^#/, '')).get('token');
  return value !== null && TOKEN.test(value) ? value : null;
}

/** The view the page opens on: the confirmation when the address carries a token, the email form otherwise. */
export function initialView(hash: string): View {
  return tokenFromHash(hash) ? 'confirm' : 'request';
}

/**
 * The plugin's API base for a page at `pageUrl`. The page lives one folder below the game
 * (`…/delete-account/`), and the API sits beside the game (`…/api/`), so this also works if the
 * site is ever served from a sub-folder.
 */
export function apiBase(pageUrl: string): string {
  return new URL('../api/plugins/strata-account/', pageUrl).href;
}

/** The view after asking for a link: 202 is the one answer the server gives for any email. */
export function afterRequest(status: number): View {
  return status === 202 ? 'sent' : 'error';
}

/** The view after confirming: 200 deleted, 410 (or a token the server refuses) expired, anything else an error. */
export function afterConfirm(status: number): View {
  if (status === 200) return 'deleted';
  if (status === 410 || status === 422) return 'expired';
  return 'error';
}

/** A plausible email address, checked before sending so a typo gets an instant answer. The server checks again. */
export function looksLikeEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) && value.trim().length <= 255;
}
