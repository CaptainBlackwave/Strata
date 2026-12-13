/**
 * Requests to Strata's Pulse instance on this origin (ADR-0002 §1, §3). Pulse signs browsers in with a
 * cookie session, never a bearer token, and Sanctum treats this origin as first-party, so every write
 * needs Laravel's CSRF token: read from the `XSRF-TOKEN` cookie and sent back as `X-XSRF-TOKEN`.
 * DOM-free: `fetch` and the cookie reader are passed in.
 */

/** A response: its status (0 when the request never reached the server) and its JSON body, or null. */
export interface PulseResponse {
  status: number;
  body: unknown;
}

/** What `pulseHttp` needs from the page. */
export interface PulseDeps {
  /** The origin Pulse answers on, e.g. `https://strata.pbbgvault.com`. */
  origin: string;
  fetchFn: typeof fetch;
  /** A cookie's raw (still URL-encoded) value, or null. */
  readCookie: (name: string) => string | null;
}

/** Sends JSON requests to Pulse with the session cookie and the CSRF token. */
export interface PulseHttp {
  send(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: Record<string, unknown>): Promise<PulseResponse>;
}

/** The value of cookie `name` in a `document.cookie` string, still encoded, or null. */
export function cookieValue(cookies: string, name: string): string | null {
  for (const part of cookies.split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0 && part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return null;
}

/** HTTP status Laravel uses for a missing or expired CSRF token. */
const CSRF_EXPIRED = 419;

/** A client for Pulse on `deps.origin`. Writes get the CSRF cookie first if there is none, and retry once after a 419. */
export function pulseHttp(deps: PulseDeps): PulseHttp {
  const { origin, fetchFn, readCookie } = deps;

  const csrf = () => fetchFn(origin + '/sanctum/csrf-cookie', { credentials: 'same-origin', headers: { Accept: 'application/json' } });

  async function once(method: string, path: string, body?: Record<string, unknown>): Promise<Response> {
    const headers: Record<string, string> = { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' };
    if (body) headers['Content-Type'] = 'application/json';
    const token = readCookie('XSRF-TOKEN');
    if (method !== 'GET' && token) headers['X-XSRF-TOKEN'] = decodeURIComponent(token);
    return fetchFn(origin + path, { method, credentials: 'same-origin', headers, body: body ? JSON.stringify(body) : undefined });
  }

  return {
    async send(method, path, body) {
      try {
        const write = method !== 'GET';
        if (write && !readCookie('XSRF-TOKEN')) await csrf();
        let res = await once(method, path, body);
        if (write && res.status === CSRF_EXPIRED) {
          await csrf();
          res = await once(method, path, body);
        }
        let json: unknown = null;
        try {
          json = await res.json();
        } catch {
          json = null;
        }
        return { status: res.status, body: json };
      } catch {
        return { status: 0, body: null };
      }
    },
  };
}
