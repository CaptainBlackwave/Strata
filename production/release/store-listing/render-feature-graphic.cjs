// Renders feature-graphic.html to feature-graphic.png (1024x500). Run: node render-feature-graphic.cjs
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || '/home/workstation/code/pulse-engine/frontend/node_modules/playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1024, height: 500 }, deviceScaleFactor: 1 });
  await p.goto('file://' + path.join(__dirname, 'feature-graphic.html'));
  await p.waitForTimeout(300);
  await p.screenshot({ path: path.join(__dirname, 'feature-graphic.png') });
  await b.close();
})();
