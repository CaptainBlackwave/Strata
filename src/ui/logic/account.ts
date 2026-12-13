/**
 * Rules for Settings > Account (ADR-0002 §3, issue strata-f4a), pure so they are tested without a DOM.
 * `sheets/account.ts` applies them.
 */
import type { SignInOutcome } from '../../net/account';

/** `accounts` in game-config.json. */
export interface AccountsConfig {
  /** Show Sign in at all (off until cloud save ships). */
  enabled: boolean;
  /** The only host that serves Strata's Pulse instance. */
  host: string;
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);

/**
 * Whether Settings offers Sign in here: on the Pulse host while switched on, or opened with `?accounts=1`
 * on the Pulse host (to try the live server before switching it on) or on a local build. Elsewhere
 * (the GitHub Pages mirror) there is no server to sign in to.
 */
export function accountsOffered(cfg: AccountsConfig, hostname: string, search: string): boolean {
  const asked = new URLSearchParams(search).get('accounts') === '1';
  if (LOCAL_HOSTS.has(hostname)) return asked;
  return hostname === cfg.host && (cfg.enabled || asked);
}

/** Pulse usernames are letters, numbers, `_`, `.` and `-`. Kept short for Settings. */
const USERNAME_MAX = 30;

/** A username Pulse accepts, made from the player's profile name: "Breezy Reef 93" -> "Breezy_Reef_93". */
export function usernameFrom(profileName: string): string {
  const name = profileName
    .trim()
    .replace(/\s+/gu, '_')
    .replace(/[^\p{L}\p{N}_.-]/gu, '')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, USERNAME_MAX);
  return name || 'player';
}

/** The line Settings shows after a sign-in step, a key of `t.account.signIn`. */
export type SignInMessage = 'signedIn' | 'wrong' | 'refused' | 'twoFactor' | 'invalid' | 'pickName' | 'expired' | 'busy' | 'offline' | 'error';

const MESSAGE: Record<SignInOutcome['kind'], SignInMessage> = {
  'signed-in': 'signedIn',
  wrong: 'wrong',
  refused: 'refused',
  'two-factor': 'twoFactor',
  invalid: 'invalid',
  'pick-name': 'pickName',
  expired: 'expired',
  busy: 'busy',
  offline: 'offline',
  error: 'error',
};

/** The message key for an outcome. */
export function signInMessage(kind: SignInOutcome['kind']): SignInMessage {
  return MESSAGE[kind];
}
