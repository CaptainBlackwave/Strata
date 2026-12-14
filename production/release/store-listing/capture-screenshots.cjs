// Captures the Play phone screenshots from a local build of the game.
//   npm run build   (in the repo root), then:   node capture-screenshots.cjs
// Needs Playwright; the path below is the one on the studio machine, override with PLAYWRIGHT_PATH.
const path = require('path');
const http = require('http');
const fs = require('fs');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || '/home/workstation/code/pulse-engine/frontend/node_modules/playwright');
const ROOT = path.resolve(__dirname, '../../..');
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(__dirname, 'screenshots');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
const ONB = { visits: 40, installAsks: 2, installShown: true, offlineNoticed: true, homeHintSeen: true, scenesNewSeen: true, stylesNewSeen: true, mapHintSeen: true, boosterHintSeen: true, pendingShare: null };
const SAVE = { level: 58, tutorialDone: true, seenWhatsNew: '9.9.9', settings: { sound: true, music: true, haptics: false, realistic: false }, onboarding: ONB, startCards: { wintertide: 2026, newtide: 2026 }, gifts: { christmas: 2026 }, profile: { name: 'Breezy Reef 93', avatar: '', frame: '', plate: '' }, wallet: { coins: 3000, boosters: {} } };

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(DIST, p);
  if (!f.startsWith(DIST) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const b = await chromium.launch();
  const only = process.argv[2];
  async function open(sw) {
    const ctx = await b.newContext({ viewport: { width: 540, height: 960 }, deviceScaleFactor: 2, serviceWorkers: sw ? 'allow' : 'block', isMobile: true, hasTouch: true });
    await ctx.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('strata.save.v2', JSON.stringify(s)); } }, SAVE);
    await ctx.clock.setFixedTime(new Date('2026-10-14T10:00:00'));
    const p = await ctx.newPage();
    p.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
    await p.goto(base);
    await p.waitForFunction(() => !document.getElementById('splash'), null, { timeout: 30000 });
    await p.waitForFunction(() => !document.getElementById('home').hidden, null, { timeout: 30000 });
    await p.evaluate(() => document.querySelectorAll('#whatsnew:not([hidden]) #btn-whatsnew-ok, #intro:not([hidden]) #btn-intro-ok').forEach((x) => x.click()));
    await p.waitForTimeout(1500);
    return p;
  }
  let p = await open(false);
  const click = async (id, wait = 800) => { await p.evaluate((i) => document.getElementById(i).click(), id); await p.waitForTimeout(wait); };
  const shot = (name) => p.screenshot({ path: `${OUT}/${name}.png` });
  const step = async (name, fn) => { if (only && only !== name) return; await fn(); await shot(name); };
  const pour = async () => {
    let idx = null;
    for (let tries = 0; tries < 3 && !idx; tries++) {
      await click('btn-hint', 600);
      idx = await p.evaluate(() => { const a = document.querySelector('.jar.hint-from'), c = document.querySelector('.jar.hint-to'); return a && c ? [Number(a.dataset.index), Number(c.dataset.index)] : null; });
    }
    if (!idx) return false;
    for (const k of idx) { await p.evaluate((k) => document.querySelector(`.jar[data-index="${k}"]`).click(), k); await p.waitForTimeout(500); }
    await p.waitForTimeout(1200);
    return true;
  };

  await step('01-home', async () => {});
  await p.evaluate(() => 0);
  if (!only || ['02-board', '03-win', '04-map'].includes(only)) {
    await click('btn-play', 1500);
    await click('btn-map-play', 2500);
    for (let i = 0; i < 7; i++) await pour();
    if (!only || only === '02-board') await shot('02-board');
    for (let i = 0; i < 60; i++) {
      if (await p.evaluate(() => !document.getElementById('win').hidden)) break;
      if (!(await pour())) break;
    }
    await p.waitForTimeout(2500);
    if (!only || only === '03-win') await shot('03-win');
  }
  const NAMES = ['04-map', '05-scenes', '06-shells', '06-settings'];
  if (!only || NAMES.includes(only)) {
    p = await open(false);
    await step('04-map', async () => { await click('btn-play', 2000); await p.waitForTimeout(800); });
    p = await open(false);
    await step('05-scenes', async () => {
      await click('home-tab-collection', 800);
      await click('btn-scenes', 1800);
    });
    p = await open(true);
    await step('06-settings', async () => {
      await p.waitForTimeout(4000);
      await p.reload();
      await p.waitForFunction(() => !document.getElementById('home').hidden, null, { timeout: 30000 });
      await p.evaluate(() => document.querySelectorAll('#whatsnew:not([hidden]) #btn-whatsnew-ok, #intro:not([hidden]) #btn-intro-ok').forEach((x) => x.click()));
      await p.waitForTimeout(1500);
      await click('btn-home-settings', 900);
      console.log('offline status hidden:', await p.evaluate(() => document.getElementById('offline-status').hidden));
      await p.evaluate(() => { const c = document.querySelector('#settings .sheet-card'); c.scrollTop = c.scrollHeight; });
      await p.waitForTimeout(400);
    });
  }
  await b.close(); server.close();
})();
