// Issue: strata-3mb (src/net Pulse client), ADR-0002 §1 and §3.
import { describe, expect, it } from 'vitest';
import { cookieValue, pulseHttp } from '../../../src/net/pulse';

const ORIGIN = 'https://strata.pbbgvault.com';

/** A fake server: answers each request from `answer`, and records every request. */
function fakeServer(answer: (method: string, path: string, call: number) => number | Error, cookies: { xsrf: string | null }) {
  const calls: { method: string; path: string; headers: Headers; body: unknown; credentials?: RequestCredentials }[] = [];
  const fetchFn = (async (url: RequestInfo | URL, init: RequestInit = {}) => {
    const u = new URL(String(url));
    const method = init.method ?? 'GET';
    calls.push({ method, path: u.pathname, headers: new Headers(init.headers), body: init.body ? JSON.parse(String(init.body)) : undefined, credentials: init.credentials });
    if (u.pathname === '/sanctum/csrf-cookie') {
      cookies.xsrf = 'eyJpdiI6%3D%3D';
      return new Response(null, { status: 204 });
    }
    const status = answer(method, u.pathname, calls.length);
    if (status instanceof Error) throw status;
    return new Response(JSON.stringify({ ok: status }), { status, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
  return { calls, http: pulseHttp({ origin: ORIGIN, fetchFn, readCookie: (name) => (name === 'XSRF-TOKEN' ? cookies.xsrf : null) }) };
}

describe('cookieValue', () => {
  it('finds a cookie by name and leaves it encoded', () => {
    expect(cookieValue('a=1; XSRF-TOKEN=ab%3D; strata_session=x', 'XSRF-TOKEN')).toBe('ab%3D');
  });
  it('returns null when it is missing or the string is empty', () => {
    expect(cookieValue('a=1', 'XSRF-TOKEN')).toBeNull();
    expect(cookieValue('', 'XSRF-TOKEN')).toBeNull();
  });
  it('does not match a cookie whose name only ends the same', () => {
    expect(cookieValue('MY-XSRF-TOKEN=nope', 'XSRF-TOKEN')).toBeNull();
  });
});

describe('pulseHttp', () => {
  it('asks for the CSRF cookie before the first write, then sends the token decoded, same-origin', async () => {
    const { calls, http } = fakeServer(() => 200, { xsrf: null });
    const res = await http.send('POST', '/api/v1/login', { login: 'a', password: 'b' });
    expect(res).toEqual({ status: 200, body: { ok: 200 } });
    expect(calls.map((c) => c.path)).toEqual(['/sanctum/csrf-cookie', '/api/v1/login']);
    const post = calls[1];
    expect(post.credentials).toBe('same-origin');
    expect(post.headers.get('X-XSRF-TOKEN')).toBe('eyJpdiI6==');
    expect(post.headers.get('Accept')).toBe('application/json');
    expect(post.headers.get('X-Requested-With')).toBe('XMLHttpRequest');
    expect(post.body).toEqual({ login: 'a', password: 'b' });
  });

  it('does not ask for the cookie again while one is there', async () => {
    const { calls, http } = fakeServer(() => 200, { xsrf: 'have' });
    await http.send('POST', '/api/v1/logout');
    expect(calls.map((c) => c.path)).toEqual(['/api/v1/logout']);
  });

  it('a GET needs no CSRF cookie', async () => {
    const { calls, http } = fakeServer(() => 200, { xsrf: null });
    await http.send('GET', '/api/v1/user');
    expect(calls.map((c) => c.path)).toEqual(['/api/v1/user']);
    expect(calls[0].headers.has('X-XSRF-TOKEN')).toBe(false);
  });

  it('on a 419 (token expired) gets a fresh cookie and tries once more', async () => {
    const { calls, http } = fakeServer((_m, _p, n) => (n === 1 ? 419 : 200), { xsrf: 'stale' });
    const res = await http.send('DELETE', '/api/plugins/strata-account/account', { confirm: 'DELETE' });
    expect(res.status).toBe(200);
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      'DELETE /api/plugins/strata-account/account',
      'GET /sanctum/csrf-cookie',
      'DELETE /api/plugins/strata-account/account',
    ]);
  });

  it('gives up after the second 419', async () => {
    const { calls, http } = fakeServer(() => 419, { xsrf: 'stale' });
    expect((await http.send('POST', '/api/v1/logout')).status).toBe(419);
    expect(calls).toHaveLength(3);
  });

  it('reports status 0 when the network fails', async () => {
    const { http } = fakeServer(() => new TypeError('Failed to fetch'), { xsrf: 'have' });
    expect(await http.send('POST', '/api/v1/login', {})).toEqual({ status: 0, body: null });
  });
});
