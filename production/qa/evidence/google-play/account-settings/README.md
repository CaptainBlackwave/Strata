# Settings > Account > Delete account: evidence

Issue: strata-f4a (the delete part). ADR-0002 §3. Google Play requires deletion inside the app as well as on the web.

Taken 2026-12-13 from `npm run build` + `vite preview`, Chromium (Playwright), deviceScaleFactor 2. There is no
sign-in yet, so each run seeds `strata.account.v1` in localStorage, and the Pulse endpoint
(`DELETE /api/plugins/strata-account/account`) is mocked by the script.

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

Checked by the same script: no page errors; the request carries the bearer token and `{"confirm":"DELETE"}`
(plus the password for email accounts) and no cookies; after a delete, `strata.account.v1` is gone and
`strata.save.v2` is still there; the Account row hides; Escape closes the dialog and focus returns to
Delete account; after failures the sign-in is kept.
