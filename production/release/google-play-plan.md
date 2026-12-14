# Google Play launch plan

**Owner decisions:** D245 (cosmetic packs), D246 (optional accounts with cloud save on Pulse), D247 (Trusted Web
Activity on `strata.pbbgvault.com`). Architecture: `docs/architecture/adr-0002-pulse-backend-and-play-billing.md`.
**Written:** 2026-12-12. Google's rules change often: re-check every item marked *(check)* in the Play Console
before relying on it.

## The two tracks

The slowest step is Google's own wait: a new **personal** developer account must keep **at least 12 testers opted in
to a closed test for 14 days in a row** before it can apply for production *(check)*. So the plan runs two tracks:

- **Track A, store:** put the *current free game* (no sign-in, no shop) into a closed test as soon as possible to
  start the 14-day clock.
- **Track B, features:** build accounts, cloud save and the shop on Pulse while the testers play. Ship them to the
  same closed test as updates, then go to production.

| Week | Track A (store) | Track B (features) |
|---|---|---|
| 1 | Play Console account, identity check; host Strata on `strata.pbbgvault.com`; Bubblewrap build; closed test live; recruit 12+ testers | Pulse: account-deletion endpoint; `strata-cloud-save` plugin |
| 2 | Testers playing (day 1–7); store listing and screenshots; privacy policy; Data safety; content rating | Strata: `src/net/` client, Settings → Account, sign-in, delete account; `chooseSave` with tests |
| 3 | Testers playing (day 8–14); payments profile; in-app products created | Pulse: `play-billing` plugin (verify, acknowledge, notifications); Strata: shop UI, Digital Goods flow; pack art |
| 4 | Apply for production; staged rollout 10% → 50% → 100% | Real-device purchase test in the closed test (buy, restore, refund) |

Organisation accounts are reported to be exempt from the 12-tester rule *(check)*, but they need a D-U-N-S number
and the account type cannot be changed later.

## Track A: step by step

### A1. Google Play developer account
- [ ] Create the account at play.google.com/console: one-time US$25 fee, identity verification (government ID).
- [ ] Decide personal or organisation (see above). Use a studio email, not a private one.
- [ ] Contact details shown on the store page: a support email and a website (`https://strata.pbbgvault.com`).

### A2. Host Strata on its own origin
- [ ] DNS: `strata.pbbgvault.com` on the existing `pbbgvault.com` stack, HTTPS.
- [ ] Nginx: serve `dist/` at `/`; later route `/api/` to the Strata Pulse instance (ADR-0002 §1).
- [ ] Deploy job: build on push to `main` (as `deploy-pages.yml` does today) and upload `dist/` to the server.
- [ ] Check the web app manifest and service worker work from the new origin (`start_url` and `scope` are relative
      already).

### A3. Trusted Web Activity build
- [ ] Choose the package id **once**: proposed `com.pbbgvault.strata`. It can never change after the first upload.
- [ ] `npx @bubblewrap/cli init --manifest https://strata.pbbgvault.com/manifest.webmanifest`, then
      `bubblewrap build` to produce `app-release-bundle.aab`. Keep the generated Android project in `android/`.
- [ ] Target the API level Google currently requires (Android 16, API 36 at the time of writing) *(check)*.
- [ ] Upload key: generate it, store it and its password outside the repo (password manager plus an offline backup).
      Turn on **Play App Signing**.
- [ ] `/.well-known/assetlinks.json` on `strata.pbbgvault.com` with the package id and the SHA-256 fingerprints of
      **both** the upload key and Play's app-signing key (the second is in Play Console → App integrity).
- [ ] Check on a phone: the app opens with no browser address bar (if a bar shows, the asset link is wrong).
- [ ] Turn on Play Billing in Bubblewrap's config before the shop build (ADR-0002 §5).

### A4. Closed test
- [ ] Play Console → Testing → Closed testing: create a track, add testers by email list or Google Group.
- [ ] Upload the `.aab`, write release notes, send for review.
- [ ] Recruit **at least 12 testers, aiming for 15–20** so drop-outs don't reset the 14 days. Ask them to stay opted
      in and actually play; Google asks about tester engagement when you apply.
- [ ] Keep a log: date started, testers opted in each day, feedback received (`production/release/closed-test-log.md`).

### A5. Store listing
- [ ] App name: Strata (up to 30 characters). Short description (up to 80). Full description (up to 4000).
- [ ] Icon 512×512 PNG (`public/icon-512.png`), feature graphic 1024×500, at least 2 phone screenshots
      (Playwright, 1080×1920 or similar, at `deviceScaleFactor: 2`), optionally 7-inch and 10-inch tablet shots.
- [ ] Category: Games → Puzzle. Tags: sort, relaxing, offline.
- [ ] "Contains in-app purchases": yes, once the shop ships. "Contains ads": **no**.

### A6. Policy forms
The answers for each form are in `play-policy-answers.md`, kept in step with the privacy policy (strata-tno).

- [ ] **Privacy policy** at `https://strata.pbbgvault.com/privacy`: what is stored (email or Google id, cloud save,
      purchase records), why, for how long, how to delete it. No analytics, no ads, no location.
- [ ] **Data safety form:** matches the privacy policy exactly. Data encrypted in transit: yes. Deletion: yes, in the
      app and at `/delete-account`.
- [ ] **Account deletion URL** (required because the app creates accounts): `https://strata.pbbgvault.com/delete-account`.
- [ ] **Content rating** (IARC questionnaire): no violence, no user chat, digital purchases: yes.
- [ ] **Target audience:** 13+ (ADR-0002 §6). Not "designed for children".
- [ ] **App access:** sign-in is optional, so reviewers need no test account.
- [ ] **News app / government / financial features:** no.

### A7. Payments
- [ ] Payments profile (Play Console → Monetisation setup): legal name, address, bank account, tax forms.
- [ ] Google's service fee is 15% of the first US$1M of earnings each year when enrolled in the 15% tier *(check)*.
- [ ] Create the in-app products (one-time, non-consumable): `pack_<name>` for each pack and `pack_everything`.
      Product ids can never be reused, so name them carefully. Set prices; Play converts to local prices.
- [ ] Add license testers (Play Console → Settings → License testing) so test purchases are free.

### A8. Production
- [ ] After 14 days with 12+ testers: apply for production access and answer the questionnaire.
- [ ] Staged rollout: 10%, then 50%, then 100%, watching Android vitals (crashes, ANRs) at each step.

## Track B: features (details in ADR-0002)

| Step | Where | What |
|---|---|---|
| B1 | Pulse | Self-serve account deletion: endpoint plus a web page. Useful to every Pulse game |
| B2 | Pulse | `strata-cloud-save` plugin: `GET` and `PUT /api/v1/strata/save`, revision check, 256 KB cap |
| B3 | Pulse | `play-billing` plugin: verify the token with the Play Developer API, acknowledge, store the entitlement, Real-time Developer Notifications, voided purchases |
| B4 | Strata | `src/net/` Pulse client behind an injected interface, with a fake for tests |
| B5 | Strata | Settings → Account: sign in with Google or email, sign out, delete account |
| B6 | Strata | `chooseSave(local, cloud)` in `src/core/`, unit-tested first; sync on change, hide and sign-in |
| B7 | Strata | Shop: pack cards, Digital Goods API buy and restore, owned packs merged into the cosmetics lists |
| B8 | Art | 3 packs plus the bundle: glass, caps and a scene each, with DOM and GPU versions (ADR-0001) |
| B9 | QA | On a real Android phone in the closed test: buy, restart, restore, refund, offline start, sign in on a second device |

## Google Cloud setup for `play-billing`
- [ ] A Google Cloud project linked to the Play Console (Play Console → Setup → API access).
- [ ] A service account with access to the app's financial data and orders; its JSON key goes to the Pulse
      server's secrets, **never** into either repository.
- [ ] Cloud Pub/Sub topic for Real-time Developer Notifications, with a push subscription to the Pulse endpoint;
      the topic name goes into Play Console → Monetisation setup.

## Risks
- **The 14-day clock resets** if testers drop below 12. Recruit extra, and check the count every few days.
- **The Digital Goods API** is less common than native billing. If buying or restoring fails in the closed test,
  fall back to Capacitor with a billing plugin (ADR-0002, alternatives).
- **The asset link** must list both signing keys, or the app shows a browser bar.
- **The upload key** is unrecoverable if lost (Play can reset it, slowly). Back it up on day 1.
- **Server uptime** now matters for sign-in and buying, but not for play: the game must keep working with the
  server down. Test that explicitly.

Sources: Play Console Help on testing requirements for new personal accounts
(support.google.com/googleplay/android-developer/answer/14151465) and on target API levels
(support.google.com/googleplay/android-developer/answer/11926878), read 2026-12-12.
