/** Boot: static labels, the repaired save, wiring every screen, the first screen. main.ts only calls boot(). */
import { initBoardMode } from './board-gpu/hooks';
import { knownShells } from '../core/collection';
import { type BoosterId } from '../core/economy';
import { launchLevel } from '../core/levels';
import { DICE_SVG } from './avatars';
import { type SaveData, importSave, readCarryMark, saveStored, whatsNewDue, writeCarryMark, writeSave } from './storage';
import { carryId, decideCarry, parseCarry, withoutCarry } from './logic/carry';
import { parseLaunch } from './logic/launch';
import { keepShare } from './logic/onboarding';
import { t } from './strings';
import { $, showToast, toolButtons } from './dom';
import { assistsOnMainThread, prefetcher, startLevel, startTutorial, wireBoard } from './screens/board';
import { openWhatsNew, showHome, wireHome } from './screens/home';
import { wireOtherTab } from './screens/other-tab';
import { countThisVisit, listenForOffline, openShared, wireOnboarding } from './screens/onboarding';
import { wireKeys } from './screens/keys';
import { wireMap } from './screens/map';
import { wireCabinet } from './screens/sheets/cabinet';
import { wireEditProfile } from './screens/sheets/edit-profile';
import { wireGuide } from './screens/sheets/guide';
import { repairSaveProfile, wireProfile } from './screens/sheets/profile';
import { wireScenes } from './screens/sheets/scenes';
import { wireSettings } from './screens/sheets/settings';
import { offerCarry, wireTransfer } from './screens/sheets/transfer';
import { wireAccount } from './screens/sheets/account';
import { wireCloudSync } from './screens/cloud-sync';
import { wireWeekly } from './screens/sheets/weekly';
import { wireTrack } from './screens/sheets/track';
import { wireStats } from './screens/sheets/stats';
import { wireEvent } from './screens/sheets/event';
import { wireShare } from './screens/sheets/share';
import { wireFriend } from './screens/friend';
import { watchForUpdates } from './update';
import { wireNativeFeel } from './native-feel';
import { applyStyles, wireStyles } from './screens/sheets/styles';
import { wireWin } from './screens/win';
import { BOOSTER_NAMES, audio, config, state } from './state';
import { applyTheme, currentTheme } from './theme';

/** Reads a string from the table by key, with `a.b` for nested groups. Undefined if absent or not a string. */
function stringFor(key: string | undefined): string | undefined {
  const v = (key ?? '').split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], t);
  return typeof v === 'string' ? v : undefined;
}

/**
 * Fills the static labels. index.html names the key on each element: `data-s` sets the text,
 * `data-s-title` the title, `data-s-label` the aria-label (tests/unit/ui/index-strings.test.ts
 * checks every key exists). Only what needs code stays here.
 */
function applyStrings(): void {
  for (const btn of toolButtons) (btn.querySelector('.tool-name') as HTMLElement).textContent = BOOSTER_NAMES[btn.dataset.booster as BoosterId];
  for (const el of document.querySelectorAll<HTMLElement>('[data-s]')) el.textContent = stringFor(el.dataset.s) ?? el.textContent;
  for (const el of document.querySelectorAll<HTMLElement>('[data-s-title]')) el.title = stringFor(el.dataset.sTitle) ?? el.title;
  for (const el of document.querySelectorAll<HTMLElement>('[data-s-label]')) el.setAttribute('aria-label', stringFor(el.dataset.sLabel) ?? '');
  for (const el of document.querySelectorAll<HTMLElement>('.coins-sr')) el.textContent = ` ${t.coins}`; // UX-home-2
  $('btn-reroll').innerHTML = DICE_SVG;
}

/** A save carried from the old address (strata-o3f): already applied, or to offer once the screens are wired. */
type Carry = { kind: 'applied' } | { kind: 'offer'; code: string; save: SaveData };

/**
 * Reads `#carry=` (strata-o3f, src/ui/logic/carry.ts) and takes it off the address at once, so a reload
 * or a shared link never carries it again. A device with no progress takes the save now, before boot
 * repairs and writes it; a device with progress is offered it on the save-code sheet. Either way the
 * carry is marked, so an icon from the old address (which sends the same save each launch) asks once.
 */
function takeCarry(): Carry | null {
  const code = parseCarry(location.hash);
  if (code === null) return null;
  history.replaceState(history.state, '', location.pathname + location.search + withoutCarry(location.hash));
  const save = importSave(code, config);
  const id = carryId(code);
  const decision = decideCarry({ id, imported: save, stored: saveStored(), local: state.save, last: readCarryMark() });
  if (decision === 'ignore' || !save) return null;
  writeCarryMark(id);
  if (decision === 'ask') return { kind: 'offer', code, save };
  state.save = save;
  state.level = save.level;
  audio.configure(save.settings);
  return { kind: 'applied' };
}

/** Starts Strata: fills the labels, repairs the save, wires every screen, then shows Home (or the QA level). */
export function boot(): void {
  initBoardMode(); // sprint 19 S2: ?board=gpu (or the dev flag) turns the canvas board on
  const carry = takeCarry(); // strata-o3f: before the save is repaired and written below
  const launch = parseLaunch(location.search); // ?level=N (QA, D3), ?daily=YYYY-MM-DD (O3), ?weekly=YYYY-Www (D82), ?challenge=N&pours=P (sharing §3.2)
  applyStrings();
  state.save.shells = knownShells(state.save.shells, config); // D26: before the profile repair counts them
  repairSaveProfile();
  countThisVisit(); // O1: the install card never shows on the first visit
  state.save.onboarding = keepShare(state.save.onboarding, launch, state.save.tutorialDone); // D82 R2: a link before the tutorial waits for it
  writeSave(state.save);
  applyTheme(currentTheme());
  applyStyles(); // sprint 12: the worn jar styles on the board and Home
  window.setInterval(() => {
    if ($('scenes').hidden) applyTheme(currentTheme()); // follow the clock in auto mode
  }, 60_000);
  wireAll();
  if (launch.kind === 'level') {
    state.level = launchLevel(launch.level, state.save.level); // replay only, never beyond progress (D3)
    assistsOnMainThread(); // QA route: Hint and Shuffle stay synchronous, so a scripted check sees them at once (TD-13)
    startLevel(state.level);
  } else {
    // P4: the home screen covers the board, so the first board is made in the worker while
    // the player looks at home, then the next one. Without a worker this is synchronous as before.
    prefetcher.request([state.level, state.level + 1]);
    startLevel(state.level, true);
    showHome();
    if (launch.kind !== 'none') history.replaceState(history.state, '', location.pathname + location.hash); // a reload or the installed app opens Home
    const shared = launch.kind === 'daily' ? { daily: launch.date } : launch.kind === 'weekly' ? { weekly: launch.week } : launch.kind === 'challenge' ? { challenge: launch.level, pours: launch.pours } : null;
    if (carry?.kind === 'applied') showToast(t.carried); // strata-o3f
    else if (carry?.kind === 'offer') offerCarry(carry.code, carry.save);
    else if (shared && state.save.tutorialDone) openShared(shared);
    else if (whatsNewDue(state.save)) openWhatsNew($('btn-play')); // once per version, never on a first install (D52)
    // A new player's shared link opens Home: the tutorial comes first, and keepShare (above) offers the
    // link on the tutorial's win card (D82 R2).
  }
  registerServiceWorker();
}

/** Each screen wires its own buttons. */
function wireAll(): void {
  wireBoard();
  wireHome();
  wireMap();
  wireScenes();
  wireCabinet();
  wireWeekly();
  wireTrack();
  wireStats();
  wireEvent();
  wireShare();
  wireFriend();
  wireStyles();
  wireProfile();
  wireEditProfile();
  wireWin();
  wireSettings({ home: () => showHome(), tutorial: startTutorial });
  wireTransfer();
  wireAccount();
  wireCloudSync(); // after wireAccount: it reads who is signed in (ADR-0002 §4)
  wireGuide();
  wireOnboarding();
  wireKeys();
  wireNativeFeel(); // sprint 21 A4: no zoom or long-press menus on the board
  wireOtherTab(); // last: a newer tab may make this one yield at once (D57)
}

/** Offline install (sprint 3, T8), and the one-time notice when it is ready (sprint 11 O4). */
function registerServiceWorker(): void {
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    listenForOffline(navigator.serviceWorker);
    let registered: (r: ServiceWorkerRegistration | undefined) => void = () => undefined;
    watchForUpdates(navigator.serviceWorker, new Promise((resolve) => (registered = resolve))); // no stale releases
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').then(registered, () => {
        registered(undefined); /* offline support unavailable; the game still works online */
      });
    });
  }
}
