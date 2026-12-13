# Cloud save (ADR-0002 §4, strata-2xi, D250)

Taken 2026-12-13 from a production build (`npm run build`, `vite preview`, `?accounts=1`) in Chromium, 412 px wide
unless named, with Pulse played by a fake server in the test script that keeps the `strata-cloud-save` plugin's
revision rules (an upload on any revision but the cloud's gets 409 and the cloud's save).

| File | Shows |
|---|---|
| `01-synced-412.png` | First sync, cloud empty: this device uploaded as revision 1; Settings says "Progress saved to your account." |
| `02-cloud-loaded-412.png` | A device at level 1 signs in where the account is at level 23: the account's save is loaded (340 coins, not added to the device's 5), with a toast |
| `03-settings-after-load-412.png` | Settings after that load |
| `04-choose-412.png` | Both saves at level 15 with the same progress: the player picks; focus starts on This device |
| `05-choose-320-150pct.png` | The same at 320 px with 150% text: labels wrap, no sideways scroll |
| `06-offline-412.png` | Offline: "Couldn't sync. Will try again." and nothing changed |

Checked by the same script, with no page errors:
- every upload carries `X-XSRF-TOKEN`;
- picking "Your account" takes its coins (999) instead of this device's (50): wallets are never added together;
- Escape keeps this device's save and uploads it on the cloud's revision;
- a settings change, then the game going to the background, uploads on the last revision;
- when another device uploaded meanwhile, the next upload gets 409 and, being behind, this device takes the
  cloud's save (level 9 → 31);
- signing in with email syncs at once; signing out forgets `strata.cloud.v1` and hides the line.
