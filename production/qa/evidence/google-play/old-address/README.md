# Old address carry (strata-o3f)

Moving the repo took down https://captainblackwave.github.io/Strata/. A page at that address now sends
players to https://strata.pbbgvault.com/ with their save from the old address in the fragment
(`#carry=<save code>`). The game reads it at start-up (`src/ui/logic/carry.ts`).

Checked end to end in Chromium with Playwright on 2026-12-13, before anything was deployed. Playwright served
the old address from the redirect page's files and the new site from this branch's `dist/`, so both origins
and their storage were real. `carry-check.txt` has the 17 results:

- A device with no progress on the new site takes the old save at once, with a toast
  (`a-carried-to-empty-device.png`). Opening the old address again does not offer the same save twice.
- A device with progress gets the save-code sheet with the old save in the paste box
  (`b-offered-on-device-with-progress.png`). Nothing changes until the second tap on Restore (`b-restored.png`).
- With no save on the old address it is a plain redirect, and an old deep link (`/Strata/delete-account/`)
  goes to the same page on the new site.
