/**
 * Settings > Account (ADR-0002 §3, issue strata-f4a): sign in with Google or email, create an email
 * account, sign out, and delete the account (Google Play requires deletion inside the app).
 *
 * Sign in is offered only on the Pulse host while `accounts.enabled` is on (`logic/account.ts`). A device
 * that holds a sign-in always sees Sign out and Delete account. Pulse keeps the sign-in as a cookie
 * session; `strata.account.v1` only remembers who it is, for Settings. Nothing here touches the save.
 */
import { type AccountApi, type AccountRecord, type AccountStore, type SignInOutcome, accountApi, clearAccount, readAccount, writeAccount } from '../../../net/account';
import { cookieValue, pulseHttp } from '../../../net/pulse';
import { $, closeLayer, openLayer } from '../../dom';
import { type AccountsConfig, accountsOffered, signInMessage, usernameFrom } from '../../logic/account';
import { afterDelete } from '../../logic/account-delete';
import { config, state } from '../../state';
import { t } from '../../strings';

/** localStorage, or null where reading it throws (blocked site data). */
function defaultStore(): AccountStore | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** Pulse on this origin (ADR-0002 §1: one origin, `/api/` and `/sanctum/` go to Pulse). */
const defaultApi = (): AccountApi =>
  accountApi(pulseHttp({ origin: location.origin, fetchFn: (...a) => fetch(...a), readCookie: (name) => cookieValue(document.cookie, name) }));

let store: AccountStore | null = null;
let api: AccountApi | null = null;
let offered = false;
/** Leaves the board (asking first when one is part-played), then runs the action. Set by settings.ts. */
let leave: (action: () => void) => void = (action) => action();
/** True while a request is out: buttons are disabled and dialogs cannot close mid-request. */
let busy = false;
/** The email sheet's mode. */
let creating = false;
/** Told when this device signs in (the account) or out (null): cloud sync starts or forgets (ADR-0002 §4). */
let accountChanged: (account: AccountRecord | null) => void = () => undefined;

/** Sets who hears about sign-in and sign-out on this device (`screens/cloud-sync.ts`). */
export function onAccountChange(fn: (account: AccountRecord | null) => void): void {
  accountChanged = fn;
}

/** Whether sign-in is offered on this host (`accounts.enabled`, the Pulse host or `?accounts=1`). */
export function accountsAreOffered(): boolean {
  return offered;
}

/** This device's account record, or null. */
export function currentSignIn(): AccountRecord | null {
  return readAccount(store);
}

const deleteDialog = () => $('delete-account');
const emailSheet = () => $('account-email');

function signedIn(account: AccountRecord): void {
  const before = readAccount(store);
  writeAccount(store, account);
  syncAccountRow();
  if (before?.email !== account.email) accountChanged(account);
}

/** Forgets this device's sign-in (signed out, deleted, or the session ended elsewhere). The save stays. */
export function forget(): void {
  const had = readAccount(store);
  clearAccount(store);
  syncAccountRow();
  if (had) accountChanged(null);
}

/** Shows the Account row for this device: signed in, signed out with Sign in, or nothing. */
export function syncAccountRow(): void {
  const account = readAccount(store);
  $('account-row').hidden = !account && !offered;
  $('account-who').textContent = account ? t.account.signedInAs(account.email) : t.account.intro;
  $('account-out').hidden = Boolean(account) || !offered;
  $('account-in').hidden = !account;
}

/**
 * Asks the server who is signed in, in the background when Settings opens, so a session that ended
 * elsewhere (deleted on the web, signed out, expired) shows as signed out. Offline keeps what is shown.
 */
export async function refreshAccount(): Promise<void> {
  if (!api || busy || (!offered && !readAccount(store))) return;
  const now = await api.currentAccount();
  if (busy) return; // a sign-in or sign-out started meanwhile decides
  if (now.kind === 'signed-in') signedIn(now.account);
  else if (now.kind === 'signed-out' && readAccount(store)) forget();
}

/** Called when Settings opens: clears the last message and checks the session. */
export function openAccountRow(): void {
  rowStatus('');
  syncAccountRow();
  void refreshAccount();
}

/** Sets how leaving the board for Google sign-in works (settings.ts passes its leave-board check). */
export function setLeaveForGoogle(fn: (action: () => void) => void): void {
  leave = fn;
}

function rowStatus(text: string): void {
  $('account-status').textContent = text;
}

function setBusy(on: boolean, ...buttons: HTMLButtonElement[]): void {
  busy = on;
  for (const b of buttons) {
    b.disabled = on;
    b.setAttribute('aria-busy', String(on));
  }
}

// ----------------------------------------------------------------- Google

async function startGoogle(): Promise<void> {
  if (!api || busy) return;
  const button = $<HTMLButtonElement>('btn-acct-google');
  setBusy(true, button);
  rowStatus(t.account.opening);
  const start = await api.googleStart();
  setBusy(false, button);
  if (start.kind !== 'go') {
    rowStatus(t.account.signIn[signInMessage(start.kind)]);
    return;
  }
  rowStatus('');
  // Google opens in this window and comes back to /login, which returns to the game.
  leave(() => location.assign(start.url));
}

// ----------------------------------------------------------------- Sign out

async function signOut(): Promise<void> {
  if (!api || busy) return;
  const button = $<HTMLButtonElement>('btn-sign-out');
  setBusy(true, button);
  button.textContent = t.account.signingOut;
  const result = await api.signOut();
  setBusy(false, button);
  button.textContent = t.account.signOut;
  if (result === 'signed-out') {
    forget();
    rowStatus(t.account.signedOut);
    (offered ? $('btn-acct-google') : $('btn-close-settings')).focus();
  } else {
    rowStatus(t.account.signOutFailed);
  }
}

// ----------------------------------------------------------------- Email sheet

const FIELDS = ['username', 'email', 'password'] as const;
type Field = (typeof FIELDS)[number];

function fieldError(field: Field, text: string | null): void {
  const el = $(`acct-${field}-error`);
  el.textContent = text ?? '';
  el.hidden = !text;
  $(`acct-${field}`).setAttribute('aria-invalid', String(Boolean(text)));
}

function setMode(create: boolean): void {
  creating = create;
  $('acct-title').textContent = create ? t.account.createTitle : t.account.emailTitle;
  $('acct-username-row').hidden = !create;
  $('acct-password-help').hidden = !create;
  $('btn-acct-forgot').hidden = create;
  $<HTMLInputElement>('acct-email').autocomplete = create ? 'email' : 'username';
  $<HTMLInputElement>('acct-password').autocomplete = create ? 'new-password' : 'current-password';
  $('btn-acct-submit').textContent = create ? t.account.createButton : t.account.signInButton;
  $('btn-acct-switch').textContent = create ? t.account.toSignIn : t.account.toCreate;
  $('acct-status').textContent = '';
  for (const f of FIELDS) fieldError(f, null);
  const username = $<HTMLInputElement>('acct-username');
  if (create && !username.value) username.value = usernameFrom(state.save.profile?.name ?? '');
}

/** Opens the email sheet, at Sign in. */
export function openEmailSheet(): void {
  $<HTMLInputElement>('acct-password').value = '';
  setMode(false);
  openLayer(emailSheet(), $('acct-email'));
}

/** Closes the email sheet, unless a request is out. */
export function closeEmailSheet(): void {
  if (!busy) closeLayer(emailSheet());
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Pulse's minimum password length for new accounts (RegisterRequest). */
const PASSWORD_MIN = 8;

/** Marks the refused fields and focuses the first. `words` replaces a field's usual message. */
function invalid(fields: Field[], words: Partial<Record<Field, string>> = {}): void {
  $('acct-status').textContent = t.account.signIn.invalid;
  for (const f of fields) fieldError(f, words[f] ?? t.account.fields[f]);
  const first = FIELDS.find((f) => fields.includes(f));
  if (first) $(`acct-${first}`).focus();
}

async function submitEmail(): Promise<void> {
  if (!api || busy) return;
  const value = (f: Field) => $<HTMLInputElement>(`acct-${f}`).value.trim();
  const password = $<HTMLInputElement>('acct-password').value;
  const needed: Field[] = creating ? ['username', 'email', 'password'] : ['email', 'password'];
  for (const f of FIELDS) fieldError(f, null);
  const missing = needed.find((f) => !(f === 'password' ? password : value(f)));
  if (missing) {
    $('acct-status').textContent = t.account.missing;
    $(`acct-${missing}`).focus();
    return;
  }
  if (creating && !EMAIL.test(value('email'))) return invalid(['email'], { email: t.account.emailFormat });
  if (creating && password.length < PASSWORD_MIN) return invalid(['password']);

  const submit = $<HTMLButtonElement>('btn-acct-submit');
  const toggle = $<HTMLButtonElement>('btn-acct-switch');
  setBusy(true, submit, toggle);
  submit.textContent = t.account.working;
  $('acct-status').textContent = '';
  const outcome: SignInOutcome = creating ? await api.register(value('username'), value('email'), password) : await api.signIn(value('email'), password);
  setBusy(false, submit, toggle);
  submit.textContent = creating ? t.account.createButton : t.account.signInButton;

  if (outcome.kind === 'signed-in') {
    $<HTMLInputElement>('acct-password').value = '';
    signedIn(outcome.account);
    closeLayer(emailSheet(), false);
    rowStatus(t.account.signIn.signedIn);
    $('btn-sign-out').focus();
    return;
  }
  if (outcome.kind === 'invalid') return invalid(outcome.fields.filter((f): f is Field => (FIELDS as readonly string[]).includes(f)));
  $('acct-status').textContent = t.account.signIn[signInMessage(outcome.kind)];
  if (outcome.kind === 'wrong') {
    const el = $<HTMLInputElement>('acct-password');
    el.focus();
    el.select();
  }
}

/** "Forgot password?": Pulse emails a link to Strata's /reset-password page. Needs the email box filled in. */
async function forgotPassword(): Promise<void> {
  if (!api || busy) return;
  const email = $<HTMLInputElement>('acct-email').value.trim();
  for (const f of FIELDS) fieldError(f, null);
  if (!EMAIL.test(email)) return invalid(['email'], { email: t.account.emailFormat });
  const button = $<HTMLButtonElement>('btn-acct-forgot');
  setBusy(true, button, $<HTMLButtonElement>('btn-acct-submit'));
  $('acct-status').textContent = '';
  const result = await api.forgotPassword(email);
  setBusy(false, button, $<HTMLButtonElement>('btn-acct-submit'));
  $('acct-status').textContent = result === 'sent' ? t.account.forgotSent : t.account.signIn[result];
}

// ----------------------------------------------------------------- Delete account

function showPassword(show: boolean): void {
  $('del-password-row').hidden = !show;
}

/** Opens the delete dialog at its first step. Focus starts on "Keep my account", the safe choice, unless a password is needed. */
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
  openLayer(deleteDialog(), account.hasPassword ? $('del-password') : $('btn-del-keep'));
}

/** Closes the delete dialog, unless a request is out. */
export function closeDeleteAccount(): void {
  if (!busy) closeLayer(deleteDialog());
}

async function submitDelete(): Promise<void> {
  if (busy || !api || !readAccount(store)) return;
  const passwordEl = $<HTMLInputElement>('del-password');
  const asking = !$('del-password-row').hidden;
  const password = asking ? passwordEl.value : '';
  if (asking && !password) {
    $('del-status').textContent = t.account.result.passwordNeeded;
    passwordEl.focus();
    return;
  }
  const confirm = $<HTMLButtonElement>('btn-del-confirm');
  const keep = $<HTMLButtonElement>('btn-del-keep');
  setBusy(true, confirm, keep);
  confirm.textContent = t.account.deleting;
  $('del-status').textContent = '';
  const step = afterDelete(await api.deleteAccount(password));
  setBusy(false, confirm, keep);
  confirm.textContent = t.account.confirm;
  if (step.forget) forget();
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
    confirm.focus();
  }
}

/**
 * Wires the Account row, the email sheet and the delete dialog. Storage, the API and where the game is
 * served can be passed in for tests; by default they are localStorage, Pulse on this origin and `location`.
 */
export function wireAccount(deps: { store?: AccountStore | null; api?: AccountApi; hostname?: string; search?: string } = {}): void {
  store = deps.store === undefined ? defaultStore() : deps.store;
  api = deps.api ?? defaultApi();
  offered = accountsOffered((config as unknown as { accounts: AccountsConfig }).accounts, deps.hostname ?? location.hostname, deps.search ?? location.search);

  $('btn-acct-google').addEventListener('click', () => void startGoogle());
  $('btn-acct-email').addEventListener('click', openEmailSheet);
  $('btn-sign-out').addEventListener('click', () => void signOut());
  $('btn-close-acct').addEventListener('click', closeEmailSheet);
  $('btn-acct-forgot').addEventListener('click', () => void forgotPassword());
  $('btn-acct-switch').addEventListener('click', () => {
    setMode(!creating);
    $(creating ? 'acct-username' : 'acct-email').focus();
  });
  $('acct-form').addEventListener('submit', (e) => {
    e.preventDefault();
    void submitEmail();
  });

  $('btn-delete-account').addEventListener('click', openDeleteAccount);
  $('btn-del-keep').addEventListener('click', closeDeleteAccount);
  $('btn-del-ok').addEventListener('click', () => closeLayer(deleteDialog()));
  $('del-form').addEventListener('submit', (e) => {
    e.preventDefault();
    void submitDelete();
  });
  syncAccountRow();
}
