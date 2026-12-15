/* Shared Playwright helpers for Spanish Vocab tests.
   Usage: const { launch, SITE } = require('./helpers');
   const { browser, page, errors } = await launch({ viewport, unit });  // errors[] collects console errors + pageerrors; unit: 'u1' (default) | 'u2' | null (fresh visitor)
*/
const path = require('path');
const { chromium } = require('playwright');

const SITE = 'file://' + path.resolve(__dirname, '..', 'index.html');

async function launch(opts) {
  opts = opts || {};
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: opts.viewport || { width: 1280, height: 800 },
    hasTouch: !!opts.touch,
    isMobile: !!opts.mobile,
    deviceScaleFactor: 1,
  });
  // Tests start with background music off (its sequencer timer would otherwise show up in leak checks);
  // a test that exercises music turns it on explicitly with PQ.Settings.set('music', true).
  // They also pin the vocab unit to Unidad 1 (the suites were written against that sheet) unless the
  // caller passes another unit id, or `unit: null` to see what a brand-new visitor gets. Only a missing
  // key is filled in, so a unit the page itself saved survives the reload that follows a switch.
  const unit = opts.unit === undefined ? 'u1' : opts.unit;
  await context.addInitScript((unit) => {
    try { const k = 'pq.settings.v1'; const st = JSON.parse(localStorage.getItem(k) || '{}'); if (st.music === undefined) { st.music = false; localStorage.setItem(k, JSON.stringify(st)); } } catch (e) { /* ignore */ }
    try { if (unit && localStorage.getItem('pq.unit.v1') == null) localStorage.setItem('pq.unit.v1', JSON.stringify(unit)); } catch (e) { /* ignore */ }
  }, unit);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + (e && e.message || e)));
  page.on('console', (m) => {
    if (m.type() === 'error') {
      const txt = m.text();
      // Ignore network noise from fonts / missing optional files when offline
      if (/fonts\.googleapis|fonts\.gstatic|net::ERR|Failed to load resource/.test(txt)) return;
      errors.push('console: ' + txt);
    }
  });
  if (opts.blockFonts !== false) {
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  }
  return { browser, context, page, errors };
}

function assert(cond, msg) { if (!cond) throw new Error('ASSERT: ' + msg); }

module.exports = { launch, assert, SITE };
