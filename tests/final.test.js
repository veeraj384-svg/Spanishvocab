/* Final Quiz — Playwright test.   Run: node tests/final.test.js
   Screenshots go to $PQ_SHOTS (defaults to the OS temp dir). */
const os = require('os');
const path = require('path');
const { launch, assert, SITE } = require('./helpers');

const SHOTS = process.env.PQ_SHOTS || os.tmpdir();
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, 'final-' + name + '.png'), fullPage: true });

/* ---------- helpers that talk to PQ.debug.final ---------- */
const snap = (page) => page.evaluate(() => {
  const s = PQ.debug.final.state;
  if (!s) return null;
  return {
    screen: s.screen, kind: s.kind, total: s.total,
    correct: s.correct, slips: s.slips, wrong: s.wrong, blank: s.blank, xp: s.xp,
    rows: (s.rows || []).map((r) => r.entry.id),
    answers: (s.answers || []).map((a) => ({ id: a.id, status: a.status, skipped: a.skipped, n: a.n, input: a.input })),
    missed: (s.missed || []).map((a) => a.id),
    accuracy: s.accuracy, recorded: s.recorded, newBest: s.newBest, bonusXp: s.bonusXp, reason: s.reason,
  };
});
const gameStats = (page) => page.evaluate(() => PQ.Progress.gameStats('final'));
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const strip = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
const SHEET = (page) => page.evaluate(() => PQ.Vocab.all().map((e) => ({ id: e.id, canonical: e.answers[0] })));

/**
 * Fill every box of the paper through the debug hook. decide(i, word) returns 'correct' | 'accent' | 'wrong' | 'blank'
 * ('accent' falls back to 'correct' for a word without accents).
 */
async function fillPaper(page, decide) {
  const rows = await page.evaluate(() => PQ.debug.final.state.rows.map((r) => ({ id: r.entry.id, canonical: r.q.canonical })));
  for (let i = 0; i < rows.length; i++) {
    const want = decide(i, rows[i]);
    const value = want === 'blank' ? '' : want === 'wrong' ? 'zzz' : want === 'accent' ? strip(rows[i].canonical) : rows[i].canonical;
    assert(await page.evaluate(([id, v]) => PQ.debug.final.fill(id, v), [rows[i].id, value]), 'filled ' + rows[i].id);
  }
}
async function submitPaper(page) {
  await page.click('.g-final-submit');
  await page.waitForSelector('.g-final-end', { timeout: 4000 });
}

async function desktop() {
  const { browser, page, errors } = await launch({ viewport: { width: 1280, height: 800 } });
  await page.addInitScript(() => {
    const live = new Set();
    const si = window.setInterval, ci = window.clearInterval;
    window.setInterval = function () { const id = si.apply(window, arguments); live.add(id); return id; };
    window.clearInterval = function (id) { live.delete(id); return ci.call(window, id); };
    window.__liveIntervals = () => live.size;
  });
  await page.goto(SITE + '#/');
  await page.waitForSelector('.exam-card');
  await page.evaluate(() => { PQ.Progress.reset(); PQ.Settings.set('cats', null); PQ.Settings.set('sound', false); });
  await page.goto(SITE + '#/'); await page.waitForSelector('.exam-card');

  // ---- Home: the quiz sits under the games, not among the game cards ----
  assert((await page.locator('.game-card').count()) === 6, 'six game cards stay in the grid');
  assert((await page.locator('.exam-card').count()) === 1, 'one final quiz banner');
  assert((await page.getAttribute('.exam-card', 'href')) === '#/play/final', 'banner links to the quiz');
  assert((await page.textContent('.exam-card')).includes('Not taken yet'), 'banner says the quiz has not been taken');
  const reg = await page.evaluate(() => { const g = PQ.Games.get('final'); return g && [g.name, g.icon, g.exam, g.order].join('|'); });
  assert(reg === 'Final Quiz|🎓|true|9', 'registration: ' + reg);

  // ---- Start screen ----
  await page.click('.exam-card');
  await page.waitForSelector('.g-final-start');
  assert((await page.locator('.g-final-groups .chip').count()) === 6, 'all six groups listed');
  assert(await page.locator('.g-final-toggle input').isChecked(), 'shuffle defaults to on');
  const heroStats = await page.$$eval('.g-final-hero-stats .stat-val', (els) => els.map((e) => e.textContent.trim()));
  assert(heroStats.join('|') === '—|0|—', 'fresh stats: ' + heroStats.join('|'));
  assert((await page.locator('.g-final-past').count()) === 0, 'no attempt history yet');
  await page.waitForFunction(() => document.activeElement && document.activeElement.classList.contains('g-final-startbtn'), undefined, { timeout: 1500 })
    .catch(() => { throw new Error('ASSERT: Start button takes focus'); });
  await shot(page, 'desktop-start');

  // ---- The group filter does not apply; shuffle off gives the sheet order ----
  await page.evaluate(() => PQ.Settings.set('cats', ['g2']));
  const sheet = await SHEET(page);
  const sheetIds = sheet.map((w) => w.id);
  const ordered = await page.evaluate(() => { PQ.debug.final.start({ shuffle: false }); return PQ.debug.final.state.rows.map((r) => r.entry.id); });
  assert(ordered.length === 41 && ordered.join() === sheetIds.join(), 'shuffle off: all 41 words in sheet order despite the group filter');
  const shuffled = await page.evaluate(() => { PQ.debug.final.start({ shuffle: true }); return PQ.debug.final.state.rows.map((r) => r.entry.id); });
  assert(shuffled.length === 41 && new Set(shuffled).size === 41 && shuffled.join() !== sheetIds.join(), 'shuffle on: every word once, not in sheet order');
  await page.evaluate(() => PQ.Settings.set('cats', null));

  // ---- The paper: every question on one page, typed boxes only, one Submit ----
  await page.evaluate(() => PQ.debug.final.showStart());
  await page.click('.g-final-startbtn');
  await page.waitForSelector('.g-final-round .g-final-paper');
  let s = await snap(page);
  assert(s.screen === 'round' && s.kind === 'quiz' && s.total === 41, 'quiz started: ' + JSON.stringify(s));
  assert((await page.locator('.g-final-q').count()) === 41, 'all 41 questions on the page');
  assert((await page.locator('.g-final-q input.g-final-input').count()) === 41, 'one answer box per question');
  assert((await page.locator('.g-final-round .quiz-option, .g-final-round .quiz-letter, .g-final-round button:has-text("Hint"), .g-final-round button:has-text("Don\'t know")').count()) === 0, 'no choices, tiles, hints or skip buttons');
  assert((await page.locator('.g-final-submit').count()) === 1 && (await page.textContent('.g-final-submit')).includes('Submit all 41'), 'exactly one Submit button');
  const prompts = await page.$$eval('.g-final-q-prompt', (els) => els.map((e) => e.firstChild.textContent));
  assert(prompts.length === 41 && new Set(prompts).size >= 40, 'every row shows its English prompt');
  assert((await page.textContent('.g-final-q[data-id="nosotros-estamos"] .g-final-q-sub')) === 'either form is fine', 'two-form word says either form is fine');
  assert((await page.textContent('.g-final-q[data-id="estar"] .g-final-q-sub')) === 'a form of estar', 'estar rows carry the estar hint');
  assert((await page.textContent('.g-final-progress-label')) === '0 of 41 answered', 'nothing answered yet');
  assert((await page.textContent('.g-final-chip')).includes('All 41 words'), 'mode chip');
  assert((await page.evaluate(() => window.__liveIntervals())) === 1, 'timer interval running');
  assert(await page.evaluate(() => document.body.classList.contains('g-final-paper-open')), 'paper flag on body lifts the dock');
  assert(await noOverflow(page), 'no horizontal overflow on the paper');
  await shot(page, 'desktop-paper');

  // the first box is focused for a keyboard user; Enter walks down the paper, never submits
  await page.waitForFunction(() => document.activeElement && document.activeElement.matches('.g-final-q[data-n="1"] input'), undefined, { timeout: 1500 })
    .catch(() => { throw new Error('ASSERT: first answer box focused'); });
  const first = await page.evaluate(() => PQ.debug.final.state.rows[0].q.canonical);
  await page.keyboard.type(first);
  await page.keyboard.press('Enter');
  assert(await page.evaluate(() => document.activeElement && document.activeElement.matches('.g-final-q[data-n="2"] input')), 'Enter moves to box 2');
  assert((await snap(page)).screen === 'round', 'Enter does not submit');
  assert((await page.textContent('.g-final-progress-label')) === '1 of 41 answered', 'count follows typing');
  assert(await page.evaluate(() => document.querySelector('.g-final-q[data-n="1"]').classList.contains('is-filled')), 'filled row is marked');
  // backtick adds the accent to the letter before the caret
  await page.keyboard.type('alli');
  await page.keyboard.press('`');
  assert((await page.inputValue('.g-final-q[data-n="2"] input')) === 'allí', 'backtick toggles the accent in a box');
  // the shared accent keys write into the focused box
  await page.keyboard.press('Enter');
  await page.keyboard.type('el rat');
  await page.click('.g-final-keys .accent-key:has-text("ó")');
  await page.keyboard.type('n');
  assert((await page.inputValue('.g-final-q[data-n="3"] input')) === 'el ratón', 'shared accent key inserts at the caret of the active box');
  assert(await page.evaluate(() => document.activeElement && document.activeElement.matches('.g-final-q[data-n="3"] input')), 'focus stays in the box after an accent key');
  // answers can be changed before submitting
  await page.fill('.g-final-q[data-n="3"] input', '');
  assert((await page.textContent('.g-final-progress-label')) === '2 of 41 answered', 'clearing a box lowers the count');
  // Quit dialog: nothing graded yet
  await page.keyboard.press('Escape');
  await page.waitForSelector('.modal-backdrop');
  assert((await page.textContent('.modal-backdrop')).includes('Leave the quiz?') && (await page.textContent('.modal-backdrop')).includes('2 of 41 answered'), 'quit dialog counts the answers');
  await page.click('.modal-backdrop button:has-text("Keep going")');
  await page.waitForSelector('.modal-backdrop', { state: 'detached' });
  await page.keyboard.press('Escape');
  await page.waitForSelector('.modal-backdrop');
  await page.click('.modal-backdrop .g-final-leave');
  await page.waitForSelector('.g-final-start');
  assert((await gameStats(page)).plays === 0 && (await page.evaluate(() => PQ.Progress.totals().answers)) === 0, 'leaving grades nothing and records no attempt');
  assert((await page.evaluate(() => window.__liveIntervals())) === 0, 'timer stopped on leaving');
  assert(!(await page.evaluate(() => document.body.classList.contains('g-final-paper-open'))), 'paper flag cleared');

  // ---- Submitting with blanks asks first; "Fill them in" jumps to the first blank ----
  await page.evaluate(() => PQ.debug.final.start({ shuffle: false }));
  await page.waitForSelector('.g-final-paper');
  await fillPaper(page, (i) => (i === 4 || i === 30 ? 'blank' : 'correct'));
  assert((await page.textContent('.g-final-progress-label')) === '39 of 41 answered', 'two boxes blank');
  assert(!(await page.evaluate(() => document.querySelector('.g-final-submit').classList.contains('is-ready'))), 'Submit not highlighted while boxes are blank');
  await page.click('.g-final-submit');
  await page.waitForSelector('.modal-backdrop');
  assert((await page.textContent('.modal-backdrop')).includes('2 blank answers'), 'blank dialog counts the blanks');
  await page.click('.modal-backdrop .g-final-fill');
  await page.waitForSelector('.modal-backdrop', { state: 'detached' });
  await page.waitForFunction(() => document.activeElement && document.activeElement.matches('.g-final-q[data-n="5"] input'), undefined, { timeout: 1500 })
    .catch(() => { throw new Error('ASSERT: Fill them in focuses the first blank box'); });
  await page.keyboard.type(sheet[4].canonical);
  // Ctrl+Enter also hands the paper in (one blank left → the dialog again → submit anyway)
  await page.keyboard.press('Control+Enter');
  await page.waitForSelector('.modal-backdrop');
  assert((await page.textContent('.modal-backdrop')).includes('1 blank answer'), 'one blank left');
  await page.click('.modal-backdrop .g-final-submit-anyway');
  await page.waitForSelector('.g-final-end');
  s = await snap(page);
  assert(s.correct === 40 && s.blank === 1 && s.wrong === 0 && s.answers[30].skipped && s.answers[30].input === '', 'blank graded as missed: ' + JSON.stringify({ c: s.correct, b: s.blank, w: s.wrong }));
  assert((await page.textContent('.g-final-miss[data-id="' + sheetIds[30] + '"] .g-final-miss-tag')).trim() === 'blank', 'blank tagged on the end screen');
  assert((await gameStats(page)).plays === 1, 'the attempt is recorded');

  // ---- A full attempt graded in one go: 35 right, 2 accent slips, 3 wrong, 1 blank ----
  await page.evaluate(() => PQ.debug.final.start({ shuffle: false }));
  await page.waitForSelector('.g-final-paper');
  // sheet order: 1 allí, 2 aquí (accents), 5 detrás de, 7 encima de, 10 a la derecha (wrong), 25 ustedes están (blank)
  await fillPaper(page, (i) => (i === 1 || i === 2 ? 'accent' : i === 5 || i === 7 || i === 10 ? 'wrong' : i === 25 ? 'blank' : 'correct'));
  assert((await page.textContent('.g-final-progress-label')) === '40 of 41 answered', 'forty boxes filled');
  const answersBefore = await page.evaluate(() => PQ.Progress.totals().answers);
  await page.click('.g-final-submit');
  await page.waitForSelector('.modal-backdrop');
  await page.click('.modal-backdrop .g-final-submit-anyway');
  await page.waitForSelector('.g-final-end');
  s = await snap(page);
  assert(s.screen === 'end' && s.reason === 'complete' && s.recorded, 'attempt complete and recorded: ' + JSON.stringify(s));
  assert(s.correct === 35 && s.slips === 2 && s.wrong === 3 && s.blank === 1 && s.answers.length === 41, 'tally: ' + JSON.stringify(s));
  assert(Math.abs(s.accuracy - 35 / 41) < 1e-9 && s.bonusXp === 15, '85% earns the +15 bonus');
  assert(s.missed.join() === 'alli,aqui,detras-de,encima-de,a-la-derecha,ustedes-estan', 'missed list in paper order: ' + s.missed.join());
  assert((await page.evaluate(() => PQ.Progress.totals().answers)) === answersBefore + 41, 'every word recorded once on submit');
  assert((await page.evaluate(() => PQ.Progress.word('alli').acc === 1 && PQ.Progress.word('encima-de').wrong === 1 && PQ.Progress.word('la-mesa').ok >= 1)), 'per-word progress reflects the grading');
  await page.waitForTimeout(1000); // score count-up
  assert((await page.textContent('.g-final-bignum')) === '35' && (await page.textContent('.g-final-outof')).includes('/ 41'), 'big score 35 / 41');
  assert((await page.textContent('.g-final-end .eyebrow')).includes('Final quiz ·'), 'end eyebrow names the quiz');
  assert((await page.textContent('.g-final-end h2')).includes('Good work'), 'headline for 85%');
  assert((await page.locator('.g-final-miss').count()) === 6, 'six words to revisit');
  assert((await page.locator('.g-final-miss[data-status="accent"]').count()) === 2, 'two accent slips listed');
  assert((await page.locator('.g-final-miss[data-id="alli"] .d-accent').count()) >= 1, 'accent slip shows the letter-by-letter diff');
  assert((await page.textContent('.g-final-miss[data-id="ustedes-estan"] .g-final-miss-tag')).trim() === 'blank', 'blank word tagged');
  assert((await page.textContent('.g-final-miss[data-id="encima-de"]')).includes('zzz'), 'wrong answer shown struck through');
  assert((await page.locator('.g-final-sheet-row').count()) === 41, 'marked paper lists all 41');
  assert((await page.locator('.g-final-sheet-row[data-status="correct"]').count()) === 35, 'paper marks the 35 correct');
  assert((await page.locator('.g-final-newbest').count()) === 0, 'a lower second attempt is not a new best');
  const st1 = await gameStats(page);
  assert(st1.plays === 2 && st1.best === 40 && st1.outOf === 41 && st1.last.correct === 35 && st1.last.slips === 2 && st1.history.length === 2, 'stats after two attempts: ' + JSON.stringify(st1));
  assert((await page.evaluate(() => window.__liveIntervals())) === 0, 'timer stopped at the end');
  assert(await noOverflow(page), 'no horizontal overflow on the end screen');
  await shot(page, 'desktop-end');

  // ---- Practise the missed words: a shorter paper, not recorded ----
  assert((await page.textContent('.g-final-practice')).includes('6 missed words'), 'practice button counts the misses');
  await page.click('.g-final-practice');
  await page.waitForSelector('.g-final-paper');
  s = await snap(page);
  assert(s.kind === 'practice' && s.total === 6 && s.rows.join() === 'alli,aqui,detras-de,encima-de,a-la-derecha,ustedes-estan', 'practice paper holds the six missed words');
  assert((await page.textContent('.g-final-chip')).includes('Practice · 6 words') && (await page.textContent('.g-final-submit')).includes('Submit all 6'), 'practice chip and button');
  await fillPaper(page, () => 'correct');
  assert(await page.evaluate(() => document.querySelector('.g-final-submit').classList.contains('is-ready')), 'Submit highlighted once every box is filled');
  await submitPaper(page);
  s = await snap(page);
  assert(s.kind === 'practice' && s.correct === 6 && !s.recorded && s.bonusXp === 0, 'practice result not recorded: ' + JSON.stringify(s));
  assert((await page.textContent('.g-final-end .eyebrow')).includes('Practice round'), 'practice eyebrow');
  assert((await page.locator('.g-final-practice').count()) === 0 && (await page.textContent('.g-final-again')).includes('Take the final quiz'), 'practice end offers the quiz');
  assert((await gameStats(page)).plays === 2, 'practice does not count as an attempt');

  // ---- A perfect attempt: new best, full marks, +60 ----
  await page.click('.g-final-again');
  await page.waitForSelector('.g-final-paper');
  await fillPaper(page, () => 'correct');
  await submitPaper(page);
  s = await snap(page);
  assert(s.correct === 41 && s.recorded && s.newBest && s.bonusXp === 60 && s.missed.length === 0, 'perfect attempt: ' + JSON.stringify(s));
  assert((await page.textContent('.g-final-end h2')).includes('Perfect'), 'perfect headline');
  assert((await page.textContent('.g-final-newbest')).includes('New best result'), 'new best announced on a later attempt');
  assert((await page.locator('.g-final-clean').count()) === 1 && (await page.locator('.g-final-practice').count()) === 0, 'nothing to revisit');
  const st2 = await gameStats(page);
  assert(st2.plays === 3 && st2.best === 41 && st2.history.length === 3 && st2.history[0].correct === 41 && st2.history[1].correct === 35, 'history newest first: ' + JSON.stringify(st2.history));

  // ---- Start screen and home reflect the attempts ----
  await page.evaluate(() => PQ.debug.final.showStart());
  await page.waitForSelector('.g-final-start');
  const stats2 = await page.$$eval('.g-final-hero-stats .stat-val', (els) => els.map((e) => e.textContent.trim()));
  assert(stats2.join('|') === '41 / 41|3|41 / 41', 'start screen stats: ' + stats2.join('|'));
  assert((await page.locator('.g-final-attempt').count()) === 3 && (await page.textContent('.g-final-attempt.is-latest')).includes('41'), 'attempt history, latest first');
  await shot(page, 'desktop-start-after');
  // the shuffle preference is remembered and used by the Start button
  await page.click('.g-final-toggle');
  assert(!(await page.locator('.g-final-toggle input').isChecked()), 'shuffle toggled off');
  assert((await page.evaluate(() => JSON.parse(localStorage.getItem('pq.final.v1')).shuffle)) === false, 'shuffle preference saved');
  await page.click('.g-final-startbtn');
  await page.waitForSelector('.g-final-paper');
  assert((await snap(page)).rows.join() === sheetIds.join(), 'Start uses the saved sheet-order preference');
  await page.evaluate(() => PQ.debug.final.showStart());
  await page.click('.g-final-toggle');
  await page.goto(SITE + '#/');
  await page.waitForSelector('.exam-card');
  const banner = await page.textContent('.exam-card');
  assert(banner.includes('Best 41 / 41') && banner.includes('3 attempts') && banner.includes('Take it again'), 'home banner shows the best: ' + banner.replace(/\s+/g, ' '));

  // ---- With music on (the default for a real visitor), the quiz page must still render: from the banner and on a direct load ----
  await page.evaluate(() => PQ.Settings.set('music', true));
  await page.click('.exam-card');
  await page.waitForSelector('.g-final-start', { timeout: 3000 }).catch(() => { throw new Error('ASSERT: quiz page renders with music on (banner click)'); });
  assert((await page.evaluate(() => PQ.Music.style('final') === PQ.Music.STYLES.final && !!PQ.Music.STYLES.final.file)), 'the quiz has its own music style');
  await page.goto(SITE + '#/'); await page.waitForSelector('.exam-card');
  await page.evaluate(() => { location.hash = '#/play/final'; });
  await page.waitForSelector('.g-final-start', { timeout: 3000 }).catch(() => { throw new Error('ASSERT: quiz page renders with music on (direct hash load)'); });
  assert((await page.evaluate(() => PQ.Music.style('no-such-page') === PQ.Music.STYLES.site)), 'an unknown page falls back to the site music');
  await page.evaluate(() => PQ.Settings.set('music', false));
  await page.goto(SITE + '#/'); await page.waitForSelector('.exam-card');

  // ---- Unmount leaves nothing behind ----
  assert(await page.evaluate(() => !PQ.debug.final.mounted && !document.querySelector('.g-final') && !document.body.classList.contains('g-final-paper-open')), 'unmounted cleanly');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  assert((await page.locator('.modal-backdrop').count()) === 0, 'no quit dialog once unmounted');
  assert((await page.evaluate(() => window.__liveIntervals())) === 0, 'no interval left running');

  assert(errors.length === 0, 'no console errors: ' + errors.join(' | '));
  await browser.close();
  console.log('desktop ok');
}

async function mobile() {
  const { browser, page, errors } = await launch({ viewport: { width: 390, height: 844 }, touch: true, mobile: true });
  await page.goto(SITE + '#/');
  await page.waitForSelector('.exam-card');
  await page.evaluate(() => { PQ.Progress.reset(); PQ.Settings.set('sound', false); });
  assert(await noOverflow(page), 'home fits 390px with the banner');
  await page.tap('.exam-card');
  await page.waitForSelector('.g-final-start');
  assert(await noOverflow(page), 'start screen fits 390px');
  const btn = await page.$eval('.g-final-startbtn', (b) => b.getBoundingClientRect().height);
  assert(btn >= 44, 'Start button is finger-sized: ' + btn);
  await shot(page, 'mobile-start');

  await page.tap('.g-final-startbtn');
  await page.waitForSelector('.g-final-round .g-final-paper');
  assert(await noOverflow(page), 'paper fits 390px');
  assert((await page.locator('.g-final-q').count()) === 41, 'all 41 rows on the phone too');
  assert(!(await page.evaluate(() => document.activeElement && document.activeElement.matches('.g-final-input'))), 'no box auto-focused on touch (keyboard stays down)');
  // the sticky bar and its Submit stay on screen while the paper scrolls; the dock sits above the bar
  await page.evaluate(() => window.scrollTo(0, 600));
  await page.waitForTimeout(200);
  const geo = await page.evaluate(() => {
    const bar = document.querySelector('.g-final-submitbar').getBoundingClientRect();
    const dock = document.querySelector('.game-dock').getBoundingClientRect();
    const btn = document.querySelector('.g-final-submit').getBoundingClientRect();
    return { barBottom: bar.bottom, barTop: bar.top, dockBottom: dock.bottom, btnH: btn.height, vh: window.innerHeight };
  });
  assert(geo.barBottom <= geo.vh + 1 && geo.barTop >= 0, 'Submit bar visible mid-scroll: ' + JSON.stringify(geo));
  assert(geo.dockBottom <= geo.barTop + 1, 'game dock lifted above the Submit bar: ' + JSON.stringify(geo));
  assert(geo.btnH >= 44, 'Submit button is finger-sized');
  // typing on touch: a box, the shared accent key, Enter to the next box
  await page.tap('.g-final-q[data-n="1"] input');
  await page.keyboard.type('tu estas');
  await page.tap('.g-final-keys .accent-key:has-text("á")');
  assert((await page.inputValue('.g-final-q[data-n="1"] input')) === 'tu estasá', 'accent key writes into the tapped box');
  await page.fill('.g-final-q[data-n="1"] input', 'tú estás');
  await page.keyboard.press('Enter');
  assert(await page.evaluate(() => document.activeElement && document.activeElement.matches('.g-final-q[data-n="2"] input')), 'Enter moves to the next box on touch');
  await shot(page, 'mobile-paper');
  // Quit via the button and leave
  await page.tap('.g-final-round .game-topbar .btn');
  await page.waitForSelector('.modal-backdrop');
  await page.tap('.modal-backdrop .g-final-leave');
  await page.waitForSelector('.g-final-start');

  // a whole attempt on touch, then the end screen fits and the actions stack full width
  await page.evaluate(() => PQ.debug.final.start({ shuffle: false }));
  await page.waitForSelector('.g-final-paper');
  await fillPaper(page, (i) => (i % 10 === 3 ? 'wrong' : 'correct'));
  await page.tap('.g-final-submit');
  await page.waitForSelector('.g-final-end');
  const s = await snap(page);
  assert(s.correct === 37 && s.wrong === 4 && s.recorded, 'mobile attempt: ' + JSON.stringify(s));
  assert(await noOverflow(page), 'end screen fits 390px');
  const widths = await page.$$eval('.g-final-actions .btn', (els) => els.map((b) => Math.round(b.getBoundingClientRect().width)));
  assert(widths.length === 3 && widths.every((w) => Math.abs(w - widths[0]) < 4), 'end actions stack at full width: ' + widths.join('|'));
  await shot(page, 'mobile-end');

  assert(errors.length === 0, 'no console errors: ' + errors.join(' | '));
  await browser.close();
  console.log('mobile ok');
}

(async () => {
  try {
    await desktop();
    await mobile();
    console.log('ALL PASS: tests/final.test.js');
  } catch (e) {
    console.error('FAIL:', e && e.stack || e);
    process.exit(1);
  }
})();
