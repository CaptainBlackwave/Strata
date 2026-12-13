/**
 * The /login page (ADR-0002 §3): Pulse sends the browser here when Google sign-in ends. It finishes the
 * sign-in (a new player picks a username), remembers who is signed in for the game's Settings, and goes
 * back to the game. Rules live in `logic.ts`; this file only touches the DOM and the network.
 */
import '../delete-account/style.css';
import { accountApi, type SignInOutcome, writeAccount } from '../../net/account';
import { cookieValue, pulseHttp } from '../../net/pulse';
import { usernameFrom } from '../../ui/logic/account';
import { type ReturnError, gameUrl, returnStep } from './logic';

type View = 'working' | 'name' | 'message';

/** The page's words. It is a separate page, so it keeps its own short table like /delete-account/. */
const WORDS = {
  working: 'Signing in…',
  signedIn: 'Signed in. Back to the game…',
  pickName: 'Pick a username',
  problem: 'Not signed in',
  errors: {
    account_exists: "That Google account's email already has a Strata account. Sign in with your email and password in Strata's Settings.",
    email_unverified: "Google hasn't confirmed that email address, so it can't be used to sign in.",
    registration_closed: "New accounts can't be made right now. Strata plays the same without one.",
    refused: "This account can't sign in to Strata right now.",
    failed: "Google sign-in didn't finish. Please try again from Strata's Settings.",
  } satisfies Record<ReturnError, string>,
  twoFactor: "This account uses two-step sign-in, which Strata doesn't offer yet.",
  expired: "That sign-in took too long. Please try again from Strata's Settings.",
  offline: "Couldn't reach Strata. Check your connection, then try again from Settings.",
  none: 'Sign in from Settings in Strata.',
  nameTaken: "That username is taken, or has characters that aren't allowed.",
  nameMissing: 'Please enter a username.',
  creating: 'Creating…',
  create: 'Create my account',
};

const api = accountApi(pulseHttp({ origin: location.origin, fetchFn: (...a) => fetch(...a), readCookie: (n) => cookieValue(document.cookie, n) }));
const game = gameUrl(location.href);
const step = returnStep(location.search, location.hash);
// Drop the code and the flags from the address bar and the history once read.
history.replaceState(null, '', location.pathname);

function store(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

function show(view: View, title: string, status = ''): void {
  for (const el of document.querySelectorAll<HTMLElement>('[data-view]')) el.hidden = el.dataset.view !== view;
  const h1 = document.getElementById('title')!;
  h1.textContent = title;
  document.getElementById('status')!.textContent = status;
  h1.tabIndex = -1;
  h1.focus();
}

function message(text: string): void {
  document.getElementById('message')!.textContent = text;
  show('message', WORDS.problem);
  (document.getElementById('back') as HTMLAnchorElement).href = game;
}

/** Ends any step: signed in goes back to the game; the rest explain. */
function finish(outcome: SignInOutcome): void {
  switch (outcome.kind) {
    case 'signed-in':
      writeAccount(store(), outcome.account);
      show('working', WORDS.signedIn);
      location.replace(game);
      return;
    case 'pick-name':
      return askName(outcome.pending, outcome.suggestion);
    case 'two-factor':
      return message(WORDS.twoFactor);
    case 'expired':
      return message(WORDS.expired);
    case 'offline':
      return message(WORDS.offline);
    case 'refused':
      return message(WORDS.errors.refused);
    default:
      return message(WORDS.errors.failed);
  }
}

let pending = '';
function askName(token: string, suggestion: string): void {
  pending = token;
  const input = document.getElementById('username') as HTMLInputElement;
  input.value = usernameFrom(suggestion);
  show('name', WORDS.pickName);
  input.focus();
  input.select();
}

const form = document.getElementById('name-form') as HTMLFormElement;
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const input = document.getElementById('username') as HTMLInputElement;
  const error = document.getElementById('username-error')!;
  const button = document.getElementById('name-button') as HTMLButtonElement;
  const name = input.value.trim();
  error.hidden = Boolean(name);
  error.textContent = name ? '' : WORDS.nameMissing;
  input.setAttribute('aria-invalid', String(!name));
  if (!name || button.disabled) return input.focus();
  button.disabled = true;
  button.textContent = WORDS.creating;
  const outcome = await api.googleFinish(pending, name);
  button.disabled = false;
  button.textContent = WORDS.create;
  if (outcome.kind === 'invalid') {
    error.textContent = WORDS.nameTaken;
    error.hidden = false;
    input.setAttribute('aria-invalid', 'true');
    input.focus();
    input.select();
    return;
  }
  finish(outcome);
});

async function start(): Promise<void> {
  if (step.kind === 'none') return message(WORDS.none);
  if (step.kind === 'error') return message(WORDS.errors[step.reason]);
  if (step.kind === 'exchange') return finish(await api.googleExchange(step.code));
  // oauth_success: the session cookie is set; read who it is.
  const now = await api.currentAccount();
  if (now.kind === 'signed-in') return finish(now);
  return message(now.kind === 'offline' ? WORDS.offline : WORDS.errors.failed);
}

document.getElementById('status')!.textContent = WORDS.working;
void start();
