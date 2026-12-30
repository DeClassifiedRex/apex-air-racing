// Flies a short practice race in a real browser and saves what a player would see.
//   npm run playtest                         Alpine, Hornet, medium quality
//   npm run playtest -- --map canyon --jet eagle --quality high --seconds 12
// Writes screenshots and report.json to test-results/playtest/.
// The frame rate it reports belongs to this machine and browser, so compare
// runs made on the same machine only.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const { values } = parseArgs({
  options: {
    map: { type: 'string', default: 'alpine' },
    jet: { type: 'string', default: 'hornet' },
    quality: { type: 'string', default: 'medium' },
    seconds: { type: 'string', default: '8' },
    headed: { type: 'boolean', default: false },
  },
});
const seconds = Number(values.seconds);
const out = 'test-results/playtest';

async function launch() {
  const options = {
    headless: !values.headed,
    args: ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'],
  };
  const attempts = [
    ...(process.env.CHROME_PATH ? [{ executablePath: process.env.CHROME_PATH }] : []),
    { channel: 'chrome' },
    { channel: 'msedge' },
    {},
  ];
  let lastError;
  for (const attempt of attempts) {
    try { return await chromium.launch({ ...options, ...attempt }); } catch (error) { lastError = error; }
  }
  throw new Error(`No Chrome or Edge found. Set CHROME_PATH to a Chromium browser.\n${lastError}`);
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const server = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
await server.listen();
const url = `http://127.0.0.1:${server.httpServer.address().port}/`;
let browser;
const errors = [];
try {
  browser = await launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('console', (message) => { if (message.type() === 'error' || message.type() === 'warning') errors.push(`${message.type()}: ${message.text()}`); });
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  await page.addInitScript(({ map, jet, quality }) => {
    const save = (key, value) => localStorage.setItem(`apex-${key}`, JSON.stringify(value));
    save('seen-controls', true);
    save('jet', jet);
    save('quality', quality);
    save('settings', { map, bots: 3 });
  }, values);

  const loadStarted = Date.now();
  await page.goto(url);
  await page.locator('[data-action="practice"]').first().waitFor({ timeout: 90_000 });
  const loadMs = Date.now() - loadStarted;
  await page.screenshot({ path: `${out}/1-menu.png` });

  await page.locator('[data-action="practice"]').first().click();
  await page.locator('.race-hud').waitFor({ timeout: 90_000 });
  // The race starts 4.5 seconds after it is created.
  await page.waitForTimeout(5500);
  await page.screenshot({ path: `${out}/2-chase.png` });

  const frames = page.evaluate((duration) => new Promise((resolve) => {
    const times = [];
    let last = performance.now();
    const end = last + duration;
    const step = (now) => {
      times.push(now - last);
      last = now;
      if (now < end) requestAnimationFrame(step);
      else resolve(times);
    };
    requestAnimationFrame(step);
  }), seconds * 1000);
  await page.waitForTimeout((seconds * 1000) / 2);
  await page.keyboard.down('ShiftLeft');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/3-boost.png` });
  await page.keyboard.up('ShiftLeft');
  await page.keyboard.down('KeyA');
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${out}/4-bank.png` });
  await page.keyboard.up('KeyA');
  const times = (await frames).sort((a, b) => a - b);

  await page.keyboard.press('KeyC');
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/5-cockpit.png` });

  const hud = await page.locator('.race-hud').innerText();
  const gpu = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown';
  });
  const at = (p) => Math.round(times[Math.min(times.length - 1, Math.floor(times.length * p))] * 10) / 10;
  const report = {
    ...values, gpu, loadMs, frames: times.length,
    frameMs: { median: at(0.5), p95: at(0.95), p99: at(0.99) },
    errors, hud,
  };
  writeFileSync(`${out}/report.json`, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify({ ...report, hud: undefined }, null, 2));
  console.log(`Screenshots are in ${out}/`);
  if (errors.some((line) => !line.startsWith('warning'))) process.exitCode = 1;
} finally {
  await browser?.close();
  await server.close();
}
