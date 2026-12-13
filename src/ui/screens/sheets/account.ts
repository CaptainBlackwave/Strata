/**
 * Settings > Account and the "Delete account" dialog (ADR-0002 §3, issue strata-f4a). Google Play requires
 * an app with accounts to offer deletion inside the app. The row shows only while this device keeps a
 * sign-in (`strata.account.v1`); a player without an account never sees it. Deleting the account never
 * touches the save on this device.
 */
import { type AccountApi, type AccountStore, accountApi, clearAccount, readAccount } from '../../../net/account';
import { $, closeLayer, openLayer } from '../../dom';
import { afterDelete } from '../../logic/account-delete';
import { t } from '../../strings';

/** localStorage, or null where reading it throws (blocked site data). */
function defaultStore(): AccountStore | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** The strata-account plugin on this origin's Pulse instance (ADR-0002 §1: one origin, `/api/` goes to Pulse). */
const defaultApi = (): AccountApi => accountApi(new URL('/api/plugins/strata-account/', location.origin).href, (...a) => fetch(...a));

let store: AccountStore | null = null;
let api: AccountApi | null = null;
/** True while a delete request is out: the dialog cannot be closed or sent twice. */
let busy = false;

const dialog = () => $('delete-account');

/** Shows the Account row with its email while this device is signed in, and hides it otherwise. */
export function syncAccountRow(): void {
  const account = readAccount(store);
  $('account-row').hidden = !account;
  $('account-who').textContent = account ? t.account.signedInAs(account.email) : '';
}

function showPassword(show: boolean): void {
  $('del-password-row').hidden = !show;
}

/** Opens the dialog at its first step. Focus starts on "Keep my account", the safe choice, unless a password is needed. */
export function openDeleteAccount(): void {
  const account = readAccount(store);
  if (!account) return syncAccountRow();
  $('del-title').textContent = t.account.confirmTitle;
  $('del-text').textContent = t.account.confirmText(account.email);
  $('del-status').textContent = '';
  $<HTMLInputElement>('del-password').value = '';
  showPassword(account.hasPassword);
  $('del-form').hidden = false;
  $('del-done').hidden = true;
  openLayer(dialog(), account.hasPassword ? $('del-password') : $('btn-del-keep'));
}

/** Closes the dialog, unless a request is out. */
export function closeDeleteAccount(): void {
  if (!busy) closeLayer(dialog());
}

function setBusy(on: boolean): void {
  busy = on;
  const confirm = $<HTMLButtonElement>('btn-del-confirm');
  confirm.disabled = on;
  confirm.setAttribute('aria-busy', String(on));
  confirm.textContent = on ? t.account.deleting : t.account.confirm;
  $<HTMLButtonElement>('btn-del-keep').disabled = on;
}

async function submit(): Promise<void> {
  const account = readAccount(store);
  if (busy || !account || !api) return;
  const passwordEl = $<HTMLInputElement>('del-password');
  const password = $('del-password-row').hidden ? '' : passwordEl.value;
  if (!$('del-password-row').hidden && !password) {
    $('del-status').textContent = t.account.result.passwordNeeded;
    passwordEl.focus();
    return;
  }
  setBusy(true);
  $('del-status').textContent = '';
  const step = afterDelete(await api.deleteAccount(account.token, password));
  setBusy(false);
  if (step.forget) {
    clearAccount(store);
    syncAccountRow();
  }
  $('del-status').textContent = t.account.result[step.message];
  if (step.done) {
    $('del-title').textContent = step.message === 'deleted' ? t.account.doneTitle : t.account.title;
    $('del-text').textContent = '';
    $('del-form').hidden = true;
    $('del-done').hidden = false;
    $('btn-del-ok').focus();
    return;
  }
  if (step.askPassword) {
    showPassword(true);
    passwordEl.focus();
    passwordEl.select();
  } else {
    $('btn-del-confirm').focus();
  }
}

/**
 * Wires the Account row and the dialog. Storage and the API can be passed in for tests; by default they
 * are localStorage and the Pulse instance on this origin.
 */
export function wireAccount(deps: { store?: AccountStore | null; api?: AccountApi } = {}): void {
  store = deps.store === undefined ? defaultStore() : deps.store;
  api = deps.api ?? defaultApi();
  $('btn-delete-account').addEventListener('click', openDeleteAccount);
  $('btn-del-keep').addEventListener('click', closeDeleteAccount);
  $('btn-del-ok').addEventListener('click', () => closeLayer(dialog()));
  $('del-form').addEventListener('submit', (e) => {
    e.preventDefault();
    void submit();
  });
  syncAccountRow();
}
