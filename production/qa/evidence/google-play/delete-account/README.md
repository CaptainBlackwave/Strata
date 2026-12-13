# /delete-account/ page: evidence

Issue: strata-7hy (B1 in `production/release/google-play-plan.md`). ADR-0002 §3.

Taken 2026-12-13 (retaken after D248) from `npm run build` + `vite preview`, Chromium (Playwright), deviceScaleFactor 2,
with the Pulse API (`/api/plugins/strata-account/…`) mocked by the script, since no server runs here.

| File | Step |
|---|---|
| `01-request-412.png` | First visit: in-game route, email form, what is deleted and what stays |
| `02-invalid-email-412.png` | `sandy@` refused in the page; focus goes back to the field |
| `03-sent-412.png` | After asking for a link (202) |
| `04-request-320-150pct.png` | 320 px wide with 150% text: no sideways scroll |
| `05-confirm-412.png` | Opened from the emailed link (`#token=…`) |
| `06-deleted-412.png` | After confirming (200) |
| `07-expired-412.png` | Link expired or used (410) |
| `08-error-412.png` | Network failure, with Try again |

Checked by the same script: no page errors; both requests carry Laravel's CSRF token (`X-XSRF-TOKEN`, from the
mocked `/sanctum/csrf-cookie`), since Pulse treats this origin as first-party (D248); the token is gone from
the address bar after load; "Ask for a new link" returns to the form.

The full-page shots end the beach gradient part way down and show white below it. That comes from the
fixed background in a full-page capture: a phone scrolling the page sees the gradient fill the screen.
