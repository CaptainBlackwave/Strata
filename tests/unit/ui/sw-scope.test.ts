// Story: Strata ADR-0002 §2 and the /delete-account/ page (Google Play account deletion).
// The worker stores the page it last loaded as the offline copy of the game. Any other page on the
// site (the delete-account page) must not replace it, and the Pulse API under /api/ must never be cached.
import { describe, expect, it } from 'vitest';
import swSource from '../../../public/sw.js?raw';

const mod = { exports: {} as unknown };
new Function('module', swSource)(mod);
const sw = mod.exports as { routeOf: (url: string, mode: string, scope: string) => 'page' | 'file' | null };
const SCOPE = 'https://x.test/game/';

describe('which requests the worker handles', () => {
  it('the game page, with or without a query, is the offline page', () => {
    expect(sw.routeOf(SCOPE, 'navigate', SCOPE)).toBe('page');
    expect(sw.routeOf(SCOPE + 'index.html', 'navigate', SCOPE)).toBe('page');
    expect(sw.routeOf(SCOPE + '?challenge=3&pours=4', 'navigate', SCOPE)).toBe('page');
  });

  it('another page on the site is left to the network, so it never becomes the offline game', () => {
    expect(sw.routeOf(SCOPE + 'delete-account/', 'navigate', SCOPE)).toBeNull();
    expect(sw.routeOf(SCOPE + 'delete-account/#token=abc', 'navigate', SCOPE)).toBeNull();
    expect(sw.routeOf(SCOPE + 'privacy/', 'navigate', SCOPE)).toBeNull();
  });

  it('the Pulse API is never cached, whatever the method or mode', () => {
    expect(sw.routeOf(SCOPE + 'api/plugins/strata-account/account', 'cors', SCOPE)).toBeNull();
    expect(sw.routeOf(SCOPE + 'api/v1/settings/public', 'same-origin', SCOPE)).toBeNull();
  });

  it('Pulse\'s CSRF cookie route is never cached: a cached answer would set no cookie', () => {
    expect(sw.routeOf(SCOPE + 'sanctum/csrf-cookie', 'same-origin', SCOPE)).toBeNull();
  });

  it('the Google sign-in return page is left to the network', () => {
    expect(sw.routeOf(SCOPE + 'login?oauth_success=1', 'navigate', SCOPE)).toBeNull();
  });

  it('the game\'s files still go through the cache', () => {
    expect(sw.routeOf(SCOPE + 'assets/index-Cb3UbzEx.js', 'cors', SCOPE)).toBe('file');
    expect(sw.routeOf(SCOPE + 'icon-192.png', 'no-cors', SCOPE)).toBe('file');
    expect(sw.routeOf(SCOPE + 'manifest.webmanifest', 'same-origin', SCOPE)).toBe('file');
  });

  it('other origins are not touched', () => {
    expect(sw.routeOf('https://other.test/game/', 'navigate', SCOPE)).toBeNull();
    expect(sw.routeOf('https://fonts.example/x.woff2', 'cors', SCOPE)).toBeNull();
  });

  it('the fetch handler asks routeOf before handling anything', () => {
    expect(swSource).toMatch(/routeOf\(req\.url, req\.mode, self\.registration\.scope\)/);
  });
});
