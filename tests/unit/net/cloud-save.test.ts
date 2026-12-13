// Issue: strata-2xi (cloud save sync), strata-3mb (src/net). ADR-0002 §4.
import { describe, expect, it } from 'vitest';
import type { SaveProgress } from '../../../src/core/cloud-save';
import {
  CLOUD_KEY,
  type CloudMeta,
  type CloudSave,
  clearCloudMeta,
  cloudSaveApi,
  codeHash,
  planSync,
  readCloudMeta,
  writeCloudMeta,
} from '../../../src/net/cloud-save';
import type { PulseHttp, PulseResponse } from '../../../src/net/pulse';

const URL = '/api/plugins/strata-cloud-save/save';
const EMAIL = 'sandy@example.com';

function memoryStore(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

/** A fake Pulse that answers every request with `res` and records the calls. */
function fakePulse(res: PulseResponse) {
  const calls: { method: string; path: string; body?: Record<string, unknown> }[] = [];
  const http: PulseHttp = {
    async send(method, path, body) {
      calls.push({ method, path, body });
      return res;
    },
  };
  return { calls, api: cloudSaveApi(http) };
}

const WIRE = { revision: 4, schema: 1, data: 'STRATA1:abc', updated_at: '2026-12-13T10:00:00+00:00' };
const CLOUD: CloudSave = { revision: 4, schema: 1, data: 'STRATA1:abc', updatedAt: '2026-12-13T10:00:00+00:00' };

describe('the cloud save API', () => {
  it('downloads the save', async () => {
    const { api, calls } = fakePulse({ status: 200, body: { save: WIRE } });
    expect(await api.download()).toEqual({ kind: 'save', save: CLOUD });
    expect(calls).toEqual([{ method: 'GET', path: URL, body: undefined }]);
  });

  it('downloads null when the account has no cloud save', async () => {
    const { api } = fakePulse({ status: 200, body: { save: null } });
    expect(await api.download()).toEqual({ kind: 'save', save: null });
  });

  it('treats a malformed save as none', async () => {
    const { api } = fakePulse({ status: 200, body: { save: { revision: 'x', data: 3 } } });
    expect(await api.download()).toEqual({ kind: 'save', save: null });
  });

  it('reports a signed-out session, the network and other failures', async () => {
    expect(await fakePulse({ status: 401, body: null }).api.download()).toEqual({ kind: 'signed-out' });
    expect(await fakePulse({ status: 419, body: null }).api.download()).toEqual({ kind: 'signed-out' });
    expect(await fakePulse({ status: 0, body: null }).api.download()).toEqual({ kind: 'offline' });
    expect(await fakePulse({ status: 429, body: null }).api.download()).toEqual({ kind: 'busy' });
    expect(await fakePulse({ status: 500, body: null }).api.download()).toEqual({ kind: 'error' });
  });

  it('uploads with the base revision and the save code', async () => {
    const { api, calls } = fakePulse({ status: 200, body: { save: { ...WIRE, revision: 5 } } });
    expect(await api.upload(4, 'STRATA1:abc')).toEqual({ kind: 'stored', save: { ...CLOUD, revision: 5 } });
    expect(calls).toEqual([{ method: 'PUT', path: URL, body: { base_revision: 4, schema: 1, data: 'STRATA1:abc' } }]);
  });

  it('a 409 is a conflict with the cloud save, or null', async () => {
    expect(await fakePulse({ status: 409, body: { save: WIRE } }).api.upload(3, 'STRATA1:x')).toEqual({ kind: 'conflict', save: CLOUD });
    expect(await fakePulse({ status: 409, body: { save: null } }).api.upload(3, 'STRATA1:x')).toEqual({ kind: 'conflict', save: null });
  });

  it('a 422 means the server would not keep the save', async () => {
    expect(await fakePulse({ status: 422, body: {} }).api.upload(0, 'STRATA1:x')).toEqual({ kind: 'refused' });
  });
});

describe('the stored sync record', () => {
  const META: CloudMeta = { v: 1, email: EMAIL, revision: 4, hash: 'abc123' };

  it('reads back what was written', () => {
    const store = memoryStore();
    writeCloudMeta(store, META);
    expect(store.data.has(CLOUD_KEY)).toBe(true);
    expect(readCloudMeta(store, EMAIL)).toEqual(META);
  });

  it('belongs to one account: another account reads none', () => {
    const store = memoryStore();
    writeCloudMeta(store, META);
    expect(readCloudMeta(store, 'other@example.com')).toBeNull();
  });

  it('reads none when damaged, and clears', () => {
    expect(readCloudMeta(memoryStore({ [CLOUD_KEY]: '{"v":1,"email":"sandy@example.com","revision":-1,"hash":"a"}' }), EMAIL)).toBeNull();
    expect(readCloudMeta(memoryStore({ [CLOUD_KEY]: 'nope' }), EMAIL)).toBeNull();
    const store = memoryStore();
    writeCloudMeta(store, META);
    clearCloudMeta(store);
    expect(store.data.has(CLOUD_KEY)).toBe(false);
  });

  it('a blocked storage throws nothing', () => {
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    };
    expect(readCloudMeta(blocked, EMAIL)).toBeNull();
    expect(() => writeCloudMeta(blocked, META)).not.toThrow();
    expect(() => clearCloudMeta(blocked)).not.toThrow();
  });
});

describe('codeHash', () => {
  it('is stable and tells codes apart', () => {
    expect(codeHash('STRATA1:abc')).toBe(codeHash('STRATA1:abc'));
    expect(codeHash('STRATA1:abc')).not.toBe(codeHash('STRATA1:abd'));
    expect(codeHash('')).toMatch(/^[0-9a-f]{8}$/);
  });
});

describe('planSync (ADR-0002 §4)', () => {
  const p = (level: number, pours = 0): SaveProgress => ({ level, perfect: [], shells: [], stats: { pours } });
  const LOCAL = 'STRATA1:local';
  const OTHER = 'STRATA1:other';
  const cloud = (revision: number, data = OTHER): CloudSave => ({ revision, schema: 1, data, updatedAt: '2026-12-13T10:00:00Z' });
  const meta = (revision: number, code: string): CloudMeta => ({ v: 1, email: EMAIL, revision, hash: codeHash(code) });

  it('uploads as the first save when the cloud has none', () => {
    expect(planSync(null, { code: LOCAL, progress: p(3) }, null, null)).toEqual({ kind: 'upload', base: 0 });
    expect(planSync(meta(4, LOCAL), { code: LOCAL, progress: p(3) }, null, null)).toEqual({ kind: 'upload', base: 0 });
  });

  it('is in step when the cloud already holds this exact save', () => {
    expect(planSync(null, { code: LOCAL, progress: p(3) }, cloud(4, LOCAL), p(3))).toEqual({ kind: 'in-step', revision: 4 });
  });

  it('nothing changed on either side: in step', () => {
    expect(planSync(meta(4, LOCAL), { code: LOCAL, progress: p(3) }, cloud(4), p(9))).toEqual({ kind: 'in-step', revision: 4 });
  });

  it('only this device changed: upload on the cloud revision', () => {
    expect(planSync(meta(4, 'STRATA1:older'), { code: LOCAL, progress: p(3) }, cloud(4), p(9))).toEqual({ kind: 'upload', base: 4 });
  });

  it('only the cloud changed (another device played): take the cloud save, whatever its level', () => {
    expect(planSync(meta(4, LOCAL), { code: LOCAL, progress: p(9) }, cloud(6), p(3))).toEqual({ kind: 'take-cloud' });
  });

  it('both changed: the save with more progress wins', () => {
    const changed = meta(4, 'STRATA1:older');
    expect(planSync(changed, { code: LOCAL, progress: p(9) }, cloud(6), p(7))).toEqual({ kind: 'upload', base: 6 });
    expect(planSync(changed, { code: LOCAL, progress: p(7) }, cloud(6), p(9))).toEqual({ kind: 'take-cloud' });
    expect(planSync(changed, { code: LOCAL, progress: p(7, 50) }, cloud(6), p(7, 50))).toEqual({ kind: 'ask' });
  });

  it('first sync on a device with progress counts as both changed', () => {
    expect(planSync(null, { code: LOCAL, progress: p(9) }, cloud(2), p(4))).toEqual({ kind: 'upload', base: 2 });
    expect(planSync(null, { code: LOCAL, progress: p(1) }, cloud(2), p(4))).toEqual({ kind: 'take-cloud' });
  });

  it('a cloud save the game cannot read is replaced by this device', () => {
    expect(planSync(meta(4, LOCAL), { code: LOCAL, progress: p(3) }, cloud(6), null)).toEqual({ kind: 'upload', base: 6 });
  });
});
