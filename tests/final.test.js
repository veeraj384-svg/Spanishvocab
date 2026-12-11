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
    screen: s.screen, kind: s.kind, index: s.index, total: s.total,
    correct: s.correct, slips: s.slips, wrong: s.wrong, skipped: s.skipped, xp: s.xp,
    queue: (s.queue || []).map((e) => e.id),
    answers: (s.answers || []).map((a) => ({ id: a.id, status: a.status, skipped: a.skipped, n: a.n })),
    missed: (s.missed || []).map((a) => a.id),
    accuracy: s.accuracy, recorded: s.recorded, newBest: s.newBest, bonusXp: s.bonusXp, reason: s.reason,
  };
});
const question = (page) => page.evaluate(() => {
  const c = PQ.debug.final.ctl;
  if (!c) return null;
  const q = c.question;
  return { kind: q.kind, id: q.entry.id, canonical: q.canonical, accepted: q.accepted, sub: q.sub || '', prompt: q.prompt, answered: c.answered };
});
const gameStats = (page) => page.evaluate(() => PQ.Progress.gameStats('final'));
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const strip = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Type an answer into the auto-focused quiz input and submit with Enter. */
async function typeAnswer(page, text) {
  await page.waitForSelector('.g-final-mount input:not(:disabled)');
  await page.waitForFunction(() => !!document.activeElement && document.activeElement.matches('.g-final-mount input'), undefined, { timeout: 2000 })
    .catch((e) => { throw new Error('ASSERT: quiz input should be auto-focused (' + e.message.split('\n')[0] + ')'); });
  await page.keyboard.type(text);
  await page.keyboard.press('Enter');
  await page.waitForSelector('.g-final-mount .quiz-feedback');
}
/** Continue past the feedback with Enter (the widget focuses Continue as soon as it grades). */
async function next(page) {
  await page.waitForFunction(() => { const b = document.querySelector('.g-final-mount .quiz-actions .btn-primary'); return !!b && document.activeElement === b; }, undefined, { timeout: 2000 })
    .catch(() => { throw new Error('ASSERT: Continue button should take focus after grading'); });
  const before = await page.evaluate(() => PQ.debug.final.state.answers.length);
  await page.keyboard.press('Enter');
  await page.waitForFunction((n) => { const s = PQ.debug.final.state; return s.screen !== 'round' || (s.index === n + 1 && !!PQ.debug.final.ctl && !PQ.debug.final.ctl.answered); }, before, { timeout: 3000 });
}
/** Skip the current question with the Don't know button. */
async function dontKnow(page) {
  await page.click('.g-final-mount .quiz-actions button:has-text("Don\'t know")');
  await page.waitForSelector('.g-final-mount .quiz-feedback');
}
/**
 * Answer every remaining question of the round. decide(i, q) returns 'correct' | 'accent' | 'wrong' | 'skip'
 * ('accent' falls back to 'correct' for a word without accents).
 */
async function answerAll(page, decide) {
  for (let guard = 0; guard < 60; guard++) {
    const s = await snap(page);
    if (!s || s.screen !== 'round') return;
    const q = await question(page);
    assert(q && q.kind === 'typed', 'every question is typed, got ' + JSON.stringify(q));
    const want = decide(s.index - 1, q);
    if (want === 'skip') await dontKnow(page);
    else if (want === 'wrong') await typeAnswer(page, 'zzz');
    else if (want === 'accent' && strip(q.canonical) !== q.canonical) await typeAnswer(page, strip(q.canonical));
    else await typeAnswer(page, q.canonical);
    await next(page);
  }
  throw new Error('ASSERT: round did not end');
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
  const sheet = await page.evaluate(() => PQ.Vocab.all().map((e) => e.id));
  const ordered = await page.evaluate(() => { PQ.debug.final.start({ shuffle: false }); return PQ.debug.final.state.queue.map((e) => e.id); });
  assert(ordered.length === 41 && ordered.join() === sheet.join(), 'shuffle off: all 41 words in sheet order despite the group filter');
  assert((await question(page)).prompt === 'next to, beside', 'first question is the first word of the sheet');
  const shuffled = await page.evaluate(() => { PQ.debug.final.start({ shuffle: true }); return PQ.debug.final.state.queue.map((e) => e.id); });
  assert(shuffled.length === 41 && new Set(shuffled).size === 41 && shuffled.join() !== sheet.join(), 'shuffle on: every word once, not in sheet order');
  await page.evaluate(() => PQ.Settings.set('cats', null));

  // ---- Round screen: typed only ----
  await page.evaluate(() => PQ.debug.final.showStart());
  await page.click('.g-final-startbtn');
  await page.waitForSelector('.g-final-round .quiz[data-kind="typed"]');
  let s = await snap(page);
  assert(s.screen === 'round' && s.kind === 'quiz' && s.total === 41 && s.index === 1, 'quiz started: ' + JSON.stringify(s));
  assert((await page.locator('.g-final-mount .quiz-option').count()) === 0, 'no multiple-choice options');
  assert((await page.locator('.g-final-mount .quiz-letter').count()) === 0, 'no accent tiles');
  assert((await page.locator('.g-final-mount button:has-text("Hint")').count()) === 0, 'no hint button');
  assert((await page.locator('.g-final-mount button:has-text("Don\'t know")').count()) === 1, 'a Don\'t know button');
  assert((await page.textContent('.g-final-progress-label')).includes('Question 1 of 41'), 'progress label');
  assert((await page.textContent('.g-final-chip')).includes('All 41 words'), 'mode chip');
  assert((await page.evaluate(() => window.__liveIntervals())) === 1, 'round timer interval running');
  assert(await noOverflow(page), 'no horizontal overflow in the round');
  await shot(page, 'desktop-round');

  // a correct answer, an accent slip, a wrong answer and a skip each land in their own counter
  const ids = ['la-mesa', 'alli', 'la-silla', 'el-suelo'];
  await page.evaluate((id) => PQ.debug.final.force(id), ids[0]);
  await typeAnswer(page, 'mesa');                                      // the bare noun is accepted
  assert(await page.locator('.g-final-mount .quiz-feedback.ok').count() === 1, 'bare noun graded correct');
  await next(page);
  await page.evaluate((id) => PQ.debug.final.force(id), ids[1]);
  await typeAnswer(page, 'alli');
  assert(await page.locator('.g-final-mount .quiz-feedback.accent').count() === 1, 'missing accent is an accent slip');
  await next(page);
  await page.evaluate((id) => PQ.debug.final.force(id), ids[2]);
  await typeAnswer(page, 'la mesa');
  assert(await page.locator('.g-final-mount .quiz-feedback.bad').count() === 1, 'wrong word graded wrong');
  await next(page);
  await page.evaluate((id) => PQ.debug.final.force(id), ids[3]);
  await dontKnow(page);
  assert(await page.locator('.g-final-mount .quiz-feedback.bad').count() === 1, 'skip shows the answer');
  await next(page);
  s = await snap(page);
  assert(s.correct === 1 && s.slips === 1 && s.wrong === 1 && s.skipped === 1 && s.index === 5, 'counters: ' + JSON.stringify(s));
  assert(s.answers.map((a) => a.id).join() === ids.join() && s.answers[3].skipped, 'answers recorded in order with the skip flagged');
  assert(new Set(s.queue).size === 41 && ids.every((id) => s.queue.indexOf(id) < 4), 'forcing a word moves it into the slot it is asked in, no repeats');
  const hud = await page.$$eval('.g-final-hud .val', (els) => els.map((e) => e.textContent.trim()));
  assert(hud[0] === '1' && hud[1] === '1' && hud[2] === '2', 'HUD shows correct / slips / missed: ' + hud.join('|'));
  assert((await page.getAttribute('.g-final-progress .bar', 'aria-valuenow')) === '4', 'progress bar follows the answers');
  assert((await page.textContent('.g-final-progress-label')).includes('Question 5 of 41'), 'progress label advances');

  // a word with two forms accepts either one
  await page.evaluate(() => PQ.debug.final.force('nosotros-estamos'));
  const forms = await question(page);
  assert(forms.sub === 'either form is fine' && forms.accepted.includes('nosotras estamos'), 'two-form word accepts either: ' + JSON.stringify(forms));
  await typeAnswer(page, 'nosotras estamos');
  assert(await page.locator('.g-final-mount .quiz-feedback.ok').count() === 1, 'feminine form graded correct');
  await next(page);

  // ---- Quit dialog: Esc asks, Keep going refocuses, leaving discards the attempt ----
  await page.keyboard.press('Escape');
  await page.waitForSelector('.modal-backdrop');
  assert((await page.textContent('.modal-backdrop')).includes('Leave the quiz?'), 'quit dialog title');
  assert((await page.textContent('.modal-backdrop')).includes('5 of 41 answered'), 'quit dialog counts the answers');
  await page.click('.modal-backdrop button:has-text("Keep going")');
  await page.waitForSelector('.modal-backdrop', { state: 'detached' });
  await page.waitForFunction(() => !!document.activeElement && document.activeElement.matches('.g-final-mount input'), undefined, { timeout: 1500 })
    .catch(() => { throw new Error('ASSERT: input refocused after Keep going'); });
  await page.keyboard.press('Escape');
  await page.waitForSelector('.modal-backdrop');
  await page.click('.modal-backdrop .g-final-leave');
  await page.waitForSelector('.g-final-start');
  assert((await gameStats(page)).plays === 0, 'leaving early records no attempt');
  assert((await page.evaluate(() => PQ.Progress.word('la-mesa').n)) === 1, 'answers given before leaving still count toward the word');
  assert((await page.evaluate(() => window.__liveIntervals())) === 0, 'timer stopped on leaving');

  // ---- A full attempt: 35 right, 2 accent slips, 3 wrong, 1 skipped ----
  await page.evaluate(() => PQ.debug.final.start({ shuffle: false }));
  await page.waitForSelector('.g-final-round .quiz');
  // sheet order: 1 allí, 2 aquí (accents), 5 detrás de, 7 encima de, 10 a la derecha (wrong), 25 ustedes están (skipped)
  const plan = (i) => (i === 1 || i === 2 ? 'accent' : i === 5 || i === 7 || i === 10 ? 'wrong' : i === 25 ? 'skip' : 'correct');
  await answerAll(page, plan);
  await page.waitForSelector('.g-final-end');
  s = await snap(page);
  assert(s.screen === 'end' && s.reason === 'complete' && s.recorded, 'attempt complete and recorded: ' + JSON.stringify(s));
  assert(s.correct === 35 && s.slips === 2 && s.wrong === 3 && s.skipped === 1 && s.answers.length === 41, 'tally: ' + JSON.stringify(s));
  assert(Math.abs(s.accuracy - 35 / 41) < 1e-9 && s.bonusXp === 15, '85% earns the +15 bonus');
  assert(s.missed.join() === 'alli,aqui,detras-de,encima-de,a-la-derecha,ustedes-estan', 'missed list in the order asked: ' + s.missed.join());
  await page.waitForTimeout(1000); // score count-up
  assert((await page.textContent('.g-final-bignum')) === '35' && (await page.textContent('.g-final-outof')).includes('/ 41'), 'big score 35 / 41');
  assert((await page.textContent('.g-final-end .eyebrow')).includes('Final quiz ·'), 'end eyebrow names the quiz');
  assert((await page.textContent('.g-final-end h2')).includes('Good work'), 'headline for 85%');
  assert((await page.locator('.g-final-miss').count()) === 6, 'six words to revisit');
  assert((await page.locator('.g-final-miss[data-status="accent"]').count()) === 2, 'two accent slips listed');
  assert((await page.textContent('.g-final-miss[data-id="ustedes-estan"] .g-final-miss-tag')).trim() === 'skipped', 'skipped word tagged');
  assert((await page.textContent('.g-final-miss[data-id="encima-de"]')).includes('zzz'), 'wrong answer shown struck through');
  assert((await page.locator('.g-final-sheet-row').count()) === 41, 'answer sheet lists all 41');
  assert((await page.locator('.g-final-sheet-row[data-status="correct"]').count()) === 35, 'sheet marks the 35 correct');
  assert((await page.locator('.g-final-newbest').count()) === 0, 'a first attempt is not announced as a new best');
  const st1 = await gameStats(page);
  assert(st1.plays === 1 && st1.best === 35 && st1.outOf === 41 && st1.last.correct === 35 && st1.last.slips === 2 && st1.history.length === 1, 'stats after one attempt: ' + JSON.stringify(st1));
  assert((await page.evaluate(() => window.__liveIntervals())) === 0, 'timer stopped at the end');
  assert(await noOverflow(page), 'no horizontal overflow on the end screen');
  await shot(page, 'desktop-end');

  // ---- Practise the missed words: typed again, not recorded ----
  assert((await page.textContent('.g-final-practice')).includes('6 missed words'), 'practice button counts the misses');
  await page.click('.g-final-practice');
  await page.waitForSelector('.g-final-round .quiz');
  s = await snap(page);
  assert(s.kind === 'practice' && s.total === 6 && s.queue.join() === 'alli,aqui,detras-de,encima-de,a-la-derecha,ustedes-estan', 'practice round holds the six missed words');
  assert((await page.textContent('.g-final-chip')).includes('Practice · 6 words'), 'practice chip');
  await answerAll(page, () => 'correct');
  await page.waitForSelector('.g-final-end');
  s = await snap(page);
  assert(s.kind === 'practice' && s.correct === 6 && !s.recorded && s.bonusXp === 0, 'practice result not recorded: ' + JSON.stringify(s));
  assert((await page.textContent('.g-final-end .eyebrow')).includes('Practice round'), 'practice eyebrow');
  assert((await page.locator('.g-final-practice').count()) === 0 && (await page.textContent('.g-final-again')).includes('Take the final quiz'), 'practice end offers the quiz');
  assert((await gameStats(page)).plays === 1, 'practice does not count as an attempt');

  // ---- A perfect second attempt: new best, full marks, +60 ----
  await page.click('.g-final-again');
  await page.waitForSelector('.g-final-round .quiz');
  await answerAll(page, () => 'correct');
  await page.waitForSelector('.g-final-end');
  s = await snap(page);
  assert(s.correct === 41 && s.recorded && s.newBest && s.bonusXp === 60 && s.missed.length === 0, 'perfect attempt: ' + JSON.stringify(s));
  assert((await page.textContent('.g-final-end h2')).includes('Perfect'), 'perfect headline');
  assert((await page.textContent('.g-final-newbest')).includes('New best result'), 'new best announced on a later attempt');
  assert((await page.locator('.g-final-clean').count()) === 1 && (await page.locator('.g-final-practice').count()) === 0, 'nothing to revisit');
  const st2 = await gameStats(page);
  assert(st2.plays === 2 && st2.best === 41 && st2.history.length === 2 && st2.history[0].correct === 41 && st2.history[1].correct === 35, 'history newest first: ' + JSON.stringify(st2.history));

  // ---- Start screen and home reflect the attempts ----
  await page.evaluate(() => PQ.debug.final.showStart());
  await page.waitForSelector('.g-final-start');
  const stats2 = await page.$$eval('.g-final-hero-stats .stat-val', (els) => els.map((e) => e.textContent.trim()));
  assert(stats2.join('|') === '41 / 41|2|41 / 41', 'start screen stats: ' + stats2.join('|'));
  assert((await page.locator('.g-final-attempt').count()) === 2 && (await page.textContent('.g-final-attempt.is-latest')).includes('41'), 'attempt history, latest first');
  await shot(page, 'desktop-start-after');
  // the shuffle preference is remembered and used by the Start button
  await page.click('.g-final-toggle');
  assert(!(await page.locator('.g-final-toggle input').isChecked()), 'shuffle toggled off');
  assert((await page.evaluate(() => JSON.parse(localStorage.getItem('pq.final.v1')).shuffle)) === false, 'shuffle preference saved');
  await page.click('.g-final-startbtn');
  await page.waitForSelector('.g-final-round .quiz');
  assert((await snap(page)).queue.join() === sheet.join(), 'Start uses the saved sheet-order preference');
  await page.evaluate(() => PQ.debug.final.showStart());
  await page.click('.g-final-toggle');
  await page.goto(SITE + '#/');
  await page.waitForSelector('.exam-card');
  const banner = await page.textContent('.exam-card');
  assert(banner.includes('Best 41 / 41') && banner.includes('2 attempts') && banner.includes('Take it again'), 'home banner shows the best: ' + banner.replace(/\s+/g, ' '));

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
  assert(await page.evaluate(() => !PQ.debug.final.mounted && !document.querySelector('.g-final')), 'unmounted cleanly');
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
  await page.waitForSelector('.g-final-round .quiz[data-kind="typed"]');
  assert(await noOverflow(page), 'round fits 390px');
  // the title row keeps Quit on the same line as the title
  const [titleBox, quitBox] = await page.evaluate(() => ['.g-final-round .game-title', '.g-final-round .game-topbar .btn'].map((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return [r.top, r.bottom]; }));
  assert(Math.abs(titleBox[0] - quitBox[0]) < 20, 'Quit sits level with the title');
  await page.evaluate(() => PQ.debug.final.force('tu-estas'));
  await typeAnswer(page, 'tu estas');
  assert(await page.locator('.g-final-mount .quiz-feedback.accent').count() === 1, 'accent slip on touch');
  await next(page);
  await page.evaluate(() => PQ.debug.final.force('el-raton'));
  await page.waitForSelector('.g-final-mount input:not(:disabled)');
  await page.waitForFunction(() => !!document.activeElement && document.activeElement.matches('.g-final-mount input'), undefined, { timeout: 2000 });
  await page.keyboard.type('el rat');
  await page.tap('.g-final-mount .accent-key:has-text("ó")');
  await page.keyboard.type('n');
  assert((await page.inputValue('.g-final-mount input')) === 'el ratón', 'accent key inserts at the caret');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.g-final-mount .quiz-feedback.ok');
  await shot(page, 'mobile-feedback');
  await next(page);
  // Quit via the button and leave
  await page.tap('.g-final-round .game-topbar .btn');
  await page.waitForSelector('.modal-backdrop');
  await page.tap('.modal-backdrop .g-final-leave');
  await page.waitForSelector('.g-final-start');

  // a whole attempt on touch, then the end screen fits and the actions stack full width
  await page.evaluate(() => PQ.debug.final.start({ shuffle: false }));
  await page.waitForSelector('.g-final-round .quiz');
  await answerAll(page, (i) => (i % 10 === 3 ? 'wrong' : 'correct'));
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
