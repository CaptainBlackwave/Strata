# ADR-0002: Pulse Engine as a headless backend, and cosmetic packs through Google Play Billing

**Status:** Accepted (owner sign-off 2026-12-13; decisions D245–D248, D249).
**Amends:** `design/game-brief.md` (pillar 3, the anti-pillars and out-of-scope lines) and `platform.online` in `project.yaml` once the first online feature ships.

## Context
Strata is a static, offline-first web game (Vite build, service worker, one `localStorage` save document,
`strata.save.v2`). It has never had a server, accounts or anything for sale. The owner now wants to:

1. ship Strata on **Google Play**;
2. make money from **cosmetic packs** only (D245);
3. offer **optional accounts with cloud save** (D246);
4. use **Pulse Engine** (`LFStudio-x-Blackwave-Studios/pulse-engine`, Laravel and Vue) as the backend, in
   its headless mode: the game keeps its own UI and calls Pulse's REST and WebSocket API, with no Pulse player
   shell. This is the "Standalone Native Shell" pattern The Hustle and Idle of the Damned already use.

What Pulse already provides, from reading `pulse-engine` at `f9efbd3` (2026-12-12):
- accounts, registration and login (`AuthController`), Sanctum API tokens;
- Google, Discord, GitHub and Facebook sign-in through Socialite (`/api/v1/oauth/{provider}/…`);
- an economy ledger, idempotent money requests, one-time reward claims, Reverb WebSockets;
- one install per game, on its own `*.pbbgvault.com` subdomain, with a plugin whitelist per instance.

What Pulse does **not** have yet:
- no Google Play purchase verification (the only payment plugin is Stripe);
- no guest or anonymous accounts;
- no self-serve account deletion route (Google Play requires one for any app that creates accounts).

## Decision

### 1. Hosting: one origin
Strata gets its own Pulse instance at **`strata.pbbgvault.com`**. Nginx serves the Strata static build at `/`
and routes `/api/` and `/sanctum/` (and the Reverb socket, if used) to Laravel. One origin means:
- no CORS setup. Sanctum treats the origin as first-party, so the game signs in with Pulse's cookie session
  and sends Laravel's CSRF token on every write (amended 2026-12-13, D248: Pulse gives browsers sessions,
  never bearer tokens);
- `/.well-known/assetlinks.json` for the Trusted Web Activity lives at the origin root (section 5);
- GitHub Pages stays as a mirror for now and gets no shop or sign-in.

### 2. Offline-first stays the rule
- Every part of the game works with no account and no network. The local save is always the save that is played.
- Network calls are background work: a failure is a quiet "Couldn't sync, will try again" in Settings, never a
  blocking dialog.
- `src/core/` stays DOM-free and server-free. The client for Pulse lives in `src/net/` (new), behind an
  interface injected into the UI, so tests use a fake and never the network.

### 3. Accounts (optional)
- Sign-in from Settings → Account: **Sign in with Google** (Pulse's Socialite Google provider) and email with a
  password as the fallback. The sign-in is Pulse's cookie session (D248). `localStorage` keeps only who is signed
  in (`strata.account.v1`: email, username, whether the account has a password), for Settings to show offline,
  separate from the save. Google sign-in returns to `/login`, a static page that finishes it (a new player picks
  a username) and goes back to the game. Two-step sign-in accounts are not offered in the game.
- No sign-in prompt on first run, at the win card or before buying. One gentle mention after the tutorial, and the
  Settings row.
- **Account deletion** (Play policy): a "Delete account" row in Settings and a web page at
  `strata.pbbgvault.com/delete-account`, both calling a new Pulse endpoint that deletes the account, its cloud
  save and its entitlement links. Purchases stay with the player's Google account and are restored by Play.
- Copies in the server's database backups are gone within **30 days** of a deletion (the backups' retention;
  owner, 2026-12-13, D249). The deletion page, the privacy policy and the Data safety form say so.

### 4. Cloud save
- The whole `strata.save.v2` document is the unit of sync, sent as its save code (`exportSave`: `STRATA1:` and
  base64 JSON, amended 2026-12-13, D250). The server stores it with a `revision` number, the code's version
  (`schema`, 1) and `updated_at`. It is opaque to Pulse, and as base64 Laravel's input trimming cannot change it;
  Strata repairs it field by field with `importSave` on download.
- **Upload:** after a save write, debounced (30 s), on `visibilitychange` to hidden, and on sign-in. Each upload
  sends the revision it was based on; the server refuses a stale revision (HTTP 409) and returns the newer save.
- **Download:** a full sync at start, when the game comes back to the front, and after sign-in. This device keeps
  `strata.cloud.v1` (the account's email, the last synced revision and a hash of the code then), so it can tell
  who changed: only this device → upload; only the cloud (another device played) → take the cloud's save without
  comparing; both, or never synced with this account → the conflict rule below (`planSync` in `src/net/cloud-save.ts`).
- **Conflicts** (a 409, or a first sign-in on a device with progress): a pure function in `src/core/`
  (`chooseSave(local, cloud)`) picks the save with more progress, compared in order: highest `level`, then cleared
  Perfect count, then owned shells, then lifetime pours. If neither is ahead on any of these, the player picks
  "This device" or "Your account" (each with its level; the account's also with its date). Escape keeps this device's.
- **Never merge wallets.** Coins and booster charges come only from the chosen save, so two devices can never add
  their coins together. Owned cosmetics come from entitlements (section 5), not from the save, so the losing save
  loses no bought pack.
- New Pulse plugin: **`strata-cloud-save`** (one table, `strata_cloud_saves`: `user_id`, `revision`, `schema`,
  `data`, `updated_at`, cascading on the user; `GET` and `PUT /api/plugins/strata-cloud-save/save`, the path Pulse
  gives plugin routes; save code capped at 256 KB). Built in `LFStudio-x-Blackwave-Studios/strata-backend`.
- Failures stay quiet (§2): one line under the account in Settings ("Couldn't sync. Will try again."). A save
  loaded from the account also shows a toast.

### 5. Packaging and purchases
- **Trusted Web Activity** built with Bubblewrap, package id `com.pbbgvault.strata` (final id to confirm before
  the first upload: it can never change). Play App Signing on; the upload key and its SHA-256 go into
  `assetlinks.json`.
- **Billing:** Chrome's Digital Goods API plus the Payment Request API (`https://play.google.com/billing`),
  with Bubblewrap's Play Billing feature on. Packs are **one-time, non-consumable** in-app products, one product id
  per pack (`pack_<name>`) plus `pack_everything`.
- **Buying needs no Strata account.** The client calls `listPurchases()` on every start to restore owned packs on
  that Google account, offline-tolerant (a cached copy in `strata.entitlements.v1`).
- **Every purchase is verified by the server** before it is acknowledged: the client posts the purchase token to
  a new Pulse plugin, **`play-billing`**, which checks it with the Google Play Developer API
  (`purchases.products.get`), acknowledges it, and records it. Signed in, the entitlement is linked to the account
  so the packs also show on the web. Signed out, it is recorded against the token only. Unacknowledged purchases are
  refunded by Google after 3 days, so acknowledgement is server-side and retried.
- **Refunds and revocations:** Real-time Developer Notifications (Cloud Pub/Sub push to `play-billing`) and the
  Voided Purchases API mark an entitlement revoked. The client drops a revoked pack at its next check; it never
  touches the player's save or earned items.
- **The web build sells nothing.** In a browser without the Digital Goods API the shop shows owned packs only.

### 6. Privacy and policy
- Data held: an email or Google id, the cloud save, purchase tokens and order ids. No analytics, ads ids or
  location. The privacy policy and the Play Data safety form state exactly this.
- Target audience is declared as 13+ (not "designed for children"), so the Families policy does not apply to the
  sign-in or the shop. Revisit if the audience changes.

## Consequences
- Strata now has a server to run: hosting, backups, uptime and Laravel updates on the `pbbgvault.com` stack.
- Three Pulse pieces must be built first: `play-billing`, `strata-cloud-save`, and self-serve account deletion
  (the last is useful to every Pulse game).
- A paid pack is a promise: it must keep working, so pack ids and cosmetic ids are never renamed or removed.
- The service worker must never cache `/api/` responses.
- Tests: `chooseSave` and the entitlement merge are pure and unit-tested; `src/net/` is tested against a fake
  server; the purchase flow is checked on a real device in a Play closed test (the Digital Goods API does not run
  in desktop Chromium).
- `project.yaml` `platform.online` becomes `true` when the first online feature ships.

## ADR Dependencies
- **ADR-0001** (GPU board): unaffected. Paid packs may include GPU-board looks, so each pack's cosmetics need both a
  DOM and a canvas version, as ADR-0001 already requires.
- **Pulse Engine 1.1.x** (external): the `play-billing` and `strata-cloud-save` plugins and account deletion must
  land in Pulse before the shop and sign-in ship in Strata.

## Engine Compatibility
- Web stack as pinned in `docs/engine-reference/web/VERSION.md`: `fetch`, `localStorage`, `visibilitychange`.
  No new runtime dependency in Strata.
- The Digital Goods API and the Payment Request API with `https://play.google.com/billing` run only inside a
  Trusted Web Activity launched from the Play-installed app in Chrome on Android. Feature-detect both
  (`'getDigitalGoodsService' in window`), and hide the buy buttons when they are missing.
- Bubblewrap (Node CLI) builds the Android App Bundle. The bundle must target the Android API level Google Play
  currently requires (Android 16, API 36, at the time of writing).

## GDD Requirements Addressed
- `design/game-brief.md` pillar 3 and anti-pillars, as amended by D245 and D246.
- `design/gdd/player-profile.md`, `design/gdd/scenes.md` and the jar styles: paid packs are new owned cosmetics
  beside the earned ones; earned cosmetics are never sold.
- Progress save (brief MVP item 6): extended with optional cloud save; local play is unchanged.

## Alternatives rejected
- **Capacitor wrapper:** a mainstream billing plugin, but every update becomes a store submission and a second build
  pipeline. Kept as the fallback if the Digital Goods API proves unreliable in the closed test.
- **Purchase checks in the client only:** easy to fake, and acknowledgement from the client alone cannot be trusted.
- **A third-party purchase service (for example RevenueCat):** another vendor and monthly fees once revenue grows, when
  Pulse already holds the accounts.
- **Merging two saves field by field:** risks duplicating coins and is hard to explain; "more progress wins" is simple
  and safe.
