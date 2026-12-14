# Store listing drafts for Google Play

Issue: strata-kne. These are drafts for the owner to review. Nothing here is uploaded to the Play Console yet.

## Files

- `listing.md`: app name, short description (with two alternatives), full description, category, tags, contact, with character counts.
- `screenshots/`: six phone screenshots, 1080x1920 PNG, in this order: `01-home.png`, `02-board.png`, `03-win.png`, `04-map.png`, `05-scenes.png`, `06-settings.png` (Settings with the "Works offline" note).
- `feature-graphic.png`: 1024x500 feature graphic. Its source is `feature-graphic.html`, built from the game's own colours and jars.
- `capture-screenshots.cjs`: takes the six screenshots from a local build of the game.
- `render-feature-graphic.cjs`: renders `feature-graphic.html` to `feature-graphic.png`.
- The store icon is `public/icon-512.png` at the repo root (512x512 PNG). It is not copied here.

## Regenerate

From the repo root:

```
npm ci
npm run build
node production/release/store-listing/capture-screenshots.cjs          # all screenshots
node production/release/store-listing/capture-screenshots.cjs 03-win   # one screenshot
node production/release/store-listing/render-feature-graphic.cjs
```

Both scripts use Playwright. They load it from `PLAYWRIGHT_PATH` if set, otherwise from the studio machine's copy at `/home/workstation/code/pulse-engine/frontend/node_modules/playwright`. The screenshot script serves `dist/` on a local port, seeds a mid-game save (level 58, 3000 coins) and fixes the clock to 14 October 2026 so no seasonal decorations show. It buys hints with the seeded coins to play the level through, so coin counts on the board and win screens are lower than the seed.

## Notes for the owner

- The scenes screenshot shows scene prices in coins. Coins are earned in play and cannot be bought, so it matches the policy answers.
- The win card shows a "New badge" row because the seeded save has no badges yet. Reseed with badges in `SAVE` if you would rather not show it.
