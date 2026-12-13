// Issue: strata-f4a (Settings > Account: sign in, sign out, delete), ADR-0002 §3.
import { describe, expect, it } from 'vitest';
import html from '../../../index.html?raw';
import config from '../../../src/config/game-config.json';
import type { SignInOutcome } from '../../../src/net/account';
import { type AccountsConfig, accountsOffered, signInMessage, usernameFrom } from '../../../src/ui/logic/account';
import { t } from '../../../src/ui/strings';

const ON: AccountsConfig = { enabled: true, host: 'strata.pbbgvault.com' };

describe('accountsOffered', () => {
  it('offers sign-in only on the Pulse host, and only while switched on', () => {
    expect(accountsOffered(ON, 'strata.pbbgvault.com', '')).toBe(true);
    expect(accountsOffered({ ...ON, enabled: false }, 'strata.pbbgvault.com', '')).toBe(false);
    expect(accountsOffered(ON, 'lfstudio-x-blackwave-studios.github.io', '')).toBe(false);
  });

  it('a local build can turn it on with ?accounts=1, for testing', () => {
    expect(accountsOffered({ ...ON, enabled: false }, 'localhost', '?accounts=1')).toBe(true);
    expect(accountsOffered({ ...ON, enabled: false }, '127.0.0.1', '?level=3&accounts=1')).toBe(true);
    expect(accountsOffered({ ...ON, enabled: false }, 'localhost', '')).toBe(false);
  });

  it('the Pulse host can be tried with ?accounts=1 before it is switched on; no other host can', () => {
    expect(accountsOffered({ ...ON, enabled: false }, 'strata.pbbgvault.com', '?accounts=1')).toBe(true);
    expect(accountsOffered({ ...ON, enabled: false }, 'strata.pbbgvault.com', '?accounts=0')).toBe(false);
    expect(accountsOffered({ ...ON, enabled: false }, 'lfstudio-x-blackwave-studios.github.io', '?accounts=1')).toBe(false);
  });

  it('ships switched on, for the Pulse host only', () => {
    const accounts = (config as unknown as { accounts: AccountsConfig }).accounts;
    expect(accounts).toEqual({ ...(config as unknown as { accounts: object }).accounts, enabled: true, host: 'strata.pbbgvault.com' });
    expect(accountsOffered(accounts, 'strata.pbbgvault.com', '')).toBe(true);
    expect(accountsOffered(accounts, 'lfstudio-x-blackwave-studios.github.io', '')).toBe(false);
  });
});

describe('usernameFrom', () => {
  it('turns the profile name into a username Pulse accepts', () => {
    expect(usernameFrom('Breezy Reef 93')).toBe('Breezy_Reef_93');
    expect(usernameFrom('  Sandy  Shores! ')).toBe('Sandy_Shores');
    expect(usernameFrom('Mareé-ö')).toBe('Mareé-ö');
  });

  it('falls back when nothing usable is left, and keeps it short', () => {
    expect(usernameFrom('!!!')).toBe('player');
    expect(usernameFrom('')).toBe('player');
    expect(usernameFrom('a'.repeat(80))).toHaveLength(30);
  });
});

describe('signInMessage', () => {
  const kinds: SignInOutcome['kind'][] = ['signed-in', 'wrong', 'refused', 'two-factor', 'invalid', 'pick-name', 'expired', 'busy', 'offline', 'error'];
  it('has words for every outcome', () => {
    for (const kind of kinds) expect(t.account.signIn[signInMessage(kind)]).toBeTruthy();
  });
  it('a wrong password and a refused account read differently', () => {
    expect(signInMessage('wrong')).not.toBe(signInMessage('refused'));
  });
});

describe('the Account markup in index.html', () => {
  it('the row starts hidden, so a player without accounts never sees it', () => {
    expect(html).toMatch(/<div id="account-row"[^>]*\bhidden\b/);
  });

  it('the email sheet fills from the password manager', () => {
    expect(html).toMatch(/<input id="acct-email" type="email" autocomplete="username"/);
    expect(html).toMatch(/<input id="acct-password" type="password" autocomplete="current-password"/);
  });
});
