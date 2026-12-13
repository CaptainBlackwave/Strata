// Issue: strata-2xi (cloud save sync). ADR-0002 §2 (background only), §4 (sync rules).
import { describe, expect, it } from 'vitest';
import type { SaveProgress } from '../../../src/core/cloud-save';
import type { AccountRecord } from '../../../src/net/account';
import { CLOUD_KEY, type CloudDownload, type CloudSave, type CloudSaveApi, type CloudUpload, codeHash } from '../../../src/net/cloud-save';
import { type SyncDeps, type SyncStatus, createCloudSync } from '../../../src/ui/logic/cloud-sync';

const ACCOUNT: AccountRecord = { v: 1, email: 'sandy@example.com', name: 'sandy', hasPassword: true };

/** A save code for tests: `STRATA1:` and the level, so progress can be read back from it. */
const code = (level: number) => `STRATA1:L${level}`;
const progressOf = (c: string): SaveProgress | null => {
  const m = /^STRATA1:L(\d+)$/.exec(c);
  return m ? { level: Number(m[1]), perfect: [], shells: [], stats: { pours: 0 } } : null;
};
const cloudAt = (revision: number, level: number): CloudSave => ({ revision, schema: 1, data: code(level), updatedAt: '2026-12-13T10:00:00Z' });

function memoryStore(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) };
}
const metaFor = (revision: number, c: string) => JSON.stringify({ v: 1, email: ACCOUNT.email, revision, hash: codeHash(c) });

/** A world for the controller: this device's save, a fake server and everything the UI would do. */
function world(opts: { level: number; meta?: string; downloads?: CloudDownload[]; uploads?: CloudUpload[]; ask?: 'local' | 'cloud'; account?: AccountRecord | null }) {
  let localCode = code(opts.level);
  const store = memoryStore(opts.meta ? { [CLOUD_KEY]: opts.meta } : {});
  const calls: string[] = [];
  const statuses: SyncStatus[] = [];
  const applied: string[] = [];
  const asked: number[] = [];
  let signedOut = 0;
  let timer: (() => void) | null = null;
  const downloads = [...(opts.downloads ?? [])];
  const uploads = [...(opts.uploads ?? [])];
  const api: CloudSaveApi = {
    async download() {
      calls.push('GET');
      return downloads.shift() ?? { kind: 'error' };
    },
    async upload(base, data) {
      calls.push(`PUT ${base} ${data}`);
      return uploads.shift() ?? { kind: 'error' };
    },
  };
  const deps: SyncDeps = {
    api,
    store,
    account: () => (opts.account === undefined ? ACCOUNT : opts.account),
    active: () => true,
    local: () => ({ code: localCode, progress: progressOf(localCode)! }),
    progressOf,
    apply: (c) => {
      applied.push(c);
      localCode = c;
      return true;
    },
    ask: async (_local, cloud) => {
      asked.push(cloud.progress.level);
      return opts.ask ?? 'local';
    },
    status: (s) => statuses.push(s),
    signedOut: () => void signedOut++,
    setTimer: (fn) => {
      timer = fn;
      return 1;
    },
    clearTimer: () => {
      timer = null;
    },
  };
  const sync = createCloudSync(deps);
  return {
    sync,
    calls,
    statuses,
    applied,
    asked,
    store,
    signedOutCount: () => signedOut,
    fireTimer: () => timer?.(),
    hasTimer: () => timer !== null,
    play: (level: number) => {
      localCode = code(level);
    },
  };
}

describe('cloud sync: a full sync (start, back to the game, sign-in)', () => {
  it('uploads this device as the first cloud save and remembers the revision', async () => {
    const w = world({ level: 5, downloads: [{ kind: 'save', save: null }], uploads: [{ kind: 'stored', save: cloudAt(1, 5) }] });
    await w.sync.sync();
    expect(w.calls).toEqual(['GET', `PUT 0 ${code(5)}`]);
    expect(JSON.parse(w.store.data.get(CLOUD_KEY)!)).toEqual({ v: 1, email: ACCOUNT.email, revision: 1, hash: codeHash(code(5)) });
    expect(w.statuses.at(-1)).toBe('synced');
  });

  it('takes the cloud save when only another device played, without asking', async () => {
    const w = world({ level: 5, meta: metaFor(3, code(5)), downloads: [{ kind: 'save', save: cloudAt(4, 2) }] });
    await w.sync.sync();
    expect(w.applied).toEqual([code(2)]);
    expect(w.calls).toEqual(['GET']);
    expect(JSON.parse(w.store.data.get(CLOUD_KEY)!).revision).toBe(4);
    expect(w.statuses.at(-1)).toBe('took-cloud');
  });

  it('first sync on a device behind the cloud takes the cloud save', async () => {
    const w = world({ level: 1, downloads: [{ kind: 'save', save: cloudAt(7, 12) }] });
    await w.sync.sync();
    expect(w.applied).toEqual([code(12)]);
  });

  it('first sync on a device ahead of the cloud uploads over it, on its revision', async () => {
    const w = world({ level: 20, downloads: [{ kind: 'save', save: cloudAt(7, 12) }], uploads: [{ kind: 'stored', save: cloudAt(8, 20) }] });
    await w.sync.sync();
    expect(w.applied).toEqual([]);
    expect(w.calls).toEqual(['GET', `PUT 7 ${code(20)}`]);
  });

  it('asks when neither save is ahead, and keeps the answer', async () => {
    const tie = world({ level: 9, meta: metaFor(3, code(8)), downloads: [{ kind: 'save', save: { ...cloudAt(4, 9), data: 'STRATA1:L09' } }], ask: 'cloud' });
    await tie.sync.sync();
    expect(tie.asked).toEqual([9]);
    expect(tie.applied).toEqual(['STRATA1:L09']);

    const keep = world({ level: 9, meta: metaFor(3, code(8)), downloads: [{ kind: 'save', save: { ...cloudAt(4, 9), data: 'STRATA1:L09' } }], uploads: [{ kind: 'stored', save: cloudAt(5, 9) }], ask: 'local' });
    await keep.sync.sync();
    expect(keep.calls).toEqual(['GET', `PUT 4 ${code(9)}`]);
  });

  it('a session that ended elsewhere forgets the sign-in and the sync record', async () => {
    const w = world({ level: 5, meta: metaFor(3, code(5)), downloads: [{ kind: 'signed-out' }] });
    await w.sync.sync();
    expect(w.signedOutCount()).toBe(1);
    expect(w.store.data.has(CLOUD_KEY)).toBe(false);
  });

  it('offline: nothing changes and the status says so', async () => {
    const w = world({ level: 5, meta: metaFor(3, code(5)), downloads: [{ kind: 'offline' }] });
    await w.sync.sync();
    expect(w.statuses.at(-1)).toBe('offline');
    expect(w.store.data.get(CLOUD_KEY)).toBe(metaFor(3, code(5)));
    expect(w.applied).toEqual([]);
  });

  it('does nothing while signed out', async () => {
    const w = world({ level: 5, account: null });
    await w.sync.sync();
    expect(w.calls).toEqual([]);
  });

  it('a sync record from another account counts as never synced', async () => {
    const other = JSON.stringify({ v: 1, email: 'other@example.com', revision: 9, hash: codeHash(code(5)) });
    const w = world({ level: 5, meta: other, downloads: [{ kind: 'save', save: cloudAt(2, 3) }], uploads: [{ kind: 'stored', save: cloudAt(3, 5) }] });
    await w.sync.sync();
    expect(w.calls).toEqual(['GET', `PUT 2 ${code(5)}`]);
  });

  it('runs one sync at a time; a request during it runs once more after', async () => {
    const w = world({ level: 5, meta: metaFor(3, code(5)), downloads: [{ kind: 'save', save: cloudAt(3, 4) }, { kind: 'save', save: cloudAt(3, 4) }] });
    await Promise.all([w.sync.sync(), w.sync.sync(), w.sync.sync()]);
    expect(w.calls).toEqual(['GET', 'GET']);
  });
});

describe('cloud sync: uploads after play', () => {
  it('a save write schedules one upload; nothing is sent before the timer', async () => {
    const w = world({ level: 5, meta: metaFor(3, code(5)), uploads: [{ kind: 'stored', save: cloudAt(4, 6) }] });
    w.play(6);
    w.sync.changed();
    w.sync.changed();
    expect(w.calls).toEqual([]);
    expect(w.hasTimer()).toBe(true);
    w.fireTimer();
    await w.sync.idle();
    expect(w.calls).toEqual([`PUT 3 ${code(6)}`]);
    expect(JSON.parse(w.store.data.get(CLOUD_KEY)!).revision).toBe(4);
  });

  it('sends nothing when the save is the one last synced', async () => {
    const w = world({ level: 5, meta: metaFor(3, code(5)) });
    await w.sync.flush();
    expect(w.calls).toEqual([]);
  });

  it('going to the background sends at once and cancels the timer', async () => {
    const w = world({ level: 5, meta: metaFor(3, code(5)), uploads: [{ kind: 'stored', save: cloudAt(4, 6) }] });
    w.play(6);
    w.sync.changed();
    await w.sync.flush();
    expect(w.calls).toEqual([`PUT 3 ${code(6)}`]);
    expect(w.hasTimer()).toBe(false);
  });

  it('a 409 with a cloud save ahead takes it; never adds the two together', async () => {
    const w = world({ level: 5, meta: metaFor(3, code(5)), uploads: [{ kind: 'conflict', save: cloudAt(6, 30) }] });
    w.play(6);
    await w.sync.flush();
    expect(w.applied).toEqual([code(30)]);
    expect(JSON.parse(w.store.data.get(CLOUD_KEY)!).revision).toBe(6);
  });

  it('a 409 with a cloud save behind uploads again on its revision', async () => {
    const w = world({ level: 5, meta: metaFor(3, code(5)), uploads: [{ kind: 'conflict', save: cloudAt(6, 2) }, { kind: 'stored', save: cloudAt(7, 6) }] });
    w.play(6);
    await w.sync.flush();
    expect(w.calls).toEqual([`PUT 3 ${code(6)}`, `PUT 6 ${code(6)}`]);
    expect(JSON.parse(w.store.data.get(CLOUD_KEY)!).revision).toBe(7);
  });

  it('stops after two conflicts in a row rather than loop', async () => {
    const w = world({ level: 5, meta: metaFor(3, code(5)), uploads: [{ kind: 'conflict', save: cloudAt(6, 2) }, { kind: 'conflict', save: cloudAt(7, 2) }, { kind: 'conflict', save: cloudAt(8, 2) }] });
    w.play(6);
    await w.sync.flush();
    expect(w.calls.length).toBe(2);
    expect(w.statuses.at(-1)).toBe('failed');
  });

  it('a save the server will not keep says so', async () => {
    const w = world({ level: 5, meta: metaFor(3, code(5)), uploads: [{ kind: 'refused' }] });
    w.play(6);
    await w.sync.flush();
    expect(w.statuses.at(-1)).toBe('too-big');
  });

  it('never syncs on the first change without a sync record: a full sync decides', async () => {
    const w = world({ level: 5, downloads: [{ kind: 'save', save: cloudAt(2, 9) }] });
    await w.sync.flush();
    expect(w.calls).toEqual(['GET']);
    expect(w.applied).toEqual([code(9)]);
  });
});
