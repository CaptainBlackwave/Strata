/**
 * The player's Strata account on Pulse (ADR-0002 §3): signing in with Google or email, creating an email
 * account, signing out and deleting the account. DOM-free: the HTTP client and storage are passed in.
 *
 * Pulse signs a browser in with a cookie session (`pulse.ts`). This device also keeps a small record of who
 * is signed in (`strata.account.v1`) so Settings can show it offline. The record holds no secret, and it is
 * separate from the save: nothing here ever touches `strata.save.v2`.
 */
import type { PulseHttp, PulseResponse } from './pulse';

/** The localStorage key of this device's account record (ADR-0002 §3), kept apart from the save. */
export const ACCOUNT_KEY = 'strata.account.v1';

/** Who is signed in on this device, as Settings shows it. */
export interface AccountRecord {
  /** Record version. */
  v: 1;
  /** The account's email. */
  email: string;
  /** The account's username. */
  name: string;
  /** Whether the account has a password of its own (accounts made with Google sign-in have none). */
  hasPassword: boolean;
}

/** The part of localStorage this module uses. */
export interface AccountStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** This device's account record, or null when there is none, it is unreadable, or storage is blocked. */
export function readAccount(store: AccountStore | null): AccountRecord | null {
  try {
    const raw = store?.getItem(ACCOUNT_KEY);
    if (!raw) return null;
    const r: unknown = JSON.parse(raw);
    if (typeof r !== 'object' || r === null || Array.isArray(r)) return null;
    const { v, email, name, hasPassword } = r as Record<string, unknown>;
    if (v !== 1 || typeof email !== 'string' || !email || typeof name !== 'string' || typeof hasPassword !== 'boolean') return null;
    return { v, email, name, hasPassword };
  } catch {
    return null;
  }
}

/** Keeps the record. A blocked storage keeps nothing; the session still works for this visit. */
export function writeAccount(store: AccountStore | null, record: AccountRecord): void {
  try {
    store?.setItem(ACCOUNT_KEY, JSON.stringify(record));
  } catch {
    // Storage blocked or full: Settings reads the session from the server instead.
  }
}

/** Forgets this device's account record. The save is left alone. */
export function clearAccount(store: AccountStore | null): void {
  try {
    store?.removeItem(ACCOUNT_KEY);
  } catch {
    // Storage blocked: there is nothing stored to forget.
  }
}

/** The record for Pulse's user resource (`GET /api/v1/user`), or null if it has no email. */
export function recordFromUser(user: unknown): AccountRecord | null {
  if (typeof user !== 'object' || user === null) return null;
  const u = user as Record<string, unknown>;
  if (typeof u.email !== 'string' || !u.email) return null;
  const name = typeof u.username === 'string' ? u.username : typeof u.name === 'string' ? u.name : '';
  return { v: 1, email: u.email, name, hasPassword: u.has_own_password === true };
}

/** A sign-in, account creation or Google step, and how it ended. */
export type SignInOutcome =
  | { kind: 'signed-in'; account: AccountRecord }
  /** Email or password wrong. */
  | { kind: 'wrong' }
  /** The account may not sign in (banned, or refused by a plugin). */
  | { kind: 'refused' }
  /** The account uses two-step sign-in, which Strata does not offer. */
  | { kind: 'two-factor' }
  /** The server refused these fields (`email`, `username`, `password`). */
  | { kind: 'invalid'; fields: string[] }
  /** A new Google player picks a username, then calls `googleFinish`. */
  | { kind: 'pick-name'; pending: string; suggestion: string }
  /** The Google return code was unknown or used. */
  | { kind: 'expired' }
  | { kind: 'busy' }
  | { kind: 'offline' }
  | { kind: 'error' };

/** The first step of Google sign-in: the page to send the browser to. */
export type GoogleStart = { kind: 'go'; url: string } | { kind: 'busy' } | { kind: 'offline' } | { kind: 'error' };

/** Who the server says is signed in. */
export type CurrentAccount = { kind: 'signed-in'; account: AccountRecord } | { kind: 'signed-out' } | { kind: 'offline' } | { kind: 'error' };

/** How a "Forgot password?" request ended. `sent` whether or not the email has an account. */
export type ForgotOutcome = 'sent' | 'busy' | 'offline' | 'error';

/** How setting a new password from the emailed link ended. */
export type ResetOutcome = 'done' | 'expired' | 'invalid' | 'busy' | 'offline' | 'error';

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
  /** Signs in with an email (or username) and password. */
  signIn(login: string, password: string): Promise<SignInOutcome>;
  /** Creates an email account and signs in. */
  register(username: string, email: string, password: string): Promise<SignInOutcome>;
  /** Starts Google sign-in. Pulse sends the browser back to `/login` when Google is done. */
  googleStart(): Promise<GoogleStart>;
  /** Trades the code `/login` received for the next step. */
  googleExchange(code: string): Promise<SignInOutcome>;
  /** Creates a new Google player's account with the username they picked. */
  googleFinish(pending: string, username: string): Promise<SignInOutcome>;
  /** Who is signed in on this browser. */
  currentAccount(): Promise<CurrentAccount>;
  /** Ends this browser's session. A session the server had already ended counts as signed out. */
  signOut(): Promise<'signed-out' | 'offline' | 'error'>;
  /** Deletes the signed-in account. `password` is empty for accounts without one. */
  deleteAccount(password: string): Promise<DeleteOutcome>;
  /** Emails a link to set a new password. Pulse's link opens Strata's `/reset-password` page. */
  forgotPassword(email: string): Promise<ForgotOutcome>;
  /** Sets a new password with the token from that link. Pulse then ends the account's other sessions. */
  resetPassword(email: string, token: string, password: string): Promise<ResetOutcome>;
}

const LOGIN = '/api/v1/login';
const WRONG_CREDENTIALS = 'The provided credentials are incorrect.';

const fieldsOf = (body: unknown): string[] => {
  const errors = (body as { errors?: unknown } | null)?.errors;
  return errors && typeof errors === 'object' ? Object.keys(errors) : [];
};

/** The outcome for a failed request that no step reads in its own way. */
function failure(status: number): SignInOutcome {
  if (status === 0) return { kind: 'offline' };
  if (status === 429) return { kind: 'busy' };
  return { kind: 'error' };
}

/** The account API over `http` (Pulse on this origin). */
export function accountApi(http: PulseHttp): AccountApi {
  /** After a sign-in the session is set: read the account, which carries `has_own_password`. */
  async function signedIn(): Promise<SignInOutcome> {
    const me = await http.send('GET', '/api/v1/user');
    const account = me.status === 200 ? recordFromUser(me.body) : null;
    return account ? { kind: 'signed-in', account } : failure(me.status);
  }

  /** A step that may end signed in, ask for two-step sign-in, or (Google) ask for a username. */
  async function nextStep(res: PulseResponse): Promise<SignInOutcome> {
    const body = (res.body ?? {}) as Record<string, unknown>;
    if (body.two_factor_required === true) return { kind: 'two-factor' };
    if (typeof body.pending_token === 'string') {
      return { kind: 'pick-name', pending: body.pending_token, suggestion: typeof body.nickname === 'string' ? body.nickname : '' };
    }
    return signedIn();
  }

  return {
    async signIn(login, password) {
      const res = await http.send('POST', LOGIN, { login, password });
      if (res.status === 200) return nextStep(res);
      if (res.status === 422) {
        const message = (res.body as { errors?: { login?: unknown[] } } | null)?.errors?.login?.[0];
        return message === WRONG_CREDENTIALS ? { kind: 'wrong' } : { kind: 'refused' };
      }
      return failure(res.status);
    },

    async register(username, email, password) {
      const res = await http.send('POST', '/api/v1/register', { username, email, password, password_confirmation: password });
      if (res.status === 200 || res.status === 201) return signedIn();
      if (res.status === 422) return { kind: 'invalid', fields: fieldsOf(res.body) };
      return failure(res.status);
    },

    async googleStart() {
      const res = await http.send('GET', '/api/v1/oauth/google/redirect');
      const url = (res.body as { redirect_url?: unknown } | null)?.redirect_url;
      if (res.status === 200 && typeof url === 'string' && url.startsWith('https://')) return { kind: 'go', url };
      if (res.status === 0) return { kind: 'offline' };
      if (res.status === 429) return { kind: 'busy' };
      return { kind: 'error' };
    },

    async googleExchange(code) {
      const res = await http.send('POST', '/api/v1/oauth/exchange', { code });
      if (res.status === 200) return nextStep(res);
      if (res.status === 400 || res.status === 422) return { kind: 'expired' };
      return failure(res.status);
    },

    async googleFinish(pending, username) {
      const res = await http.send('POST', '/api/v1/oauth/google/complete', { pending_token: pending, username });
      if (res.status === 200) return signedIn();
      if (res.status === 422) return { kind: 'invalid', fields: ['username'] };
      if (res.status === 400 || res.status === 403) return { kind: 'expired' };
      return failure(res.status);
    },

    async currentAccount() {
      const res = await http.send('GET', '/api/v1/user');
      if (res.status === 401 || res.status === 419) return { kind: 'signed-out' };
      if (res.status === 0) return { kind: 'offline' };
      const account = res.status === 200 ? recordFromUser(res.body) : null;
      return account ? { kind: 'signed-in', account } : { kind: 'error' };
    },

    async signOut() {
      const { status } = await http.send('POST', '/api/v1/logout');
      if ((status >= 200 && status < 300) || status === 401 || status === 419) return 'signed-out';
      return status === 0 ? 'offline' : 'error';
    },

    async deleteAccount(password) {
      const body: Record<string, string> = { confirm: 'DELETE' };
      if (password) body.password = password;
      const res = await http.send('DELETE', '/api/plugins/strata-account/account', body);
      return deleteOutcome(res.status, Boolean(password));
    },

    async forgotPassword(email) {
      const { status } = await http.send('POST', '/api/v1/forgot-password', { email });
      if (status >= 200 && status < 300) return 'sent';
      if (status === 0) return 'offline';
      return status === 429 ? 'busy' : 'error';
    },

    async resetPassword(email, token, password) {
      const { status } = await http.send('POST', '/api/v1/reset-password', { email, token, password, password_confirmation: password });
      if (status >= 200 && status < 300) return 'done';
      if (status === 400 || status === 404) return 'expired';
      if (status === 422) return 'invalid';
      if (status === 0) return 'offline';
      return status === 429 ? 'busy' : 'error';
    },
  };
}
