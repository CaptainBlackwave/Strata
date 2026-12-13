/**
 * Progress carried over from the old address (strata-o3f). Strata used to live at
 * captainblackwave.github.io/Strata/, and the repo move took that address down. A page there now
 * sends players to strata.pbbgvault.com with their save code in the address fragment
 * (`#carry=<save code>`). The fragment never reaches a server. DOM-free; app.ts applies it at boot.
 */

/** The fragment key the old address's page writes. */
const KEY = 'carry';

/** The parts of a local save that tell whether this device has progress of its own. */
export interface CarryLocal {
  level: number;
  best: Record<string, number>;
  tutorialDone: boolean;
}

/** Everything {@link decideCarry} weighs. */
export interface CarryInput {
  /** {@link carryId} of the carried code. */
  id: string;
  /** The carried save as `importSave` read it, or null when it is not a save code. */
  imported: { level: number } | null;
  /** Whether this device already stores a save (`saveStored()`). */
  stored: boolean;
  /** This device's save. */
  local: CarryLocal;
  /** The id of the last carry this device applied or offered, or null. */
  last: string | null;
}

/** What boot does with a carry: nothing, take it at once, or offer it on the save-code sheet. */
export type CarryDecision = 'ignore' | 'apply' | 'ask';

function params(hash: string): URLSearchParams {
  return new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);
}

/** The save code in `#carry=`, or null when there is none. Example: `parseCarry(location.hash)`. */
export function parseCarry(hash: string): string | null {
  let code: string | null;
  try {
    // URLSearchParams turns '+' into a space, so the code is read raw and decoded once here.
    const raw = (hash.startsWith('#') ? hash.slice(1) : hash).split('&').find((p) => p.startsWith(KEY + '='));
    code = raw === undefined ? null : decodeURIComponent(raw.slice(KEY.length + 1));
  } catch {
    return null; // a broken escape
  }
  return code ? code : null;
}

/** The fragment with the carry removed, so a reload or a shared link never carries a save again. */
export function withoutCarry(hash: string): string {
  const p = params(hash);
  if (!p.has(KEY)) return hash;
  p.delete(KEY);
  const rest = p.toString();
  return rest ? '#' + rest : '';
}

/** A short id of a save code (FNV-1a, 32 bits, hex), spaces ignored: the same carry is never offered twice. */
export function carryId(code: string): string {
  let h = 0x811c9dc5;
  for (const ch of code.replace(/\s+/g, '')) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/**
 * What to do with a carry. A code that isn't a save, or one already applied or offered here, is
 * ignored: an icon installed from the old address sends the same save on every launch. A device with
 * no progress takes it at once; a device with progress gets the save-code sheet, so it is never
 * replaced without the player's two taps.
 */
export function decideCarry(input: CarryInput): CarryDecision {
  if (!input.imported || input.id === input.last) return 'ignore';
  const { level, best, tutorialDone } = input.local;
  const untouched = !input.stored || (level <= 1 && Object.keys(best).length === 0 && !tutorialDone);
  return untouched ? 'apply' : 'ask';
}
