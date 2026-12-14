// Issue: strata-tno (Google Play policy: privacy policy at /privacy), ADR-0002 §6.
import { describe, expect, it } from 'vitest';
import privacy from '../../../privacy/index.html?raw';
import game from '../../../index.html?raw';
import deletion from '../../../delete-account/index.html?raw';
import htaccess from '../../../public/.htaccess?raw';
import vite from '../../../vite.config.ts?raw';
import { t } from '../../../src/ui/strings';

/** The page's text with tags removed and spaces collapsed, as a reader sees it. */
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('the privacy policy page', () => {
  const words = text(privacy);

  it('names who runs Strata and how to reach them', () => {
    expect(words).toContain('LF Studio and Blackwave Studios');
    expect(privacy).toContain('href="mailto:privacy@pbbgvault.com"');
  });

  it('says what an account keeps, and that play needs none', () => {
    for (const item of ['username', 'email address', 'cloud save', 'IP address', 'hash']) expect(words).toContain(item);
    expect(words).toMatch(/without an account/i);
  });

  it('rules out ads, analytics and selling data', () => {
    expect(words).toMatch(/no ads/i);
    expect(words).toMatch(/no analytics/i);
    expect(words).toMatch(/never sell/i);
  });

  it('says how to delete everything, in the game and on the web', () => {
    expect(words).toContain('Delete account');
    expect(privacy).toContain('href="../delete-account/"');
  });

  it('states the 13+ audience', () => {
    expect(words).toMatch(/13 and over/);
  });

  it('has no em or en dashes in its text', () => {
    expect(words).not.toMatch(/[–—]/);
  });

  it('can be indexed, unlike the sign-in and deletion pages', () => {
    expect(privacy).not.toContain('noindex');
  });

  it('carries a last-updated date', () => {
    expect(privacy).toMatch(/<time datetime="\d{4}-\d{2}-\d{2}">/);
  });
});

describe('getting to the privacy policy', () => {
  it('is built as its own page', () => {
    expect(vite).toContain("privacy: 'privacy/index.html'");
  });

  it('answers at /privacy on the server, and /privacy/ redirects there', () => {
    expect(htaccess).toMatch(/RewriteRule \^\([^)]*\bprivacy\b[^)]*\)\/\$ \/\$1 \[R=301,L\]/);
    expect(htaccess).toMatch(/RewriteRule \^\([^)]*\bprivacy\b[^)]*\)\$ \$1\/index\.html \[L\]/);
  });

  it('is linked from Settings, outside the Account row so it shows everywhere, in a new tab so the board is kept', () => {
    expect(game).toMatch(/<a id="account-privacy" href="\.\/privacy" target="_blank" rel="noopener" data-s="account\.privacy"/);
    // The Account row is hidden where sign-in isn't offered; the link comes right after the row closes.
    expect(game).toMatch(/id="account-status"[^\n]*<\/p>\s*<\/div>\s*<p class="account-privacy">/);
    expect(t.account.privacy).toBe('Privacy policy');
  });

  it('is linked from the account deletion page', () => {
    expect(deletion).toContain('href="../privacy"');
  });
});
