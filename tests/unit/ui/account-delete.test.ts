// Issue: strata-f4a (Settings > Account > Delete account), ADR-0002 §3.
import { describe, expect, it } from 'vitest';
import html from '../../../index.html?raw';
import type { DeleteOutcome } from '../../../src/net/account';
import { afterDelete } from '../../../src/ui/logic/account-delete';
import { t } from '../../../src/ui/strings';

const ALL: DeleteOutcome[] = ['deleted', 'password-needed', 'wrong-password', 'signed-out', 'refused', 'busy', 'offline', 'error'];

describe('afterDelete', () => {
  it('a deleted account ends the dialog and forgets the sign-in', () => {
    expect(afterDelete('deleted')).toEqual({ done: true, forget: true, askPassword: false, message: 'deleted' });
  });

  it('a sign-in the server no longer accepts is forgotten too, and the player is sent to the web page', () => {
    expect(afterDelete('signed-out')).toEqual({ done: true, forget: true, askPassword: false, message: 'signedOut' });
  });

  it('asks for the password when it was missing or wrong, and keeps the sign-in', () => {
    expect(afterDelete('password-needed')).toEqual({ done: false, forget: false, askPassword: true, message: 'passwordNeeded' });
    expect(afterDelete('wrong-password')).toEqual({ done: false, forget: false, askPassword: true, message: 'wrongPassword' });
  });

  it('keeps the account and the sign-in on every failure', () => {
    for (const outcome of ['refused', 'busy', 'offline', 'error'] as const) {
      expect(afterDelete(outcome)).toMatchObject({ done: false, forget: false });
    }
  });

  it('has words for every outcome', () => {
    for (const outcome of ALL) expect(t.account.result[afterDelete(outcome).message]).toBeTruthy();
  });
});

describe('the Account row and the delete dialog in index.html', () => {
  it('the row starts hidden, so a player without an account never sees it', () => {
    expect(html).toMatch(/<div id="account-row"[^>]*\bhidden\b/);
  });

  it('the dialog is an alert dialog with a password field that fills from the password manager', () => {
    expect(html).toMatch(/id="delete-account"[\s\S]*?role="alertdialog"/);
    expect(html).toMatch(/<input id="del-password" type="password" autocomplete="current-password"/);
  });
});
