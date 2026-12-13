// Issue: strata-f4a (Settings > Account), strata-3mb (src/net). ADR-0002 §3.
import { describe, expect, it } from 'vitest';
import { ACCOUNT_KEY, type AccountRecord, accountApi, clearAccount, deleteOutcome, readAccount, recordFromUser, writeAccount } from '../../../src/net/account';
import type { PulseHttp, PulseResponse } from '../../../src/net/pulse';

/** A key-value store in memory, standing in for localStorage. */
function memoryStore(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

const RECORD: AccountRecord = { v: 1, email: 'sandy@example.com', name: 'sandy', hasPassword: true };
const USER = { id: 7, name: 'sandy', username: 'sandy', email: 'sandy@example.com', has_own_password: true, two_factor_enabled: false };

/** A fake Pulse: `routes` maps "METHOD /path" to a response (or a list, used in order). Records every call. */
function fakePulse(routes: Record<string, PulseResponse | PulseResponse[]>) {
  const calls: { key: string; body?: Record<string, unknown> }[] = [];
  const http: PulseHttp = {
    async send(method, path, body) {
      const key = `${method} ${path}`;
      calls.push({ key, body });
      const r = routes[key];
      if (!r) return { status: 404, body: null };
      return Array.isArray(r) ? (r.length > 1 ? r.shift()! : r[0]) : r;
    },
  };
  return { calls, api: accountApi(http) };
}
const ok = (body: unknown = {}): PulseResponse => ({ status: 200, body });

describe('the stored account', () => {
  it('reads back what was written', () => {
    const store = memoryStore();
    writeAccount(store, RECORD);
    expect(readAccount(store)).toEqual(RECORD);
  });

  it('returns null when nothing is stored, or the record is broken', () => {
    expect(readAccount(memoryStore())).toBeNull();
    for (const raw of ['{', 'null', '[]', JSON.stringify({ ...RECORD, email: '' }), JSON.stringify({ ...RECORD, v: 2 }), JSON.stringify({ ...RECORD, hasPassword: 'yes' })]) {
      expect(readAccount(memoryStore({ [ACCOUNT_KEY]: raw }))).toBeNull();
    }
  });

  it('returns null, and writes nothing, when storage is blocked', () => {
    const blocked = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); }, removeItem: () => { throw new Error('denied'); } };
    expect(readAccount(blocked)).toBeNull();
    expect(() => writeAccount(blocked, RECORD)).not.toThrow();
    expect(() => clearAccount(blocked)).not.toThrow();
    expect(readAccount(null)).toBeNull();
  });

  it('clearing removes the account and leaves the save', () => {
    const store = memoryStore({ [ACCOUNT_KEY]: JSON.stringify(RECORD), 'strata.save.v2': '{"level":9}' });
    clearAccount(store);
    expect(store.data.has(ACCOUNT_KEY)).toBe(false);
    expect(store.data.get('strata.save.v2')).toBe('{"level":9}');
  });

  it('keeps no secret: the record is who is signed in, the session cookie is the sign-in', () => {
    expect(Object.keys(RECORD).sort()).toEqual(['email', 'hasPassword', 'name', 'v']);
  });
});

describe('recordFromUser', () => {
  it('reads Pulse’s user', () => {
    expect(recordFromUser(USER)).toEqual(RECORD);
  });
  it('an account made with Google has no password of its own', () => {
    expect(recordFromUser({ ...USER, has_own_password: false })?.hasPassword).toBe(false);
  });
  it('an unknown password flag counts as none, so the delete dialog asks only if the server wants one', () => {
    const { has_own_password: _, ...rest } = USER;
    expect(recordFromUser(rest)?.hasPassword).toBe(false);
  });
  it('returns null for anything without an email', () => {
    expect(recordFromUser(null)).toBeNull();
    expect(recordFromUser({ ...USER, email: 3 })).toBeNull();
  });
});

describe('signIn', () => {
  it('signs in, then reads the account', async () => {
    const { api, calls } = fakePulse({ 'POST /api/v1/login': ok({ user: USER, authentication: 'session' }), 'GET /api/v1/user': ok(USER) });
    expect(await api.signIn('sandy@example.com', 'pw')).toEqual({ kind: 'signed-in', account: RECORD });
    expect(calls[0]).toEqual({ key: 'POST /api/v1/login', body: { login: 'sandy@example.com', password: 'pw' } });
    expect(calls[1].key).toBe('GET /api/v1/user');
  });

  it('a wrong email or password', async () => {
    const { api } = fakePulse({ 'POST /api/v1/login': { status: 422, body: { errors: { login: ['The provided credentials are incorrect.'] } } } });
    expect(await api.signIn('a', 'b')).toEqual({ kind: 'wrong' });
  });

  it('a banned or refused account is refused, not "wrong"', async () => {
    const { api } = fakePulse({ 'POST /api/v1/login': { status: 422, body: { errors: { login: ['Account suspended.'] }, ban: {} } } });
    expect(await api.signIn('a', 'b')).toEqual({ kind: 'refused' });
  });

  it('two-step sign-in is not offered in Strata', async () => {
    const { api } = fakePulse({ 'POST /api/v1/login': ok({ two_factor_required: true, challenge_token: 'x' }) });
    expect(await api.signIn('a', 'b')).toEqual({ kind: 'two-factor' });
  });

  it('too many tries, offline and server errors', async () => {
    expect(await fakePulse({ 'POST /api/v1/login': { status: 429, body: null } }).api.signIn('a', 'b')).toEqual({ kind: 'busy' });
    expect(await fakePulse({ 'POST /api/v1/login': { status: 0, body: null } }).api.signIn('a', 'b')).toEqual({ kind: 'offline' });
    expect(await fakePulse({ 'POST /api/v1/login': { status: 500, body: null } }).api.signIn('a', 'b')).toEqual({ kind: 'error' });
  });
});

describe('register', () => {
  it('creates the account with the password confirmed, then reads it', async () => {
    const { api, calls } = fakePulse({ 'POST /api/v1/register': { status: 201, body: { user: USER } }, 'GET /api/v1/user': ok(USER) });
    expect(await api.register('sandy', 'sandy@example.com', 'longpassword')).toEqual({ kind: 'signed-in', account: RECORD });
    expect(calls[0].body).toEqual({ username: 'sandy', email: 'sandy@example.com', password: 'longpassword', password_confirmation: 'longpassword' });
  });

  it('names the fields the server refused', async () => {
    const { api } = fakePulse({ 'POST /api/v1/register': { status: 422, body: { errors: { email: ['taken'], username: ['bad'] } } } });
    expect(await api.register('x', 'y', 'z')).toEqual({ kind: 'invalid', fields: ['email', 'username'] });
  });
});

describe('Google sign-in', () => {
  it('start returns the address to send the browser to', async () => {
    const { api } = fakePulse({ 'GET /api/v1/oauth/google/redirect': ok({ redirect_url: 'https://accounts.google.com/o/oauth2/auth?x=1' }) });
    expect(await api.googleStart()).toEqual({ kind: 'go', url: 'https://accounts.google.com/o/oauth2/auth?x=1' });
  });

  it('start fails safely when Google is not set up or the answer is odd', async () => {
    expect(await fakePulse({ 'GET /api/v1/oauth/google/redirect': { status: 400, body: {} } }).api.googleStart()).toEqual({ kind: 'error' });
    expect(await fakePulse({ 'GET /api/v1/oauth/google/redirect': ok({ redirect_url: 'javascript:alert(1)' }) }).api.googleStart()).toEqual({ kind: 'error' });
  });

  it('exchanging the return code: a new player picks a name', async () => {
    const { api, calls } = fakePulse({ 'POST /api/v1/oauth/exchange': ok({ pending_token: 'p1', provider: 'google', nickname: 'Sandy S' }) });
    expect(await api.googleExchange('a'.repeat(64))).toEqual({ kind: 'pick-name', pending: 'p1', suggestion: 'Sandy S' });
    expect(calls[0].body).toEqual({ code: 'a'.repeat(64) });
  });

  it('exchanging: two-step accounts are not offered, an unknown code is expired', async () => {
    expect(await fakePulse({ 'POST /api/v1/oauth/exchange': ok({ two_factor_required: true }) }).api.googleExchange('c')).toEqual({ kind: 'two-factor' });
    expect(await fakePulse({ 'POST /api/v1/oauth/exchange': { status: 400, body: {} } }).api.googleExchange('c')).toEqual({ kind: 'expired' });
  });

  it('finishing with a name signs in; a taken name says so', async () => {
    const good = fakePulse({ 'POST /api/v1/oauth/google/complete': ok({ user: USER }), 'GET /api/v1/user': ok({ ...USER, has_own_password: false }) });
    expect(await good.api.googleFinish('p1', 'sandy')).toEqual({ kind: 'signed-in', account: { ...RECORD, hasPassword: false } });
    expect(good.calls[0].body).toEqual({ pending_token: 'p1', username: 'sandy' });
    const taken = fakePulse({ 'POST /api/v1/oauth/google/complete': { status: 422, body: { message: 'Username already taken.' } } });
    expect(await taken.api.googleFinish('p1', 'sandy')).toEqual({ kind: 'invalid', fields: ['username'] });
  });
});

describe('currentAccount and signOut', () => {
  it('reads who is signed in, or says nobody is', async () => {
    expect(await fakePulse({ 'GET /api/v1/user': ok(USER) }).api.currentAccount()).toEqual({ kind: 'signed-in', account: RECORD });
    expect(await fakePulse({ 'GET /api/v1/user': { status: 401, body: {} } }).api.currentAccount()).toEqual({ kind: 'signed-out' });
    expect(await fakePulse({ 'GET /api/v1/user': { status: 0, body: null } }).api.currentAccount()).toEqual({ kind: 'offline' });
  });

  it('signs out on the server; an ended session counts as signed out, a failed request does not', async () => {
    const { api, calls } = fakePulse({ 'POST /api/v1/logout': ok() });
    expect(await api.signOut()).toBe('signed-out');
    expect(calls.map((c) => c.key)).toEqual(['POST /api/v1/logout']);
    expect(await fakePulse({ 'POST /api/v1/logout': { status: 401, body: {} } }).api.signOut()).toBe('signed-out');
    expect(await fakePulse({ 'POST /api/v1/logout': { status: 0, body: null } }).api.signOut()).toBe('offline');
    expect(await fakePulse({ 'POST /api/v1/logout': { status: 500, body: null } }).api.signOut()).toBe('error');
  });
});

describe('deleteAccount', () => {
  it('sends the confirmation word and the password', async () => {
    const { api, calls } = fakePulse({ 'DELETE /api/plugins/strata-account/account': ok() });
    expect(await api.deleteAccount('hunter2')).toBe('deleted');
    expect(calls[0].body).toEqual({ confirm: 'DELETE', password: 'hunter2' });
  });

  it('leaves the password out when there is none', async () => {
    const { api, calls } = fakePulse({ 'DELETE /api/plugins/strata-account/account': { status: 422, body: {} } });
    expect(await api.deleteAccount('')).toBe('password-needed');
    expect(calls[0].body).toEqual({ confirm: 'DELETE' });
  });
});

describe('deleteOutcome', () => {
  it('maps the server answers', () => {
    expect(deleteOutcome(200, true)).toBe('deleted');
    expect(deleteOutcome(401, true)).toBe('signed-out');
    expect(deleteOutcome(403, true)).toBe('refused');
    expect(deleteOutcome(429, true)).toBe('busy');
    expect(deleteOutcome(0, true)).toBe('offline');
    expect(deleteOutcome(500, true)).toBe('error');
    expect(deleteOutcome(419, true)).toBe('error');
  });

  it('reads a 422 as a wrong password when one was sent, and as a missing one when not', () => {
    expect(deleteOutcome(422, true)).toBe('wrong-password');
    expect(deleteOutcome(422, false)).toBe('password-needed');
  });
});

describe('password reset', () => {
  it('asks Pulse to email a reset link; the answer never says whether the account exists', async () => {
    const { api, calls } = fakePulse({ 'POST /api/v1/forgot-password': ok({ success: true }) });
    expect(await api.forgotPassword('sandy@example.com')).toBe('sent');
    expect(calls[0].body).toEqual({ email: 'sandy@example.com' });
    expect(await fakePulse({ 'POST /api/v1/forgot-password': { status: 503, body: {} } }).api.forgotPassword('a@b.c')).toBe('error');
    expect(await fakePulse({ 'POST /api/v1/forgot-password': { status: 0, body: null } }).api.forgotPassword('a@b.c')).toBe('offline');
    expect(await fakePulse({ 'POST /api/v1/forgot-password': { status: 429, body: null } }).api.forgotPassword('a@b.c')).toBe('busy');
  });

  it('sets the new password with the emailed token, confirmed', async () => {
    const { api, calls } = fakePulse({ 'POST /api/v1/reset-password': ok({ success: true }) });
    expect(await api.resetPassword('sandy@example.com', 'tok', 'newpassword')).toBe('done');
    expect(calls[0].body).toEqual({ email: 'sandy@example.com', token: 'tok', password: 'newpassword', password_confirmation: 'newpassword' });
  });

  it('an old, used or unknown link is expired; a short password is invalid', async () => {
    expect(await fakePulse({ 'POST /api/v1/reset-password': { status: 400, body: {} } }).api.resetPassword('a', 'b', 'c')).toBe('expired');
    expect(await fakePulse({ 'POST /api/v1/reset-password': { status: 404, body: {} } }).api.resetPassword('a', 'b', 'c')).toBe('expired');
    expect(await fakePulse({ 'POST /api/v1/reset-password': { status: 422, body: { errors: { password: ['min'] } } } }).api.resetPassword('a', 'b', 'c')).toBe('invalid');
  });
});
