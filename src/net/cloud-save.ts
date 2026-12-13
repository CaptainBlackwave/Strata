/**
 * The player's cloud save on Pulse (ADR-0002 §4, strata-backend's `strata-cloud-save` plugin). The cloud
 * keeps the game's save code (`exportSave`: `STRATA1:` and base64 JSON) with a revision number; an upload
 * names the revision it was based on, and the server refuses any other with a 409 and its own save.
 * DOM-free: the HTTP client and storage are passed in. Deciding which save wins is `planSync` here and
 * `chooseSave` in `src/core/cloud-save.ts`; applying it is `src/ui/cloud-sync.ts`.
 */
import { type SaveProgress, chooseSave } from '../core/cloud-save';
import type { AccountStore } from './account';
import type { PulseHttp } from './pulse';

/** The plugin's route. */
const SAVE_PATH = '/api/plugins/strata-cloud-save/save';

/** The save code's format version (`STRATA1:`), sent as `schema`. */
export const SAVE_SCHEMA = 1;

/** The localStorage key of this device's sync record, kept apart from the save and the account record. */
export const CLOUD_KEY = 'strata.cloud.v1';

/** A cloud save as the server keeps it. */
export interface CloudSave {
  revision: number;
  schema: number;
  /** The save code. */
  data: string;
  /** When it was uploaded (ISO 8601), or '' if the server sent none. */
  updatedAt: string;
}

/** What this device knows about the last sync with one account's cloud save. */
export interface CloudMeta {
  v: 1;
  /** The account it belongs to: another account starts again from nothing. */
  email: string;
  /** The cloud revision this device last stored or took. */
  revision: number;
  /** `codeHash` of the save code at that sync, to tell whether this device has played since. */
  hash: string;
}

export type CloudDownload = { kind: 'save'; save: CloudSave | null } | { kind: 'signed-out' } | { kind: 'busy' } | { kind: 'offline' } | { kind: 'error' };

export type CloudUpload =
  | { kind: 'stored'; save: CloudSave }
  | { kind: 'conflict'; save: CloudSave | null }
  | { kind: 'refused' }
  | { kind: 'signed-out' }
  | { kind: 'busy' }
  | { kind: 'offline' }
  | { kind: 'error' };

/** Calls to the cloud save plugin. */
export interface CloudSaveApi {
  /** The account's cloud save, or null when it has none. */
  download(): Promise<CloudDownload>;
  /** Stores `code` as the revision after `base`. A conflict carries the cloud's save. */
  upload(base: number, code: string): Promise<CloudUpload>;
}

/** The server's `{revision, schema, data, updated_at}`, or null when anything is missing or the wrong type. */
function saveOf(raw: unknown): CloudSave | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const s = raw as Record<string, unknown>;
  if (!Number.isInteger(s.revision) || (s.revision as number) < 1) return null;
  if (!Number.isInteger(s.schema) || typeof s.data !== 'string') return null;
  return { revision: s.revision as number, schema: s.schema as number, data: s.data, updatedAt: typeof s.updated_at === 'string' ? s.updated_at : '' };
}

/** The failure kinds shared by both calls. */
function failure(status: number): { kind: 'signed-out' } | { kind: 'busy' } | { kind: 'offline' } | { kind: 'error' } {
  if (status === 401 || status === 419) return { kind: 'signed-out' };
  if (status === 429) return { kind: 'busy' };
  if (status === 0) return { kind: 'offline' };
  return { kind: 'error' };
}

/** The cloud save API over `http` (Pulse on this origin). */
export function cloudSaveApi(http: PulseHttp): CloudSaveApi {
  const saveIn = (body: unknown) => saveOf((body as { save?: unknown } | null)?.save);
  return {
    async download() {
      const res = await http.send('GET', SAVE_PATH);
      return res.status === 200 ? { kind: 'save', save: saveIn(res.body) } : failure(res.status);
    },
    async upload(base, code) {
      const res = await http.send('PUT', SAVE_PATH, { base_revision: base, schema: SAVE_SCHEMA, data: code });
      if (res.status === 200) {
        const save = saveIn(res.body);
        return save ? { kind: 'stored', save } : { kind: 'error' };
      }
      if (res.status === 409) return { kind: 'conflict', save: saveIn(res.body) };
      if (res.status === 422) return { kind: 'refused' };
      return failure(res.status);
    },
  };
}

/** This device's sync record for the account `email`, or null when there is none for it. */
export function readCloudMeta(store: AccountStore | null, email: string): CloudMeta | null {
  try {
    const raw = store?.getItem(CLOUD_KEY);
    if (!raw) return null;
    const m = JSON.parse(raw) as Record<string, unknown> | null;
    if (typeof m !== 'object' || m === null) return null;
    if (m.v !== 1 || m.email !== email || !Number.isInteger(m.revision) || (m.revision as number) < 0 || typeof m.hash !== 'string') return null;
    return { v: 1, email, revision: m.revision as number, hash: m.hash };
  } catch {
    return null;
  }
}

/** Keeps the sync record. A blocked storage keeps nothing: the next sync compares progress instead. */
export function writeCloudMeta(store: AccountStore | null, meta: CloudMeta): void {
  try {
    store?.setItem(CLOUD_KEY, JSON.stringify(meta));
  } catch {
    // Storage blocked or full.
  }
}

/** Forgets the sync record (sign-out, account deleted). */
export function clearCloudMeta(store: AccountStore | null): void {
  try {
    store?.removeItem(CLOUD_KEY);
  } catch {
    // Storage blocked: nothing stored.
  }
}

/** A short FNV-1a hash of a save code, as 8 hex digits: enough to tell "changed since the last sync". */
export function codeHash(code: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < code.length; i++) {
    h ^= code.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** What a sync should do next. */
export type SyncPlan =
  | { kind: 'upload'; base: number }
  | { kind: 'take-cloud' }
  | { kind: 'ask' }
  /** Nothing to send or take: just remember `revision`. */
  | { kind: 'in-step'; revision: number };

/**
 * Decides a sync from this device's save, the cloud's and the last sync record (ADR-0002 §4):
 * - no cloud save: upload as the first one;
 * - only this device changed since the last sync: upload on the cloud's revision;
 * - only the cloud changed (another device played): take it;
 * - both changed, or this device never synced with this account: `chooseSave` picks by progress, or asks.
 * `cloudProgress` is null when the cloud's save can't be read; this device's save then replaces it.
 * Example: `planSync(null, {code, progress}, null, null)` is `{kind: 'upload', base: 0}`.
 */
export function planSync(meta: CloudMeta | null, local: { code: string; progress: SaveProgress }, cloud: CloudSave | null, cloudProgress: SaveProgress | null): SyncPlan {
  if (!cloud) return { kind: 'upload', base: 0 };
  if (cloud.data === local.code) return { kind: 'in-step', revision: cloud.revision };
  if (!cloudProgress) return { kind: 'upload', base: cloud.revision };
  const localChanged = !meta || meta.hash !== codeHash(local.code);
  const cloudChanged = !meta || meta.revision !== cloud.revision;
  if (!cloudChanged) return localChanged ? { kind: 'upload', base: cloud.revision } : { kind: 'in-step', revision: cloud.revision };
  if (!localChanged) return { kind: 'take-cloud' };
  const choice = chooseSave(local.progress, cloudProgress);
  if (choice === 'local') return { kind: 'upload', base: cloud.revision };
  return choice === 'cloud' ? { kind: 'take-cloud' } : { kind: 'ask' };
}
