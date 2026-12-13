# Privacy policy: evidence

Issue: strata-tno. ADR-0002 §6. Plan step A6.

Taken 2026-12-13 from `npm run build`, served by a small static server that maps `/privacy` to
`privacy/index.html` the way `public/.htaccess` does, with Pulse unreachable. Chromium (Playwright),
deviceScaleFactor 2. The 320 px shots set the root font size to 150%.

| File | What it shows |
|---|---|
| `01-privacy-top-412.png` | `/privacy` at 412 px: who runs Strata and the short version |
| `02-privacy-full-412.png` | The whole page at 412 px |
| `03-privacy-full-320-150pct.png` | The whole page at 320 px with 150% text: no sideways scroll (the deletion link wraps) |
| `04-settings-link-412.png` | Settings: the Privacy policy link under the buttons, shown with or without the Account row |
| `05-settings-link-focus-412.png` | The link reached with Tab: the focus ring, and a 44 px touch target |

Checked by the same script: no page errors, `scrollWidth` equals the viewport at both sizes, and the link opens
`/privacy` in a new tab so the board in play is kept. The layout guard (48 screens) found no overflow.
