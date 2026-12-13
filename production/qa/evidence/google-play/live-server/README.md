# Settings > Account and cloud save on the live server (strata-7hy)

Taken 2026-12-13 against the real Pulse install for `strata.pbbgvault.com` on the Enhance server, before DNS
pointed at it (the browser was sent to the server's address directly). The game was the build of `4e77d55`,
opened with `?accounts=1`, at 412 px wide. Two browser profiles stand for two devices. The test account was
created for the check and deleted by it.

| Shot | What it shows |
|---|---|
| `01-a-created-and-synced.png` | Device A (level 9) creates an account; its progress is uploaded as revision 1 |
| `02-b-signed-in-progress-loaded.png` | Device B (level 3) signs in and takes the account's progress (level 9, 120 coins): "Progress from your account loaded" |
| `03-b-delete-confirm.png` | Device B asks to delete the account, with the password |
| `04-b-deleted.png` | The account is deleted; Settings offers sign-in again |
| `05-a-signed-out.png` | Device A finds itself signed out on its next visit |

The same flows passed over plain HTTP calls with two cookie jars, 16 of 16 checks: sign-up, sign-in on a second
device, upload and download, a stale upload refused with 409 carrying the newer save, deletion refused without
the typed confirmation, deletion, and the other device signed out with its sign-in refused.

That check found that every plugin route shared one throttle counter per player, so five syncs used up the
five-a-minute deletion limit (429). Fixed in `strata-backend` 1.0.1 with a regression test.

## On the public address, switched on

After the owner added the DNS record, both checks ran again through `https://strata.pbbgvault.com` and
Cloudflare: 16 of 16 HTTP checks, and the two-browser check in the game build of `0fc5d59` (accounts switched
on, opened without `?accounts=1`). Both passed, and their test accounts were deleted (the server then held only
the admin account and no cloud saves). One earlier run of the browser check stopped on a network change on the
test computer; its account was deleted by hand and the run repeated.
