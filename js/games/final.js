/* ============================================================
   SPANISH VOCAB — Final Quiz  (game id: 'final')
   The whole sheet in one sitting: every word once, typed from the
   English with every accent in place. No multiple choice, no accent
   tiles, no hints. Your group filter does not apply here.

   Rounds
     quiz      all words, once each, shuffled (or in sheet order).
               Recorded as an attempt: best / last / history.
     practice  only the words missed in the attempt just finished,
               typed again. Not recorded as an attempt.

   Result     correct out of total. An accent slip (letters right,
              accents wrong) is counted separately from a wrong or
              skipped answer, but neither is a mark.
   ============================================================ */
(function () {
  'use strict';

  const PQ = window.PQ;
  const { Vocab, Text, Progress, Quiz, QuizUI, UI, Sound, Speech, Store, Rand } = PQ;
  const h = UI.h;

  const ID = 'final';
  const PREF_KEY = 'pq.final.v1';   // remembered start-screen options (shuffle)
  const HISTORY_MAX = 8;            // attempts kept for the start screen
  const BONUS = [[1, 60], [0.9, 30], [0.75, 15]]; // completion XP by accuracy (first match wins)
  const ACCENT = 'var(--c-lav)';

  let view = null;
  let state = null;
  let ctl = null;
  let els = {};

  /* ---------- tiny helpers ---------- */
  function prefs() { return Object.assign({ shuffle: true }, Store.get(PREF_KEY, {})); }
  function savePref(key, value) { const p = prefs(); p[key] = value; Store.set(PREF_KEY, p); }
  function fmt(n) { return Number(n || 0).toLocaleString('en-US'); }
  function pct(frac) { return Math.round(frac * 100); }
  function stat(val, label) { return h('div.stat', null, h('div.stat-val', null, val), h('div.stat-label', null, label)); }
  function uniqById(entries) { const seen = new Set(); return entries.filter((e) => e && !seen.has(e.id) && seen.add(e.id)); }
  function total() { return Vocab.all().length; }
  function fmtDate(ts) {
    try { return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); } catch (e) { return ''; }
  }
  function stats() { return Progress.gameStats(ID); }
  /** "38 / 41" for a stored attempt, or a dash. */
  function fmtScore(correct, outOf) { return correct == null ? '—' : correct + ' / ' + (outOf || total()); }

  function later(fn, ms) {
    const id = setTimeout(() => { if (!view) return; view.timeouts.delete(id); fn(); }, ms);
    view.timeouts.add(id);
    return id;
  }
  function tween(ms, step) {
    const t0 = performance.now();
    let id = 0;
    const tick = (t) => {
      view.rafs.delete(id);
      const k = Math.min(1, (t - t0) / ms);
      step(1 - Math.pow(1 - k, 3));
      if (k < 1) { id = requestAnimationFrame(tick); view.rafs.add(id); }
    };
    id = requestAnimationFrame(tick); view.rafs.add(id);
    return () => { cancelAnimationFrame(id); view.rafs.delete(id); };
  }
  function onDoc(type, fn) { document.addEventListener(type, fn); view.docListeners.push([type, fn]); }
  function replayClass(el, cls) { if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }

  function destroyCtl() { if (ctl) { try { ctl.destroy(); } catch (e) { /* already gone */ } ctl = null; } }
  function closeModal() { if (view && view.modal) { const m = view.modal; view.modal = null; m.close(); } }
  function cancelPending() {
    if (!view) return;
    view.timeouts.forEach(clearTimeout); view.timeouts.clear();
    view.rafs.forEach(cancelAnimationFrame); view.rafs.clear();
    els.endTween = null;
  }
  /** Keyboard back on the live question after a dialog: the input while open, Continue once graded. */
  function refocusQuestion() {
    if (!view || !state || state.screen !== 'round' || view.modal || !els.mount) return;
    const target = ctl && !ctl.answered ? els.mount.querySelector('input:not(:disabled)') : els.mount.querySelector('.quiz-actions .btn-primary');
    if (target && document.activeElement !== target) { try { target.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  }
  function stopTimer() { if (view && view.timerId) { clearInterval(view.timerId); view.timerId = null; } }
  function startTimer() { stopTimer(); view.timerId = setInterval(updateTimer, 500); updateTimer(); }
  /** Seconds in the round, excluding time in a hidden tab. */
  function elapsedSec() {
    if (!state || !state.t0) return 0;
    const now = state.pausedAt == null ? performance.now() : state.pausedAt;
    return Math.max(0, (now - state.t0 - state.paused) / 1000);
  }
  function updateTimer() { if (els.time) els.time.textContent = UI.fmtTime(elapsedSec()); }
  function onVisibility() {
    if (!state || state.screen !== 'round') return;
    if (document.hidden) { if (state.pausedAt == null) state.pausedAt = performance.now(); }
    else if (state.pausedAt != null) { state.paused += performance.now() - state.pausedAt; state.pausedAt = null; }
  }
  /** Esc asks to leave a round. */
  function onDocKey(e) {
    if (!state || view.modal || e.metaKey || e.ctrlKey || e.altKey) return;
    if (state.screen === 'round' && e.key === 'Escape') { e.preventDefault(); confirmQuit(); }
  }

  /* ------------------------------------------------------------
     Rounds
     ------------------------------------------------------------ */
  /** The words of a round: the missed list for a practice round, else the whole sheet (whatever the group filter says). */
  function buildQueue(kind, opts) {
    if (kind === 'practice') {
      const list = uniqById((opts.entries || []).map((e) => (typeof e === 'string' ? Vocab.byId(e) : e)));
      if (list.length) return { kind, queue: list };
    }
    const all = Vocab.all();
    const shuffle = opts.shuffle != null ? !!opts.shuffle : prefs().shuffle !== false;
    return { kind: 'quiz', queue: shuffle ? Rand.shuffle(all) : all.slice() };
  }

  function startRound(kind, opts) {
    if (!view) return;
    opts = opts || {};
    closeModal(); destroyCtl(); stopTimer(); cancelPending();
    const built = buildQueue(kind, opts);
    const queue = built.queue;
    kind = built.kind;
    state = {
      screen: 'round', kind, opts: Object.assign({}, opts), queue, total: queue.length,
      index: 0, answers: [], current: null,
      correct: 0, slips: 0, wrong: 0, skipped: 0, xp: 0,
      t0: performance.now(), paused: 0, pausedAt: null,
      token: {},
    };
    renderRound();
    startTimer();
    askNext();
  }

  function askNext() {
    const entry = state.queue[state.index] || null;
    if (!entry) { endRound('complete'); return; }
    state.index++;
    askQuestion(entry);
  }

  function askQuestion(entry) {
    destroyCtl();
    // Typed only. gender: null → a word with two forms accepts either, instead of demanding one of them.
    const q = Quiz.typed(entry, { gender: null });
    const token = state.token;
    state.current = { entry, q };
    ctl = QuizUI.ask(q, {
      mount: els.mount,
      allowHint: false,
      allowSkip: true,
      focus: true,
      onAnswer: (res) => { if (state && state.token === token) onAnswer(res); },
      onResult: () => { if (state && state.token === token) onResult(); },
    });
    updateProgress();
  }

  function onAnswer(res) {
    const cur = state.current;
    if (!cur) return;
    state.answers.push({
      n: state.index, id: cur.entry.id, entry: cur.entry, status: res.status, skipped: !!res.skipped,
      input: res.input, expected: res.expected || cur.q.canonical, xp: res.xp || 0, elapsed: res.elapsed || 0,
    });
    state.xp += res.xp || 0;
    if (res.status === 'correct') { state.correct++; later(() => Sound.play('coin'), 180); }
    else if (res.status === 'accent') state.slips++;
    else if (res.skipped) state.skipped++;
    else state.wrong++;
    updateHud(res.status);
    updateProgress();
  }

  function onResult() { askNext(); }

  /* ------------------------------------------------------------
     Round end
     ------------------------------------------------------------ */
  function endRound(reason) {
    destroyCtl(); stopTimer(); closeModal(); cancelPending();
    const s = state;
    s.screen = 'end';
    s.reason = reason;
    s.time = elapsedSec();
    s.accuracy = s.total ? s.correct / s.total : 0;
    s.missed = s.answers.filter((a) => a.status !== 'correct');
    s.recorded = false; s.newBest = false; s.bonusXp = 0;

    if (s.kind === 'quiz' && s.answers.length === s.total && s.total > 0) {
      // Completion bonus (the per-answer XP is already recorded by the widget).
      const b = BONUS.find(([min]) => s.accuracy >= min);
      s.bonusXp = b ? b[1] : 0;
      if (s.bonusXp) { Progress.addXp(s.bonusXp); s.xp += s.bonusXp; }
      const prev = stats();
      const attempt = { at: Date.now(), correct: s.correct, total: s.total, slips: s.slips, wrong: s.wrong, skipped: s.skipped, time: Math.round(s.time) };
      const history = [attempt].concat(prev.history || []).slice(0, HISTORY_MAX);
      s.newBest = Progress.setBest(ID, s.correct, { last: attempt, history, outOf: s.total }, { bestAt: attempt.at, bestTime: attempt.time });
      s.recorded = true;
    }

    renderEnd();
    const good = s.accuracy >= 0.75;
    later(() => Sound.play(s.total ? (good ? 'win' : 'lose') : 'click'), 120);
    if (s.accuracy >= 0.9) later(() => UI.confetti({ count: s.accuracy >= 1 ? 220 : 140 }), 260);
    if (s.newBest && s.recorded && stats().plays > 1) later(() => UI.toast('New best result', 'ok'), 700);
  }

  function confirmQuit() {
    if (!state || state.screen !== 'round' || view.modal) return;
    const s = state;
    const done = s.answers.length >= s.total;
    const content = h('div.stack', null,
      h('p.text-2', { style: { margin: 0 } }, done
        ? 'Every answer is in. See the results?'
        : s.kind === 'quiz'
          ? (s.answers.length ? s.answers.length + ' of ' + s.total + ' answered. ' : '') + 'If you leave now this attempt is not recorded; what you have typed still counts toward your word progress.'
          : 'Stop practising? Your answers so far still count toward your word progress.'),
      h('div.row', null,
        done ? h('button.btn.btn-mint', { type: 'button', onclick: () => { closeModal(); endRound('complete'); } }, '🏁 See results')
          : h('button.btn.btn-primary', { type: 'button', onclick: closeModal }, 'Keep going'),
        done ? h('button.btn.btn-ghost', { type: 'button', onclick: closeModal }, 'Not yet')
          : h('button.btn.btn-outline.g-final-leave', { type: 'button', onclick: () => { closeModal(); showStart(); } }, s.kind === 'quiz' ? 'Leave the quiz' : 'Stop practising')));
    view.modal = UI.modal({
      title: done ? 'All done' : s.kind === 'quiz' ? 'Leave the quiz?' : 'Stop practising?', content, closable: true,
      onClose: () => { if (!view) return; view.modal = null; refocusQuestion(); later(refocusQuestion, 40); },
    });
  }

  /* ------------------------------------------------------------
     Screens
     ------------------------------------------------------------ */
  function topbar(right, chip) {
    return h('div.game-topbar', null,
      h('div.game-title', null, h('span.icon', null, '🎓'), 'Final Quiz', chip || null),
      right || null);
  }

  function showStart() {
    destroyCtl(); stopTimer(); closeModal(); cancelPending();
    state = { screen: 'start' };
    els = {};
    const p = prefs();
    const st = stats();
    const n = total();
    const last = st.last || null;
    const history = (st.history || []).slice(0, 5);

    UI.clear(view.root);
    const shell = h('div.game-shell.g-final.g-final-start');
    shell.style.setProperty('--accent', ACCENT);
    shell.appendChild(topbar(h('a.btn.btn-ghost.btn-sm', { href: '#/' }, '← Home')));

    // Hero
    shell.appendChild(h('div.card.card-glass.g-final-hero', null,
      h('div.g-final-hero-text', null,
        h('div.eyebrow', null, 'The whole sheet'),
        h('h2', null, 'All ' + n + ' words, ', h('span.grad-text', null, 'typed out')),
        h('p.text-2', null, 'Every word on the sheet once, from the English. Type the Spanish with its accents. No multiple choice, no hints: your spelling alone.')),
      h('div.g-final-hero-stats', null,
        stat(st.plays ? fmtScore(st.best, st.outOf) : '—', 'Best'),
        stat(String(st.plays || 0), st.plays === 1 ? 'Attempt' : 'Attempts'),
        stat(last ? fmtScore(last.correct, last.total) : '—', 'Last'))));

    // What to expect + the groups in it
    const groups = h('div.chip-group.g-final-groups', { role: 'list', 'aria-label': 'Groups in the quiz' });
    Vocab.categories().forEach((c) => {
      const chip = h('span.chip', { role: 'listitem', title: c.sub || c.en }, c.icon + ' ' + c.en + ' · ' + Vocab.byCategory(c.id).length);
      chip.style.setProperty('--cat', c.color);
      groups.appendChild(chip);
    });
    shell.appendChild(h('div.card.g-final-rules', null,
      h('div.eyebrow', null, 'What to expect'),
      h('ul.g-final-rulelist', null,
        h('li', null, h('span.g-final-rule-icon', { 'aria-hidden': 'true' }, '✍️'), h('span', null, h('b', null, 'Typed only.'), ' No multiple choice, no accent tiles, no hints. A “Don’t know” button skips a word and counts it as missed.')),
        h('li', null, h('span.g-final-rule-icon', { 'aria-hidden': 'true' }, '📋'), h('span', null, h('b', null, n + ' questions, every word once.'), ' All six groups are in, whatever your group filter on the home page says.')),
        h('li', null, h('span.g-final-rule-icon', { 'aria-hidden': 'true' }, '´'), h('span', null, h('b', null, 'Accents count.'), ' The right letters with the wrong accents are an accent slip, not a mark. Type a vowel or n, then press ', h('span.kbd', null, '`'), ' for its accent.'))),
      groups));

    // Options + start
    const shuffleInput = h('input', { type: 'checkbox', checked: p.shuffle !== false, onchange: (e) => { savePref('shuffle', !!e.target.checked); Sound.play('click'); } });
    els.startBtn = h('button.btn.btn-primary.btn-lg.g-final-startbtn', { type: 'button', onclick: () => { Sound.play('click'); startRound('quiz', { shuffle: prefs().shuffle !== false }); } }, '🎓 Start the final quiz');
    shell.appendChild(h('div.g-final-options', null,
      h('label.toggle.g-final-toggle', null, shuffleInput, h('span.track'), h('span', null, 'Shuffle the words', h('span.small.muted', null, ' (off: sheet order)'))),
      els.startBtn));

    // Previous attempts
    if (history.length) {
      const list = h('div.g-final-history');
      history.forEach((a, i) => {
        const frac = a.total ? a.correct / a.total : 0;
        list.appendChild(h('div.g-final-attempt' + (i === 0 ? '.is-latest' : ''), null,
          h('span.g-final-attempt-date.small.muted', null, fmtDate(a.at)),
          h('span.g-final-attempt-score', null, h('b', null, String(a.correct)), ' / ' + a.total),
          h('span.bar.g-final-attempt-bar', { 'aria-hidden': 'true' }, h('span.bar-fill', { style: { width: pct(frac) + '%' } })),
          h('span.small.text-2', null, pct(frac) + '%' + (a.slips ? ' · ' + a.slips + (a.slips === 1 ? ' accent slip' : ' accent slips') : '') + ' · ' + UI.fmtTime(a.time))));
      });
      shell.appendChild(h('div.card.g-final-past', null, h('div.eyebrow', null, 'Previous attempts'), list));
    }

    view.root.appendChild(shell);
    later(() => { try { els.startBtn.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }, 60);
  }

  function renderRound() {
    const s = state;
    UI.clear(view.root);
    els = {};
    const shell = h('div.game-shell.g-final.g-final-round');
    shell.style.setProperty('--accent', ACCENT);
    const chip = h('span.g-final-chip', null, s.kind === 'quiz' ? 'All ' + s.total + ' words' : 'Practice · ' + s.total + (s.total === 1 ? ' word' : ' words'));
    shell.appendChild(topbar(h('button.btn.btn-ghost.btn-sm', { type: 'button', title: 'Leave (Esc)', onclick: confirmQuit }, '✕ Quit'), chip));

    els.progLabel = h('span.g-final-progress-label');
    els.progRight = h('span.muted');
    els.bar = h('div.bar-fill');
    els.barWrap = h('div.bar.bar-mint', { role: 'progressbar', 'aria-label': 'Quiz progress', 'aria-valuemin': '0', 'aria-valuemax': String(s.total) }, els.bar);
    shell.appendChild(h('div.g-final-progress', null, h('div.g-final-progress-head.small', null, els.progLabel, els.progRight), els.barWrap));

    els.correct = h('span.val', null, '0');
    els.slips = h('span.val', null, '0');
    els.missed = h('span.val', null, '0');
    els.time = h('span.val.mono', null, '0:00');
    shell.appendChild(h('div.hud.g-final-hud', null,
      h('div.hud-item.g-final-hud-ok', null, h('span.label', null, 'Correct'), els.correct),
      h('div.hud-item.g-final-hud-slip', { title: 'Right letters, wrong accents' }, h('span.label', null, 'Accent slips'), els.slips),
      h('div.hud-item.g-final-hud-bad', null, h('span.label', null, 'Missed'), els.missed),
      h('div.hud-spacer'),
      h('div.hud-item', null, h('span.label', null, 'Time'), els.time)));

    els.mount = h('div.g-final-mount');
    els.mount.addEventListener('click', () => {
      if (!ctl || ctl.answered) return;
      const input = els.mount.querySelector('input:not(:disabled)');
      if (input && document.activeElement !== input) { try { input.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    });
    els.stage = h('div.card.card-glass.g-final-stage', null, els.mount);
    shell.appendChild(els.stage);
    view.root.appendChild(shell);
    updateHud();
  }

  function updateHud(status) {
    const s = state;
    if (!els.correct || s.screen !== 'round') return;
    els.correct.textContent = String(s.correct);
    els.slips.textContent = String(s.slips);
    els.missed.textContent = String(s.wrong + s.skipped);
    if (status === 'correct') replayClass(els.correct, 'g-final-bump');
    else if (status === 'accent') replayClass(els.slips, 'g-final-bump');
    else if (status) replayClass(els.missed, 'g-final-bump');
    updateTimer();
  }

  function updateProgress() {
    const s = state;
    if (!els.bar) return;
    const done = s.answers.length;
    const left = s.total - s.index;
    els.progLabel.textContent = 'Question ' + Math.min(s.index, s.total) + ' of ' + s.total;
    els.progRight.textContent = left > 0 ? left + ' to go' : 'last one';
    els.bar.style.width = Math.round(100 * done / Math.max(1, s.total)) + '%';
    els.barWrap.setAttribute('aria-valuenow', String(done));
    els.barWrap.setAttribute('aria-valuetext', done + ' of ' + s.total + ' answered');
  }

  function headline(s) {
    if (!s.total) return 'Nothing to quiz.';
    if (s.accuracy >= 1) return s.kind === 'quiz' ? 'Perfect. Every word, every accent.' : 'All of them this time.';
    if (s.accuracy >= 0.9) return 'Excellent. A handful to tidy up.';
    if (s.accuracy >= 0.75) return 'Good work. The gaps are small.';
    if (s.accuracy >= 0.5) return 'More than half. Keep at the missed ones.';
    return 'A hard one. The missed words come back more often now.';
  }

  function renderEnd() {
    const s = state;
    UI.clear(view.root);
    els = {};
    const st = stats();
    const isQuiz = s.kind === 'quiz';

    const shell = h('div.game-shell.g-final.g-final-endwrap');
    shell.style.setProperty('--accent', ACCENT);
    shell.appendChild(topbar(h('a.btn.btn-ghost.btn-sm', { href: '#/' }, '← Home')));

    const panel = h('div.card.card-glass.g-final-end');
    panel.appendChild(h('div.eyebrow', null, isQuiz ? (s.recorded ? 'Final quiz · ' + fmtDate(Date.now()) : 'Final quiz · not recorded') : 'Practice round'));
    panel.appendChild(h('h2', null, headline(s)));

    els.big = h('span.g-final-bignum', null, '0');
    const badge = s.recorded && s.newBest && st.plays > 1 ? h('span.chip.chip-mint.g-final-newbest', null, '🏆 New best result')
      : s.recorded && s.accuracy >= 1 ? h('span.chip.chip-mint.g-final-newbest', null, '🏆 Full marks') : null;
    panel.appendChild(h('div.g-final-result', null,
      h('div.g-final-result-score', null,
        h('div.g-final-bigscore', null, els.big, h('span.g-final-outof', null, ' / ' + s.total)),
        h('div.small.muted', null, isQuiz ? 'words right, first time' : 'words right'),
        badge),
      h('div.g-final-result-ring', null, UI.ring(s.accuracy, pct(s.accuracy) + '%', 128), h('div.small.muted.center', null, 'accuracy'))));

    panel.appendChild(h('div.stat-grid', null,
      stat(String(s.correct), 'Correct'),
      stat(String(s.slips), s.slips === 1 ? 'Accent slip' : 'Accent slips'),
      stat(String(s.wrong), 'Wrong'),
      s.skipped ? stat(String(s.skipped), 'Skipped') : null,
      stat(UI.fmtTime(s.time), 'Time'),
      stat('+' + fmt(s.xp), s.bonusXp ? 'XP · +' + s.bonusXp + ' bonus' : 'XP earned'),
      isQuiz && st.plays ? stat(fmtScore(st.best, st.outOf), 'Best') : null));

    if (s.missed.length) {
      panel.appendChild(h('div.g-final-missed-head', null, h('h3', null, 'Words to revisit'), h('span.small.muted', null, 'accents highlighted')));
      const list = h('div.g-final-missed');
      s.missed.forEach((a) => {
        const typed = typeof a.input === 'string' && a.input && !a.skipped ? a.input : '';
        list.appendChild(h('div.g-final-miss', { dataset: { status: a.status, id: a.id } },
          h('div.g-final-miss-main', null,
            h('div.g-final-miss-es', { html: Text.highlightAccents(a.expected) }),
            h('div.g-final-miss-en.small.text-2', null, a.entry.en + (a.entry.note ? ' · ' + a.entry.note : ''))),
          h('div.g-final-miss-side', null,
            typed ? h('span.g-final-miss-typed.small.muted', null, 'you typed ', h('s', null, typed)) : null,
            h('span.g-final-miss-tag', null, a.skipped ? 'skipped' : a.status === 'accent' ? 'accent slip' : 'wrong'),
            Speech.available() ? h('button.btn.btn-ghost.btn-sm.btn-icon.g-final-say', { type: 'button', title: 'Hear it', 'aria-label': 'Hear ' + a.entry.base, onclick: () => { Speech.say(a.entry.base); } }, '🔊') : null)));
      });
      panel.appendChild(list);
    } else if (s.total) {
      panel.appendChild(h('p.g-final-clean', null, '✨ Nothing to revisit — every word was spot on.'));
    }

    // The full answer sheet, in the order asked
    if (s.answers.length) {
      const sheet = h('div.g-final-sheet');
      s.answers.forEach((a) => {
        const typed = typeof a.input === 'string' ? a.input : '';
        sheet.appendChild(h('div.g-final-sheet-row', { dataset: { status: a.status } },
          h('span.g-final-sheet-n.mono.muted', null, String(a.n)),
          h('span.g-final-sheet-mark', { 'aria-label': a.status === 'correct' ? 'correct' : a.status === 'accent' ? 'accent slip' : a.skipped ? 'skipped' : 'wrong' }, a.status === 'correct' ? '✓' : a.status === 'accent' ? '≈' : '✗'),
          h('span.g-final-sheet-es', { html: Text.highlightAccents(a.expected) }),
          h('span.g-final-sheet-en.small.text-2', null, a.entry.en),
          a.status !== 'correct' ? h('span.g-final-sheet-typed.small.muted', null, a.skipped ? 'skipped' : typed ? h('s', null, typed) : '') : null));
      });
      panel.appendChild(h('details.g-final-details', null, h('summary', null, 'All ' + s.answers.length + ' answers, in the order asked'), sheet));
    }

    els.again = h('button.btn' + (s.missed.length ? '.btn-outline' : '.btn-primary') + '.btn-lg.g-final-again', { type: 'button', onclick: () => { Sound.play('click'); startRound('quiz', { shuffle: prefs().shuffle !== false }); } }, isQuiz ? '🎓 Take the quiz again' : '🎓 Take the final quiz');
    panel.appendChild(h('div.g-final-actions', null,
      s.missed.length ? h('button.btn.btn-primary.btn-lg.g-final-practice', { type: 'button', onclick: () => { Sound.play('click'); startRound('practice', { entries: s.missed.map((a) => a.entry) }); } }, '✍️ Practise the ' + (s.missed.length === 1 ? 'missed word' : s.missed.length + ' missed words')) : null,
      els.again,
      h('button.btn.btn-ghost.btn-lg', { type: 'button', onclick: () => view.ctx.navigate('/') }, 'Home')));
    shell.appendChild(panel);
    view.root.appendChild(shell);

    els.endTween = tween(900, (k) => { if (els.big) els.big.textContent = String(Math.round(s.correct * k)); });
    // Focus the main action a beat later so a held Enter from the last question cannot restart instantly.
    const focusTarget = s.missed.length ? panel.querySelector('.g-final-practice') : els.again;
    later(() => { try { focusTarget.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }, 600);
  }

  /* ------------------------------------------------------------
     Module registration
     ------------------------------------------------------------ */
  PQ.Games.register({
    id: ID,
    name: 'Final Quiz',
    tagline: 'All ' + total() + ' words, typed from the English. No multiple choice.',
    icon: '🎓',
    accent: ACCENT,
    accent2: '#4da3ff',
    order: 9,
    exam: true, // the home page shows this as the test, not as a game card
    mount(root, ctx) {
      view = { root, ctx, timeouts: new Set(), rafs: new Set(), docListeners: [], modal: null, timerId: null };
      onDoc('keydown', onDocKey);
      onDoc('visibilitychange', onVisibility);
      showStart();
    },
    unmount() {
      destroyCtl(); stopTimer(); closeModal();
      if (view) {
        view.timeouts.forEach(clearTimeout);
        view.rafs.forEach(cancelAnimationFrame);
        view.docListeners.forEach(([type, fn]) => document.removeEventListener(type, fn));
        UI.clear(view.root);
      }
      view = null; state = null; els = {};
    },
  });

  /* ---------- Debug / test hooks ---------- */
  PQ.debug = PQ.debug || {};
  PQ.debug[ID] = {
    get state() { return state; },
    get ctl() { return ctl; },
    get els() { return els; },
    get mounted() { return !!view; },
    prefs,
    /** start({ shuffle: false }) asks in sheet order; start({ entries: [...] }, 'practice') runs a practice round. */
    start(opts, kind) { startRound(kind || 'quiz', opts || {}); return state; },
    /** Replace the current question with a specific word (counts as this question; the word's own slot takes the displaced one). */
    force(id) {
      if (!state || state.screen !== 'round') return null;
      const entry = Vocab.byId(id);
      if (!entry) return null;
      const slot = state.index - 1;
      const own = state.queue.findIndex((e, k) => k >= slot && e.id === entry.id);
      if (own > slot) state.queue[own] = state.queue[slot];
      state.queue[slot] = entry;
      askQuestion(entry);
      return ctl;
    },
    end(reason) { if (state && state.screen === 'round') endRound(reason || 'complete'); },
    showStart() { if (view) showStart(); },
    elapsed: elapsedSec,
  };
})();
