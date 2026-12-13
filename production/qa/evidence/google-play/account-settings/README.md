# Settings > Account: evidence

Issue: strata-f4a. ADR-0002 §3 (amended by D248: Pulse cookie session plus CSRF token). Google Play requires
deletion inside the app as well as on the web.

Taken 2026-12-13 from `npm run build` + `vite preview`, Chromium (Playwright), deviceScaleFactor 2, with Pulse
mocked by the scripts (`/sanctum/csrf-cookie` sets `XSRF-TOKEN`; `/api/v1/*` and the strata-account plugin answer
per scenario). Sign-in is off in the shipped config (`accounts.enabled`), so 11-22 use a local build with
`?accounts=1`; 01-10 seed a signed-in record instead.

| File | Step |
|---|---|
| `01-settings-no-account-412.png` | No account on the device: no Account row (the game as it ships today) |
| `02-settings-account-412.png` | Signed in: Account, the email, and Delete account |
| `03-confirm-google-412.png` | Confirm, Google account (no password); focus starts on Keep my account |
| `04-deleted-412.png` | After a 200: Account deleted, with OK |
| `05-confirm-password-empty-412.png` | Email account: Delete with an empty password is caught in the game |
| `06-wrong-password-412.png` | 422: wrong password; the field is focused and selected |
| `07-offline-412.png` | Network failure: nothing deleted, the account kept |
| `08-signed-out-412.png` | 401: the device's sign-in is forgotten and the player is sent to the web page |
| `09-settings-account-320-150pct.png` | 320 px wide with 150% text |
| `10-confirm-320-150pct.png` | The dialog at 320 px with 150% text: buttons stack, no sideways scroll |
| `11-settings-signed-out-412.png` | Signed out, sign-in offered: Continue with Google, Use email |
| `12-email-sign-in-412.png` | The email sheet, focus in Email |
| `13-email-wrong-412.png` | 422 wrong credentials: the password is focused and selected |
| `14-signed-in-412.png` | Signed in: Sign out and Delete account, focus on Sign out |
| `15-signed-out-412.png` | After Sign out (an offline try first kept the sign-in and said so) |
| `16-create-412.png` | Create an account: the username starts from the profile name |
| `17-create-email-taken-412.png` | 422 from the server: the email box is marked and focused |
| `18-login-pick-name-412.png` | `/login` after Google, new player: pick a username |
| `19-login-name-taken-412.png` | The username is taken; the next one signs in and returns to the game |
| `20-login-error-412.png` | `/login?oauth_error=account_exists` |
| `21-settings-signed-out-320-150pct.png` | Signed out at 320 px with 150% text |
| `22-create-320-150pct.png` | Create an account at 320 px with 150% text: no sideways scroll |
| `23-forgot-sent-412.png` | Forgot password? sends the reset email; the answer never says whether the email has an account |
| `24-reset-form-412.png` | `/reset-password` from the email link: new password, 8 characters minimum |
| `25-reset-done-412.png` | After a 200: Password changed, with Back to Strata |

Checked by the same scripts: no page errors; every write carries `X-XSRF-TOKEN` and no `Authorization` header; the
delete request sends `{"confirm":"DELETE"}` (plus the password for email accounts); after a delete, `strata.account.v1` is gone and
`strata.save.v2` is still there; the Account row hides; Escape closes the dialog and focus returns to
Delete account; after failures the sign-in is kept.

Also checked: Google start sends the browser to the URL Pulse gives; `/login?oauth_success=1` reads the account and
returns to the game; a session that ended elsewhere (401 from `/api/v1/user`) clears the record when Settings opens;
Escape closes the email sheet.

`/reset-password` also checked: too short is caught on the page; a 422 shows the server's message; a 400 says the
link expired; the token and email are cleared from the address bar on load.
