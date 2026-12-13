/**
 * The /delete-account/ page (ADR-0002 §3): asks for a deletion link by email, or, opened from that
 * link, confirms the deletion. Rules live in `logic.ts`; this file only touches the DOM and the network.
 * The page stores nothing. Pulse treats this origin as first-party, so each POST carries Laravel's CSRF
 * token (`net/pulse.ts`); it needs no sign-in.
 */
import './style.css';
import { cookieValue, pulseHttp } from '../../net/pulse';
import { type View, afterConfirm, afterRequest, apiBase, initialView, looksLikeEmail, tokenFromHash } from './logic';

const STATUS: Record<View, string> = {
  request: '',
  sent: 'Check your email.',
  confirm: 'Confirm to delete your account.',
  deleted: 'Your account has been deleted.',
  expired: 'This link has expired or was already used.',
  error: "We couldn't reach Strata.",
};

const api = new URL(apiBase(location.href)).pathname;
const http = pulseHttp({ origin: location.origin, fetchFn: (...a) => fetch(...a), readCookie: (name) => cookieValue(document.cookie, name) });
// Read the token once, then drop it from the address bar and the history, so it is not left behind.
const hashAtLoad = location.hash;
const token = tokenFromHash(hashAtLoad);
if (hashAtLoad) history.replaceState(null, '', location.pathname + location.search);

let retry: () => void = () => show('request');

function show(view: View): void {
  for (const el of document.querySelectorAll<HTMLElement>('[data-view]')) el.hidden = el.dataset.view !== view;
  document.getElementById('status')!.textContent = STATUS[view];
  // Move focus to the heading so keyboard and screen-reader users start at the top of the new step.
  const title = document.getElementById('title')!;
  title.tabIndex = -1;
  title.focus();
}

/** POSTs JSON with the CSRF token and returns the status code, or 0 when the network failed. */
async function post(path: string, body: Record<string, string>): Promise<number> {
  return (await http.send('POST', api + path, body)).status;
}

function busy(button: HTMLButtonElement, on: boolean, label: string): void {
  button.disabled = on;
  button.setAttribute('aria-busy', String(on));
  button.textContent = label;
}

const form = document.getElementById('request-form') as HTMLFormElement;
const email = document.getElementById('email') as HTMLInputElement;
const emailError = document.getElementById('email-error')!;
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const value = email.value.trim();
  const ok = looksLikeEmail(value);
  emailError.hidden = ok;
  email.setAttribute('aria-invalid', String(!ok));
  if (!ok) {
    email.focus();
    return;
  }
  const button = form.querySelector('button')!;
  busy(button, true, 'Sending…');
  const status = await post('deletion-requests', { email: value });
  busy(button, false, 'Email me a link');
  retry = () => form.requestSubmit();
  show(afterRequest(status));
});

const confirmButton = document.getElementById('confirm-button') as HTMLButtonElement;
confirmButton.addEventListener('click', async () => {
  if (!token) return show('expired');
  busy(confirmButton, true, 'Deleting…');
  const status = await post('deletion-requests/confirm', { token });
  busy(confirmButton, false, 'Delete my account');
  retry = () => {
    show('confirm');
    confirmButton.click();
  };
  show(afterConfirm(status));
});

document.getElementById('retry-button')!.addEventListener('click', () => retry());
for (const link of document.querySelectorAll<HTMLAnchorElement>('[data-action="restart"]')) {
  link.addEventListener('click', (event) => {
    event.preventDefault();
    show('request');
    email.focus();
  });
}

// The first step is shown without moving focus, as any page load is.
const first = initialView(hashAtLoad);
for (const el of document.querySelectorAll<HTMLElement>('[data-view]')) el.hidden = el.dataset.view !== first;
document.getElementById('status')!.textContent = STATUS[first];
