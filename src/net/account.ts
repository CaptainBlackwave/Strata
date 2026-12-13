/**
 * The player's Strata account on Pulse (ADR-0002 §3): the sign-in this device keeps, and deleting the
 * account. DOM-free: storage and `fetch` are passed in, so the tests never touch the network.
 *
 * The account is optional and separate from the save: deleting it never touches `strata.save.v2`.
 */

/** The localStorage key of this device's sign-in (ADR-0002 §3), kept apart from the save. */
export const ACCOUNT_KEY = 'strata.account.v1';

/** What this device keeps about a signed-in account. */
export interface AccountRecord {
  /** Record version. */
  v: 1;
  /** The Sanctum token sent as `Authorization: Bearer`. */
  token: string;
  /** The account's email, shown in Settings. */
  email: string;
  /** Whether the account has a password of its own (accounts made with Google sign-in have none). */
  hasPassword: boolean;
}

/** The part of localStorage this module uses. */
export interface AccountStore {
  getItem(key: string): string | null;
  removeItem(key: string): void;
}

/** This device's account, or null when there is none, it is unreadable, or storage is blocked. */
export function readAccount(store: AccountStore | null): AccountRecord | null {
  try {
    const raw = store?.getItem(ACCOUNT_KEY);
    if (!raw) return null;
    const r: unknown = JSON.parse(raw);
    if (typeof r !== 'object' || r === null || Array.isArray(r)) return null;
    const { v, token, email, hasPassword } = r as Record<string, unknown>;
    if (v !== 1 || typeof token !== 'string' || !token || typeof email !== 'string' || typeof hasPassword !== 'boolean') return null;
    return { v, token, email, hasPassword };
  } catch {
    return null;
  }
}

/** Forgets this device's sign-in. The save is left alone. */
export function clearAccount(store: AccountStore | null): void {
  try {
    store?.removeItem(ACCOUNT_KEY);
  } catch {
    // Storage blocked: there is nothing stored to forget.
  }
}

/** How a delete request ended. */
export type DeleteOutcome = 'deleted' | 'password-needed' | 'wrong-password' | 'signed-out' | 'refused' | 'busy' | 'offline' | 'error';

/**
 * Reads the server's answer to `DELETE account` (strata-backend, plugin strata-account).
 * `status` 0 means the request never reached the server. A 422 is the password: wrong when one was sent,
 * missing when not (the account has one this device did not know about).
 */
export function deleteOutcome(status: number, sentPassword: boolean): DeleteOutcome {
  if (status >= 200 && status < 300) return 'deleted';
  if (status === 0) return 'offline';
  if (status === 401) return 'signed-out';
  if (status === 403) return 'refused';
  if (status === 422) return sentPassword ? 'wrong-password' : 'password-needed';
  if (status === 429) return 'busy';
  return 'error';
}

/** The account calls Strata makes to Pulse. */
export interface AccountApi {
  /** Deletes the signed-in account. `password` is empty for accounts without one. */
  deleteAccount(token: string, password: string): Promise<DeleteOutcome>;
}

/**
 * The account API at `base`, the strata-account plugin's URL ending in `/`.
 * Requests carry the bearer token and never cookies.
 */
export function accountApi(base: string, fetchFn: typeof fetch): AccountApi {
  return {
    async deleteAccount(token, password) {
      const body: Record<string, string> = { confirm: 'DELETE' };
      if (password) body.password = password;
      let status = 0;
      try {
        const res = await fetchFn(base + 'account', {
          method: 'DELETE',
          credentials: 'omit',
          headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        status = res.status;
      } catch {
        status = 0;
      }
      return deleteOutcome(status, Boolean(password));
    },
  };
}
