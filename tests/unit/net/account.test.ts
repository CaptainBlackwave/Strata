import { describe, expect, it } from 'vitest';
import { ACCOUNT_KEY, type AccountRecord, accountApi, clearAccount, deleteOutcome, readAccount } from '../../../src/net/account';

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

const RECORD: AccountRecord = { v: 1, token: '12|abcdefghijklmnop', email: 'sandy@example.com', hasPassword: true };
const BASE = 'https://strata.pbbgvault.com/api/plugins/strata-account/';

describe('readAccount', () => {
  it('returns the stored account', () => {
    expect(readAccount(memoryStore({ [ACCOUNT_KEY]: JSON.stringify(RECORD) }))).toEqual(RECORD);
  });

  it('returns null when nothing is stored', () => {
    expect(readAccount(memoryStore())).toBeNull();
  });

  it('returns null for broken or incomplete records', () => {
    for (const raw of ['{', 'null', '[]', JSON.stringify({ ...RECORD, token: '' }), JSON.stringify({ ...RECORD, v: 2 }), JSON.stringify({ ...RECORD, hasPassword: 'yes' })]) {
      expect(readAccount(memoryStore({ [ACCOUNT_KEY]: raw }))).toBeNull();
    }
  });

  it('returns null when storage is blocked', () => {
    const blocked = { getItem: () => { throw new Error('denied'); }, setItem: () => {}, removeItem: () => {} };
    expect(readAccount(blocked)).toBeNull();
    expect(readAccount(null)).toBeNull();
  });
});

describe('clearAccount', () => {
  it('removes the account and nothing else', () => {
    const store = memoryStore({ [ACCOUNT_KEY]: JSON.stringify(RECORD), 'strata.save.v2': '{"level":9}' });
    clearAccount(store);
    expect(store.data.has(ACCOUNT_KEY)).toBe(false);
    expect(store.data.get('strata.save.v2')).toBe('{"level":9}');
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
  });

  it('reads a 422 as a wrong password when one was sent, and as a missing one when not', () => {
    expect(deleteOutcome(422, true)).toBe('wrong-password');
    expect(deleteOutcome(422, false)).toBe('password-needed');
  });
});

describe('accountApi.deleteAccount', () => {
  function recordingFetch(status: number | Error) {
    const calls: { url: string; init: RequestInit }[] = [];
    const fn = async (url: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      if (status instanceof Error) throw status;
      return new Response('{}', { status });
    };
    return { calls, fn: fn as typeof fetch };
  }

  it('sends DELETE with the bearer token, the confirmation word and the password, and no cookies', async () => {
    const net = recordingFetch(200);
    const outcome = await accountApi(BASE, net.fn).deleteAccount(RECORD.token, 'hunter2');
    expect(outcome).toBe('deleted');
    expect(net.calls).toHaveLength(1);
    const { url, init } = net.calls[0];
    expect(url).toBe(BASE + 'account');
    expect(init.method).toBe('DELETE');
    expect(init.credentials).toBe('omit');
    expect(new Headers(init.headers).get('Authorization')).toBe(`Bearer ${RECORD.token}`);
    expect(new Headers(init.headers).get('Accept')).toBe('application/json');
    expect(JSON.parse(String(init.body))).toEqual({ confirm: 'DELETE', password: 'hunter2' });
  });

  it('leaves the password out when there is none', async () => {
    const net = recordingFetch(422);
    expect(await accountApi(BASE, net.fn).deleteAccount(RECORD.token, '')).toBe('password-needed');
    expect(JSON.parse(String(net.calls[0].init.body))).toEqual({ confirm: 'DELETE' });
  });

  it('reports offline when the request fails', async () => {
    const net = recordingFetch(new TypeError('Failed to fetch'));
    expect(await accountApi(BASE, net.fn).deleteAccount(RECORD.token, 'x')).toBe('offline');
  });
});
