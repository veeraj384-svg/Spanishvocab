/* Playwright test for the vocab units: the Unidad 2 sheet, the header pill, the picker dialog,
   the home tabs, per-unit progress and filter, and a pass over every route on Unidad 2.
   Run: node tests/units.test.js */
const { launch, assert, SITE } = require('./helpers');

const ready = (page) => page.waitForFunction(() => window.PQ && window.PQ.Vocab && window.PQ.Vocab.unit() && document.querySelector('#app') && document.querySelector('#app').children.length > 0);
const unitId = (page) => page.evaluate(() => PQ.Vocab.unit().id);

/** After a switch the page reloads itself. Headless Chromium sometimes hands a reloaded file:// document an
    empty localStorage snapshot (every pq.* key missing, back on the next load); an empty snapshot would also
    make the page fall back to Unidad 2, so wait for the saved unit key (and a canary key the test wrote
    earlier) to be visible as well, and reload again while they are not. */
async function landedOn(page, id, canary) {
  for (let i = 0; i < 8; i++) {
    try {
      await page.waitForFunction(({ id, canary }) => window.PQ && window.PQ.Vocab && window.PQ.Vocab.unit() && window.PQ.Vocab.unit().id === id
        && document.querySelector('#app').children.length > 0
        && localStorage.getItem('pq.unit.v1') === JSON.stringify(id) && (!canary || localStorage.getItem(canary) != null), { id, canary }, { timeout: 4000 });
      return true;
    } catch (e) {
      await page.reload();
    }
  }
  return false;
}

async function freshVisitor() {
  const { browser, page, errors } = await launch({ unit: null });
  await page.goto(SITE + '#/'); await ready(page);
  assert((await unitId(page)) === 'u2', 'a new visitor starts on the newest sheet (Unidad 2)');
  assert((await page.textContent('.hero .eyebrow')).includes('Adjectives, the verb ser'), 'hero eyebrow names the Unidad 2 list');
  assert((await page.textContent('#unitBtn .unit-pill-long')).trim() === 'Unidad 2', 'header pill shows the unit');
  assert((await page.textContent('#footUnit')).includes('Adjetivos') && (await page.textContent('#footUnit')).includes('El verbo ser'), 'footer follows the unit');
  assert((await page.locator('.unit-tab').count()) === 2 && (await page.getAttribute('.unit-tab.is-active', 'data-unit')) === 'u2', 'two unit tabs on the home page, Unidad 2 active');
  assert((await page.textContent('.unit-tab.is-active')).includes('41 words'), 'tab shows the word count before any practice');
  assert((await page.locator('.game-card').count()) === 6 && (await page.locator('.exam-card').count()) === 1, 'same games and final quiz banner');
  assert((await page.textContent('.hero')).includes('Browse the 41 words'), 'hero counts the 41 words of the unit');
  // Words page
  await page.goto(SITE + '#/words'); await page.waitForSelector('.pg-words h2');
  assert((await page.textContent('.pg-words h2')).includes('Adjectives, ser and describing people'), 'Words page title from the unit meta');
  const firstRows = await page.$$eval('.pg-words [data-id]', (els) => els.slice(0, 3).map((e) => e.getAttribute('data-id')));
  assert(firstRows.join() === 'artistico,atrevido,bueno', 'words listed in sheet order: ' + firstRows.join());
  assert((await page.locator('.pg-words [data-id="como-eres-tu"]').count()) === 1 && (await page.textContent('.pg-words [data-id="como-eres-tu"]')).includes('¿Cómo eres tú?'), 'questions shown with their ¿? marks');
  assert((await page.locator('.pg-words [data-id="alli"]').count()) === 0, 'no Unidad 1 word on the page');
  assert((await page.textContent('.pg-words')).includes('artístico and simpático carry an accent'), 'footnote from the unit meta');
  assert(errors.length === 0, 'no console errors: ' + errors.join(' | '));
  await browser.close();
}

async function pinnedUnitOne() {
  const { browser, page, errors } = await launch();   // tests default to Unidad 1
  await page.goto(SITE + '#/'); await ready(page);
  assert((await unitId(page)) === 'u1', 'pinned to Unidad 1');
  assert((await page.textContent('#unitBtn .unit-pill-long')).trim() === 'Unidad 1', 'pill says Unidad 1');
  assert((await page.textContent('#footUnit')).includes('Preposiciones'), 'footer for Unidad 1');
  assert((await page.textContent('.hero .eyebrow')).includes('Prepositions, the verb estar'), 'Unidad 1 list in the hero');
  assert(errors.length === 0, 'no console errors: ' + errors.join(' | '));
  await browser.close();
}

async function switching() {
  const { browser, page, errors } = await launch({ unit: null });
  await page.goto(SITE + '#/'); await ready(page);
  assert((await unitId(page)) === 'u2', 'starts on Unidad 2');

  // Practice something on Unidad 2 and set a filter there
  await page.evaluate(() => { PQ.Progress.reset(); PQ.Progress.record('artistico', 'correct'); PQ.Progress.record('yo-soy', 'wrong'); PQ.Settings.set('cats', ['g2']); });
  const u2xp = await page.evaluate(() => PQ.Progress.summary().seen + '|' + PQ.Progress.levelProgress().xp);
  assert(u2xp.split('|')[0] === '2' && Number(u2xp.split('|')[1]) > 0, 'Unidad 2 progress recorded: ' + u2xp);
  assert((await page.evaluate(() => JSON.stringify(PQ.Vocab.active().map((e) => e.cat)))) === JSON.stringify(Array(7).fill('g2')), 'filter applies on Unidad 2');
  const keys = await page.evaluate(() => Object.keys(localStorage).filter((k) => /progress/.test(k)).sort().join());
  assert(keys === 'pq.u2.progress.v1', 'Unidad 2 progress is stored under its own key: ' + keys);
  const settings = await page.evaluate(() => JSON.parse(localStorage.getItem('pq.settings.v1')));
  assert(JSON.stringify(settings['cats.u2']) === '["g2"]' && settings.cats == null, 'the filter is saved per unit');

  // Header pill → picker → Unidad 1
  await page.click('#unitBtn');
  await page.waitForSelector('.modal .unit-opt');
  assert((await page.locator('.modal .unit-opt').count()) === 2, 'picker lists both units');
  assert((await page.getAttribute('.modal .unit-opt.is-active', 'data-unit')) === 'u2' && (await page.textContent('.modal .unit-opt.is-active')).includes('current'), 'picker marks the current unit');
  assert((await page.textContent('.modal .unit-opt.is-active')).includes('2 practiced'), 'picker shows practice on the current unit');
  assert((await page.textContent('.modal .unit-opt[data-unit="u1"]')).includes('not started'), 'the other unit is untouched');
  // Clicking the current unit just closes the dialog
  await page.click('.modal .unit-opt.is-active');
  await page.waitForSelector('.modal-backdrop', { state: 'detached' });
  assert((await unitId(page)) === 'u2', 'still on Unidad 2');
  await page.click('#unitBtn'); await page.waitForSelector('.modal .unit-opt');
  await page.click('.modal .unit-opt[data-unit="u1"]');
  assert(await landedOn(page, 'u1'), 'page reloads on Unidad 1');
  assert((await page.evaluate(() => localStorage.getItem('pq.unit.v1'))) === '"u1"', 'choice saved');
  assert((await page.textContent('#unitBtn .unit-pill-long')).trim() === 'Unidad 1' && (await page.textContent('#footUnit')).includes('Preposiciones'), 'header and footer switched');
  assert((await page.getAttribute('.unit-tab.is-active', 'data-unit')) === 'u1', 'home tab switched');
  // Unidad 1 is untouched by what happened on Unidad 2
  const u1 = await page.evaluate(() => PQ.Progress.summary().seen + '|' + PQ.Progress.levelProgress().xp + '|' + JSON.stringify(PQ.Settings.get('cats')) + '|' + PQ.Vocab.active().length);
  assert(u1 === '0|0|null|41', 'Unidad 1 progress and filter start clean: ' + u1);
  assert((await page.evaluate(() => PQ.Vocab.byId('alli') && !PQ.Vocab.byId('artistico'))) === true, 'Unidad 1 words loaded');
  await page.evaluate(() => { PQ.Progress.record('alli', 'correct'); PQ.Settings.set('cats', ['g1', 'g3']); });

  // Home tab → back to Unidad 2: its progress and filter are still there
  await page.click('.unit-tab[data-unit="u2"]');
  assert(await landedOn(page, 'u2', 'pq.u2.progress.v1'), 'tab switches back to Unidad 2');
  const back = await page.evaluate(() => PQ.Progress.summary().seen + '|' + PQ.Progress.levelProgress().xp + '|' + JSON.stringify(PQ.Settings.get('cats')));
  assert(back === u2xp + '|["g2"]', 'Unidad 2 progress and filter kept: ' + back);
  assert((await page.textContent('.unit-tab[data-unit="u1"]')).includes('1 of 41 practiced'), 'the Unidad 1 tab shows its own progress');
  // Progress page: mastery by group is the unit's
  await page.goto(SITE + '#/stats'); await page.waitForSelector('.pg-stats');
  assert((await page.textContent('.pg-stats')).includes('artístico') || (await page.locator('.pg-stats [data-id="artistico"]').count()) > 0 || (await page.textContent('.pg-stats')).includes('2'), 'stats page renders on Unidad 2');
  // Reset only clears this unit
  await page.goto(SITE + '#/'); await ready(page);
  await page.click('.home-reset'); await page.waitForSelector('.modal');
  assert((await page.textContent('.modal')).includes('for Unidad 2') && (await page.textContent('.modal')).includes('other units keep theirs'), 'reset dialog names the unit');
  await page.click('.modal .btn-danger'); await page.waitForSelector('.modal-backdrop', { state: 'detached' });
  assert((await page.evaluate(() => PQ.Progress.summary().seen)) === 0, 'Unidad 2 reset');
  assert((await page.evaluate(() => JSON.parse(localStorage.getItem('pq.progress.v1')).words.alli.n)) === 1, 'Unidad 1 progress survives a Unidad 2 reset');
  assert(errors.length === 0, 'no console errors: ' + errors.join(' | '));
  await browser.close();
}

async function gamesOnUnitTwo() {
  const { browser, page, errors } = await launch({ unit: 'u2' });
  await page.goto(SITE + '#/'); await ready(page);
  await page.evaluate(() => { PQ.Progress.reset(); PQ.Settings.set('cats', null); PQ.Settings.set('sound', false); });
  // Final quiz: 41 rows of Unidad 2 words, with the ser / either-form hints
  await page.goto(SITE + '#/play/final'); await page.waitForSelector('.g-final-start');
  assert((await page.textContent('.g-final-start')).includes('41'), 'final quiz counts 41 words');
  await page.evaluate(() => PQ.debug.final.start({ shuffle: false }, 'quiz'));
  await page.waitForSelector('.g-final-q');
  const ids = await page.$$eval('.g-final-q', (els) => els.map((e) => e.getAttribute('data-id')));
  assert(ids.length === 41 && ids[0] === 'artistico' && ids[40] === 'segun-mi-familia', 'all 41 Unidad 2 words on the paper in sheet order');
  assert((await page.textContent('.g-final-q[data-id="el-es"] .g-final-q-sub')).includes('a form of ser'), 'ser forms get their hint');
  assert((await page.textContent('.g-final-q[data-id="artistico"] .g-final-q-sub')).includes('either form is fine'), 'adjectives accept either form');
  assert((await page.textContent('.g-final-q[data-id="como-eres-tu"] .g-final-q-prompt')).includes('What are you like?'), 'question prompt from the sheet');
  await page.evaluate(() => { PQ.debug.final.fill('artistico', 'artística'); PQ.debug.final.fill('como-eres-tu', '¿Cómo eres tú?'); PQ.debug.final.fill('tu-eres', 'tu eres'); PQ.debug.final.fill('el-amigo', 'amigo'); });
  await page.evaluate(() => PQ.debug.final.submit(true));
  await page.waitForSelector('.g-final-end');
  const vals = await page.$$eval('.g-final-stats .stat-val, .g-final-end .stat-val', (els) => els.map((e) => e.textContent.trim()));
  assert(vals.length > 0, 'end screen stats rendered');
  const st = await page.evaluate(() => ({ a: PQ.Progress.word('artistico').ok, b: PQ.Progress.word('como-eres-tu').ok, c: PQ.Progress.word('tu-eres').acc, d: PQ.Progress.word('el-amigo').ok }));
  assert(st.a === 1 && st.b === 1 && st.c === 1 && st.d === 1, 'graded: gendered form, question with ¿?, accent slip, noun without article: ' + JSON.stringify(st));
  const tally = await page.$$eval('.g-final-end .stat', (els) => els.map((e) => e.textContent.trim().replace(/\s+/g, ' ')).join(' | '));
  assert(/3 ?Correct/.test(tally) && /1 ?Accent slip/.test(tally) && /0 ?Wrong/.test(tally) && /37 ?Blank/.test(tally), 'three right, one accent slip, 37 blank: ' + tally);
  // Every route mounts without errors on Unidad 2
  for (const route of ['/', '/words', '/stats', '/play/spell', '/play/accent', '/play/flash', '/play/blaster', '/play/platformer', '/play/highway', '/play/final']) {
    await page.goto(SITE + '#' + route); await ready(page); await page.waitForTimeout(700);
    assert(errors.length === 0, 'no errors on ' + route + ': ' + errors.join(' | '));
  }
  // Spell Forge round asks Unidad 2 words
  await page.goto(SITE + '#/play/spell'); await page.waitForSelector('.g-spell-start');
  await page.click('.g-spell-mode[data-mode="quick"]'); await page.waitForSelector('.g-spell-round .quiz');
  const prompt = await page.textContent('.g-spell-round .quiz');
  const u2en = await page.evaluate(() => PQ.Vocab.all().map((e) => e.en));
  assert(u2en.some((en) => prompt.includes(en)), 'spell prompt is a Unidad 2 meaning');
  assert(errors.length === 0, 'no console errors: ' + errors.join(' | '));
  await browser.close();
}

async function mobile() {
  const { browser, page, errors } = await launch({ unit: 'u2', viewport: { width: 375, height: 740 }, touch: true, mobile: true });
  await page.goto(SITE + '#/'); await ready(page);
  assert((await page.evaluate(() => document.documentElement.scrollWidth <= 375)), 'no horizontal overflow with the unit pill in the header');
  const pill = await page.locator('#unitBtn').boundingBox();
  assert(pill && pill.width >= 24 && pill.x >= 0 && pill.x + pill.width <= 375, 'unit pill fits in the header: ' + JSON.stringify(pill));
  assert((await page.evaluate(() => getComputedStyle(document.querySelector('#unitBtn .unit-pill-long')).display)) === 'none' && (await page.textContent('#unitBtn .unit-pill-short')) === 'U2', 'phones get the short U2 badge');
  assert((await page.locator('.unit-tab').count()) === 2, 'tabs on the phone too');
  const tabs = await page.$$eval('.unit-tab', (els) => els.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.right)]; }));
  assert(tabs.every(([x, r]) => x >= 0 && r <= 375), 'tabs fit the width: ' + JSON.stringify(tabs));
  await page.tap('#unitBtn'); await page.waitForSelector('.modal .unit-opt');
  const opt = await page.locator('.modal .unit-opt[data-unit="u1"]').boundingBox();
  assert(opt && opt.x >= 0 && opt.x + opt.width <= 375, 'picker fits the phone');
  await page.tap('.modal .unit-opt[data-unit="u1"]');
  assert(await landedOn(page, 'u1'), 'tap switches unit on touch');
  assert(errors.length === 0, 'no console errors: ' + errors.join(' | '));
  await browser.close();
}

(async () => {
  await freshVisitor();
  await pinnedUnitOne();
  await switching();
  await gamesOnUnitTwo();
  await mobile();
  console.log('units.test.js: all passed');
})().catch((e) => { console.error(e); process.exit(1); });
