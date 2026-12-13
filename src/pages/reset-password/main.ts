/**
 * The /reset-password page (ADR-0002 §3): Pulse's password reset email links here. It sets the new password
 * and sends the player back to the game to sign in. Rules live in `logic.ts`; this file does the DOM and network.
 */
import '../delete-account/style.css';
import { accountApi } from '../../net/account';
import { cookieValue, pulseHttp } from '../../net/pulse';
import { gameUrl } from '../login/logic';
import { resetParams } from './logic';

const WORDS = {
  forEmail: (email: string) => `For ${email}.`,
  saving: 'Saving…',
  save: 'Save my new password',
  short: 'Use at least 8 characters.',
  done: "Your password is changed. Sign in with it from Settings in Strata.",
  doneTitle: 'Password changed',
  expired: "This link has expired or was already used, so nothing changed. Ask for a new one: Settings, Use email, Forgot password?",
  problemTitle: 'Link not valid',
  busy: 'Too many tries. Wait a minute, then try again.',
  offline: "Couldn't reach Strata. Check your connection and try again.",
  error: 'Something went wrong on our side. Try again in a minute.',
};
/** Pulse's minimum password length (PasswordResetController). */
const PASSWORD_MIN = 8;

const params = resetParams(location.search);
// The token is in the query: drop it from the address bar and the history once read.
history.replaceState(null, '', location.pathname);
const api = accountApi(pulseHttp({ origin: location.origin, fetchFn: (...a) => fetch(...a), readCookie: (n) => cookieValue(document.cookie, n) }));

function message(title: string, text: string): void {
  for (const el of document.querySelectorAll<HTMLElement>('[data-view]')) el.hidden = el.dataset.view !== 'message';
  document.getElementById('message')!.textContent = text;
  (document.getElementById('back') as HTMLAnchorElement).href = gameUrl(location.href);
  const h1 = document.getElementById('title')!;
  h1.textContent = title;
  h1.tabIndex = -1;
  h1.focus();
}

const input = document.getElementById('password') as HTMLInputElement;
const error = document.getElementById('password-error')!;
function fieldError(text: string | null): void {
  error.textContent = text ?? '';
  error.hidden = !text;
  input.setAttribute('aria-invalid', String(Boolean(text)));
}

if (!params) {
  message(WORDS.problemTitle, WORDS.expired);
} else {
  document.getElementById('for-email')!.textContent = WORDS.forEmail(params.email);
  const button = document.getElementById('reset-button') as HTMLButtonElement;
  document.getElementById('reset-form')!.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (button.disabled) return;
    if (input.value.length < PASSWORD_MIN) {
      fieldError(WORDS.short);
      input.focus();
      return;
    }
    fieldError(null);
    button.disabled = true;
    button.textContent = WORDS.saving;
    const result = await api.resetPassword(params.email, params.token, input.value);
    button.disabled = false;
    button.textContent = WORDS.save;
    if (result === 'done') return message(WORDS.doneTitle, WORDS.done);
    if (result === 'expired') return message(WORDS.problemTitle, WORDS.expired);
    if (result === 'invalid') {
      fieldError(WORDS.short);
      input.focus();
      return;
    }
    document.getElementById('status')!.textContent = WORDS[result];
  });
}
