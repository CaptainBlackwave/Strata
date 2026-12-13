/**
 * Cloud save in the game (ADR-0002 §4, issue strata-2xi): wires `logic/cloud-sync.ts` to the save, the
 * Account row and the page's visibility. Runs only while this device is signed in and sign-in is offered.
 *
 * - A full sync at start, when the game comes back to the front, and right after a sign-in.
 * - An upload about 30 s after a save write, and at once when the game goes to the background.
 * - The status is one quiet line under the account in Settings; the cloud's save replacing this device's
 *   also shows a toast. The choice dialog opens only when neither save is ahead.
 */
import type { AccountStore } from '../../net/account';
import { clearCloudMeta, cloudSaveApi } from '../../net/cloud-save';
import { cookieValue, pulseHttp } from '../../net/pulse';
import { $, closeLayer, openLayer } from '../dom';
import { type CloudSync, type SyncStatus, createCloudSync } from '../logic/cloud-sync';
import { config, state } from '../state';
import { exportSave, importSave, onSaveWritten, savesArePaused } from '../storage';
import { t } from '../strings';
import { accountsAreOffered, currentSignIn, forget, onAccountChange } from './sheets/account';
import { replaceSave } from './sheets/transfer';

let sync: CloudSync | null = null;
let store: AccountStore | null = null;
/** Settles the open choice dialog. */
let choose: ((pick: 'local' | 'cloud') => void) | null = null;

function defaultStore(): AccountStore | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

const STATUS_TEXT: Record<SyncStatus, () => string> = {
  syncing: () => t.cloud.sync.syncing,
  synced: () => t.cloud.sync.synced,
  'took-cloud': () => t.cloud.sync.tookCloud,
  offline: () => t.cloud.sync.offline,
  failed: () => t.cloud.sync.failed,
  'too-big': () => t.cloud.sync.tooBig,
};

/** The quiet line under the account in Settings. */
function showStatus(s: SyncStatus | null): void {
  const line = $('account-sync');
  line.textContent = s ? STATUS_TEXT[s]() : '';
  line.hidden = !s || !currentSignIn();
}

/** A short local date for the choice dialog, e.g. "13 Dec", or '' when the server sent none. */
function dateOf(iso: string): string {
  const d = new Date(iso);
  return iso && !Number.isNaN(d.getTime()) ? d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '';
}

/** Opens the choice dialog and resolves with the player's pick. */
function ask(localLevel: number, cloudLevel: number, updatedAt: string): Promise<'local' | 'cloud'> {
  $('btn-cloud-local').textContent = t.cloud.keepDevice(localLevel);
  $('btn-cloud-cloud').textContent = t.cloud.keepCloud(cloudLevel, dateOf(updatedAt));
  openLayer($('cloud-choice'), $('btn-cloud-local'));
  return new Promise((resolve) => {
    choose = (pick) => {
      choose = null;
      closeLayer($('cloud-choice'));
      resolve(pick);
    };
  });
}

/** Escape on the choice dialog keeps this device's save, the one being played. */
export function closeCloudChoice(): void {
  choose?.('local');
}

/** Starts cloud save. Storage and the API can be passed in for tests; by default localStorage and Pulse. */
export function wireCloudSync(deps: { store?: AccountStore | null; api?: ReturnType<typeof cloudSaveApi> } = {}): void {
  store = deps.store === undefined ? defaultStore() : deps.store;
  const api = deps.api ?? cloudSaveApi(pulseHttp({ origin: location.origin, fetchFn: (...a) => fetch(...a), readCookie: (n) => cookieValue(document.cookie, n) }));
  sync = createCloudSync({
    api,
    store,
    account: currentSignIn,
    active: () => accountsAreOffered() && !savesArePaused(),
    local: () => ({ code: exportSave(state.save), progress: state.save }),
    progressOf: (code) => importSave(code, config),
    apply: (code) => {
      const save = importSave(code, config);
      if (!save) return false;
      replaceSave(save, t.cloud.loaded);
      return true;
    },
    ask: (local, cloud) => ask(local.level, cloud.progress.level, cloud.updatedAt),
    status: showStatus,
    signedOut: forget,
    setTimer: (fn, ms) => window.setTimeout(fn, ms),
    clearTimer: (h) => window.clearTimeout(h as number),
  });

  $('btn-cloud-local').addEventListener('click', () => choose?.('local'));
  $('btn-cloud-cloud').addEventListener('click', () => choose?.('cloud'));
  onSaveWritten(() => sync?.changed());
  onAccountChange((account) => {
    if (account) void sync?.sync();
    else {
      clearCloudMeta(store);
      showStatus(null);
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void sync?.flush();
    else void sync?.sync();
  });
  // After boot: the other-tab lock (wired last) must have decided whether this tab owns the save.
  window.setTimeout(() => {
    if (currentSignIn()) void sync?.sync();
  }, 0);
}
