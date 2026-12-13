/**
 * Which save wins when this device's save and the cloud's disagree (ADR-0002 §4). Pure and
 * DOM-free: the sync code in `src/ui` decides when to ask, this decides what the answer is.
 */

/** The parts of a save that `chooseSave` compares. `SaveData` has all of them. */
export interface SaveProgress {
  /** The level the player is on (1-based). */
  readonly level: number;
  /** Levels cleared Perfect. */
  readonly perfect: readonly number[];
  /** Owned shell ids. */
  readonly shells: readonly string[];
  /** Lifetime counters; only `pours` is compared. */
  readonly stats: { readonly pours: number };
}

/** `local` keeps this device's save, `cloud` takes the cloud's, `ask` lets the player pick. */
export type SaveChoice = 'local' | 'cloud' | 'ask';

/**
 * Picks the save with more progress: higher level, then more levels cleared Perfect, then more
 * shells, then more lifetime pours. `ask` when neither is ahead on any of them. Coins and boosters
 * are never compared or added together: they come only from the save that is picked, so two
 * devices can never merge their wallets.
 * Example: `chooseSave({level: 12, …}, {level: 9, …})` is `'local'`.
 */
export function chooseSave(local: SaveProgress, cloud: SaveProgress): SaveChoice {
  const measures = (s: SaveProgress): number[] => [s.level, new Set(s.perfect).size, new Set(s.shells).size, s.stats.pours];
  const a = measures(local);
  const b = measures(cloud);
  for (let i = 0; i < a.length; i++) {
    if (a[i] > b[i]) return 'local';
    if (a[i] < b[i]) return 'cloud';
  }
  return 'ask';
}
