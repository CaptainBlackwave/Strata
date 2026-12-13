/**
 * Cloud save sync (ADR-0002 §2, §4; issue strata-2xi). Background work only: the local save is always the
 * one played, and a failure is a quiet status line in Settings, never a dialog. DOM-free: the screen code
 * (`screens/cloud-sync.ts`) passes in the API, the save, the timers and the dialogs.
 *
 * - `sync()`: a full sync, used at start, when the game comes back to the front, and after sign-in. It
 *   downloads the cloud save and follows `planSync`.
 * - `changed()`: after a save write. One upload about 30 s later (`flush` sooner).
 * - `flush()`: when the game goes to the background. Uploads now if this device has played since the
 *   last sync; a 409 brings the cloud's save back and `planSync` decides with it.
 */
import type { SaveProgress } from '../../core/cloud-save';
import type { AccountRecord, AccountStore } from '../../net/account';
import { type CloudSave, type CloudSaveApi, type CloudUpload, type SyncPlan, clearCloudMeta, codeHash, planSync, readCloudMeta, writeCloudMeta } from '../../net/cloud-save';

/** How long after a save write the upload waits, so a run of levels makes one upload, not dozens. */
export const UPLOAD_DELAY_MS = 30_000;

/** At most this many uploads in one sync: a 409 retries once on the cloud's revision, never in a loop. */
const MAX_UPLOADS = 2;

/** What Settings shows. `took-cloud` also tells the player their other device's progress was loaded. */
export type SyncStatus = 'syncing' | 'synced' | 'took-cloud' | 'offline' | 'failed' | 'too-big';

/** Everything the sync needs from the game. */
export interface SyncDeps {
  api: CloudSaveApi;
  /** localStorage, for the sync record. */
  store: AccountStore | null;
  /** Who is signed in on this device, or null. */
  account(): AccountRecord | null;
  /** False while sync must not run: accounts are off, or another tab owns the save. */
  active(): boolean;
  /** This device's save, as its save code and the progress `chooseSave` compares. */
  local(): { code: string; progress: SaveProgress };
  /** The progress in a save code, or null when the game can't read it. */
  progressOf(code: string): SaveProgress | null;
  /** Replaces this device's save with a save code. False when it can't be read (nothing changes). */
  apply(code: string): boolean;
  /** Asks the player which save to keep when neither is ahead. */
  ask(local: SaveProgress, cloud: { progress: SaveProgress; updatedAt: string }): Promise<'local' | 'cloud'>;
  status(s: SyncStatus): void;
  /** The session ended elsewhere: forget this device's sign-in. */
  signedOut(): void;
  setTimer(fn: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
}

/** The sync controller. */
export interface CloudSync {
  /** A full sync: download, then upload, take the cloud save, or ask. */
  sync(): Promise<void>;
  /** A save write happened: upload in {@link UPLOAD_DELAY_MS}. */
  changed(): void;
  /** Uploads now if this device has played since the last sync (going to the background). */
  flush(): Promise<void>;
  /** Resolves when no sync is running (for tests and sign-out). */
  idle(): Promise<void>;
}

type Kind = 'full' | 'push';

/** Builds the sync controller over `deps`. Example: `createCloudSync(deps).sync()`. */
export function createCloudSync(deps: SyncDeps): CloudSync {
  let running: Promise<void> | null = null;
  let again: Kind | null = null;
  let timer: unknown = null;

  function remember(email: string, revision: number): void {
    writeCloudMeta(deps.store, { v: 1, email, revision, hash: codeHash(deps.local().code) });
  }

  /** Follows a plan; `uploads` counts the uploads made so far in this sync. */
  async function follow(email: string, plan: SyncPlan, cloud: CloudSave | null, uploads: number): Promise<void> {
    if (plan.kind === 'in-step') {
      remember(email, plan.revision);
      deps.status('synced');
      return;
    }
    if (plan.kind === 'take-cloud' && cloud) {
      if (!deps.apply(cloud.data)) return upload(email, cloud.revision, uploads);
      remember(email, cloud.revision);
      deps.status('took-cloud');
      return;
    }
    if (plan.kind === 'ask' && cloud) {
      const cloudProgress = deps.progressOf(cloud.data);
      const choice = cloudProgress ? await deps.ask(deps.local().progress, { progress: cloudProgress, updatedAt: cloud.updatedAt }) : 'local';
      return follow(email, choice === 'cloud' ? { kind: 'take-cloud' } : { kind: 'upload', base: cloud.revision }, cloud, uploads);
    }
    if (plan.kind === 'upload') return upload(email, plan.base, uploads);
  }

  async function upload(email: string, base: number, uploads: number): Promise<void> {
    if (uploads >= MAX_UPLOADS) {
      deps.status('failed');
      return;
    }
    const local = deps.local();
    const res: CloudUpload = await deps.api.upload(base, local.code);
    if (res.kind === 'stored') {
      writeCloudMeta(deps.store, { v: 1, email, revision: res.save.revision, hash: codeHash(local.code) });
      deps.status('synced');
      return;
    }
    if (res.kind === 'conflict') {
      const meta = readCloudMeta(deps.store, email);
      const plan = planSync(meta, deps.local(), res.save, res.save ? deps.progressOf(res.save.data) : null);
      return follow(email, plan, res.save, uploads + 1);
    }
    return failed(res);
  }

  function failed(res: { kind: string }): void {
    if (res.kind === 'signed-out') {
      clearCloudMeta(deps.store);
      deps.signedOut();
      return;
    }
    deps.status(res.kind === 'offline' ? 'offline' : res.kind === 'refused' ? 'too-big' : 'failed');
  }

  async function run(kind: Kind): Promise<void> {
    const account = deps.account();
    if (!account || !deps.active()) return;
    const email = account.email;
    const meta = readCloudMeta(deps.store, email);
    if (kind === 'push' && meta) {
      if (meta.hash === codeHash(deps.local().code)) return; // nothing played since the last sync
      deps.status('syncing');
      return upload(email, meta.revision, 0);
    }
    deps.status('syncing');
    const down = await deps.api.download();
    if (down.kind !== 'save') return failed(down);
    const cloud = down.save;
    const plan = planSync(meta, deps.local(), cloud, cloud ? deps.progressOf(cloud.data) : null);
    return follow(email, plan, cloud, 0);
  }

  function start(kind: Kind): Promise<void> {
    if (running) {
      again = again === 'full' || kind === 'full' ? 'full' : 'push';
      return running;
    }
    running = (async () => {
      try {
        await run(kind);
        while (again) {
          const next: Kind = again;
          again = null;
          await run(next);
        }
      } catch {
        deps.status('failed');
      } finally {
        running = null;
      }
      // A request that came in after the loop's last check runs now rather than being lost.
      if (again) {
        const next: Kind = again;
        again = null;
        await start(next);
      }
    })();
    return running;
  }

  function cancelTimer(): void {
    if (timer !== null) deps.clearTimer(timer);
    timer = null;
  }

  return {
    sync: () => start('full'),
    changed() {
      if (timer !== null || !deps.account()) return;
      timer = deps.setTimer(() => {
        timer = null;
        void start('push');
      }, UPLOAD_DELAY_MS);
    },
    flush() {
      cancelTimer();
      return start('push');
    },
    idle: () => running ?? Promise.resolve(),
  };
}
