/* ============================================================
   SPANISH VOCAB — Final Quiz  (game id: 'final')
   The whole sheet as one test paper: every word once, all on one
   page, typed from the English with every accent in place, and a
   single Submit button that grades everything in one go. No multiple
   choice, no accent tiles, no hints. Your group filter does not apply.

   Rounds
     quiz      all words, once each, shuffled (or in sheet order).
               Recorded as an attempt: best / last / history.
     practice  only the words missed in the attempt just finished,
               on the same kind of paper. Not recorded as an attempt.

   Result     correct out of total. An accent slip (letters right,
              accents wrong) is counted apart from a wrong or blank
              answer, but neither is a mark.
   ============================================================ */
(function () {
  'use strict';

  const PQ = window.PQ;
  const { Vocab, Text, Progress, Quiz, UI, Sound, Speech, Store, Rand } = PQ;
  const h = UI.h;

  const ID = 'final';
  const PREF_KEY = 'pq.final.v1';   // remembered start-screen options (shuffle)
  const HISTORY_MAX = 8;            // attempts kept for the start screen
  const BONUS = [[1, 60], [0.9, 30], [0.75, 15]]; // completion XP by accuracy (first match wins)
  const ACCENT = 'var(--c-lav)';
  const ACCENT_KEYS = ['á', 'é', 'í', 'ó', 'ú', 'ñ', 'ü'];
  const BODY_CLASS = 'g-final-paper-open'; // lifts the floating game dock above the sticky Submit bar

  let view = null;
  let state = null;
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
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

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
  function onWin(type, fn) { window.addEventListener(type, fn); view.winListeners.push([type, fn]); }
  function replayClass(el, cls) { if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }

  function closeModal() { if (view && view.modal) { const m = view.modal; view.modal = null; m.close(); } }
  function cancelPending() {
    if (!view) return;
    view.timeouts.forEach(clearTimeout); view.timeouts.clear();
    view.rafs.forEach(cancelAnimationFrame); view.rafs.clear();
    els.endTween = null;
  }
  function paperOpen(on) {
    document.body.classList.toggle(BODY_CLASS, !!on);
    if (!on) document.body.style.removeProperty('--g-final-bar');
  }
  function stopTimer() { if (view && view.timerId) { clearInterval(view.timerId); view.timerId = null; } }
  function startTimer() { stopTimer(); view.timerId = setInterval(updateTimer, 500); updateTimer(); }
  /** Seconds on the paper, excluding time in a hidden tab. */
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
  /** Esc asks to leave the paper; Ctrl/Cmd+Enter hands it in. */
  function onDocKey(e) {
    if (!state || view.modal || state.screen !== 'round') return;
    if (e.key === 'Escape' && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); confirmQuit(); }
    else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); attemptSubmit(); }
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
    closeModal(); stopTimer(); cancelPending();
    const built = buildQueue(kind, opts);
    // Typed only. gender: null → a word with two forms accepts either, instead of demanding one of them.
    const rows = built.queue.map((entry, i) => ({ n: i + 1, entry, q: Quiz.typed(entry, { gender: null }), input: null }));
    state = {
      screen: 'round', kind: built.kind, opts: Object.assign({}, opts), rows, total: rows.length,
      answers: [], correct: 0, slips: 0, wrong: 0, blank: 0, xp: 0,
      t0: performance.now(), paused: 0, pausedAt: null,
    };
    renderRound();
    startTimer();
  }

  /** Rows whose answer box is still empty. */
  function blankRows() { return state.rows.filter((r) => !Text.normalize(r.input ? r.input.value : '')); }

  function attemptSubmit(force) {
    if (!state || state.screen !== 'round' || view.modal) return;
    const blanks = blankRows();
    if (blanks.length && !force) { confirmBlanks(blanks); return; }
    gradePaper();
  }

  /** Grade every row at once, record each word, then show the results. */
  function gradePaper() {
    const s = state;
    let levelUp = 0;
    s.answers = s.rows.map((r) => {
      const typed = r.input ? r.input.value : '';
      const res = Text.check(typed, r.q.accepted, r.q.canonical);
      const blank = res.status === 'empty';
      const status = blank ? 'wrong' : res.status;
      const rec = Progress.record(r.entry.id, status);
      if (rec.levelUp) levelUp = rec.level;
      if (status === 'correct') s.correct++;
      else if (status === 'accent') s.slips++;
      else if (blank) s.blank++;
      else s.wrong++;
      s.xp += rec.xp || 0;
      return { n: r.n, id: r.entry.id, entry: r.entry, status, skipped: blank, input: blank ? '' : (res.input != null ? res.input : typed), expected: res.expected || r.q.canonical, xp: rec.xp || 0 };
    });
    if (levelUp) later(() => { Sound.play('levelup'); UI.toast('Level ' + levelUp + ' reached', 'ok'); }, 900);
    endRound('complete');
  }

  /* ------------------------------------------------------------
     Round end
     ------------------------------------------------------------ */
  function endRound(reason) {
    stopTimer(); closeModal(); cancelPending();
    const s = state;
    s.screen = 'end';
    s.reason = reason;
    s.time = elapsedSec();
    s.accuracy = s.total ? s.correct / s.total : 0;
    s.missed = s.answers.filter((a) => a.status !== 'correct');
    s.recorded = false; s.newBest = false; s.bonusXp = 0;

    if (s.kind === 'quiz' && s.answers.length === s.total && s.total > 0) {
      const b = BONUS.find(([min]) => s.accuracy >= min);
      s.bonusXp = b ? b[1] : 0;
      if (s.bonusXp) { Progress.addXp(s.bonusXp); s.xp += s.bonusXp; }
      const prev = stats();
      const attempt = { at: Date.now(), correct: s.correct, total: s.total, slips: s.slips, wrong: s.wrong, skipped: s.blank, time: Math.round(s.time) };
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

  function confirmBlanks(blanks) {
    const first = blanks[0];
    const content = h('div.stack', null,
      h('p.text-2', { style: { margin: 0 } }, plural(blanks.length, 'answer is', 'answers are') + ' still blank. Submit anyway? A blank answer counts as missed.'),
      h('div.row', null,
        h('button.btn.btn-primary.g-final-submit-anyway', { type: 'button', onclick: () => { closeModal(); attemptSubmit(true); } }, 'Submit anyway'),
        h('button.btn.btn-outline.g-final-fill', { type: 'button', onclick: () => { closeModal(); focusRow(first, true); } }, 'Fill them in')));
    view.modal = UI.modal({
      title: plural(blanks.length, 'blank answer', 'blank answers'), content, closable: true,
      onClose: () => { if (view) view.modal = null; },
    });
  }

  function confirmQuit() {
    if (!state || state.screen !== 'round' || view.modal) return;
    const s = state;
    const filled = s.total - blankRows().length;
    const content = h('div.stack', null,
      h('p.text-2', { style: { margin: 0 } }, (filled ? filled + ' of ' + s.total + ' answered. ' : '') + 'Nothing is graded until you submit: leaving now discards these answers' + (s.kind === 'quiz' ? ' and records no attempt.' : '.')),
      h('div.row', null,
        h('button.btn.btn-primary', { type: 'button', onclick: closeModal }, 'Keep going'),
        h('button.btn.btn-outline.g-final-leave', { type: 'button', onclick: () => { closeModal(); showStart(); } }, s.kind === 'quiz' ? 'Leave the quiz' : 'Stop practising')));
    view.modal = UI.modal({
      title: s.kind === 'quiz' ? 'Leave the quiz?' : 'Stop practising?', content, closable: true,
      onClose: () => { if (view) view.modal = null; },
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
    stopTimer(); closeModal(); cancelPending(); paperOpen(false);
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
        h('h2', null, 'All ' + n + ' words, ', h('span.grad-text', null, 'on one page')),
        h('p.text-2', null, 'Every word on the sheet once, from the English. Type the Spanish with its accents, then hand the whole paper in with one Submit. No multiple choice, no hints: your spelling alone.')),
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
        h('li', null, h('span.g-final-rule-icon', { 'aria-hidden': 'true' }, '📋'), h('span', null, h('b', null, n + ' questions on one page.'), ' Every word once, all six groups, whatever your group filter on the home page says. One Submit button at the bottom grades the whole paper; a blank answer counts as missed.')),
        h('li', null, h('span.g-final-rule-icon', { 'aria-hidden': 'true' }, '✍️'), h('span', null, h('b', null, 'Typed only.'), ' No multiple choice, no accent tiles, no hints. Nothing is marked until you submit, so you can go back and change any answer.')),
        h('li', null, h('span.g-final-rule-icon', { 'aria-hidden': 'true' }, '´'), h('span', null, h('b', null, 'Accents count.'), ' The right letters with the wrong accents are an accent slip, not a mark. Type a vowel or n, then press ', h('span.kbd', null, '`'), ' for its accent, or use the accent keys at the bottom of the page.'))),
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
          h('span.small.text-2', null, pct(frac) + '%' + (a.slips ? ' · ' + plural(a.slips, 'accent slip', 'accent slips') : '') + ' · ' + UI.fmtTime(a.time))));
      });
      shell.appendChild(h('div.card.g-final-past', null, h('div.eyebrow', null, 'Previous attempts'), list));
    }

    view.root.appendChild(shell);
    later(() => { try { els.startBtn.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }, 60);
  }

  /* ---------- the paper ---------- */
  function focusRow(row, center) {
    if (!row || !row.input) return;
    try { row.input.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    try { row.input.scrollIntoView({ block: center ? 'center' : 'nearest', behavior: 'smooth' }); } catch (e) { /* ignore */ }
  }
  /** The input the shared accent keys write into: the last one focused, else the first blank, else the first. */
  function targetInput() {
    if (els.active && document.contains(els.active)) return els.active;
    const blank = blankRows()[0];
    return (blank || state.rows[0]).input;
  }
  /** The backtick / acute toggle on the letter before the caret (the same trick as the other typing games). */
  function onPaperKey(e) {
    const input = e.target;
    if (!input || !input.classList || !input.classList.contains('g-final-input')) return;
    if (e.key === '`' || e.key === '´') {
      const pos = input.selectionStart == null ? input.value.length : input.selectionStart;
      if (pos > 0 && input.selectionStart === input.selectionEnd) {
        const ch = input.value[pos - 1];
        const t = Text.toggleAccent(ch);
        if (t !== ch) {
          e.preventDefault();
          input.value = input.value.slice(0, pos - 1) + t + input.value.slice(pos);
          try { input.setSelectionRange(pos, pos); } catch (err) { /* ignore */ }
          input.dispatchEvent(new Event('input', { bubbles: true }));
          return;
        }
      }
      if (e.key === '`') e.preventDefault(); // never type a stray backtick
    } else if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) {
      // Enter moves down the paper (the next box, else the first blank one, else Submit); it never hands the paper in by accident.
      e.preventDefault();
      const i = state.rows.findIndex((r) => r.input === input);
      const next = state.rows[i + 1] || blankRows()[0];
      if (next) focusRow(next); else { try { els.submit.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
    }
  }
  function onPaperInput(e) {
    const input = e.target;
    if (!input || !input.classList || !input.classList.contains('g-final-input')) return;
    const row = state.rows.find((r) => r.input === input);
    if (row) row.li.classList.toggle('is-filled', !!Text.normalize(input.value));
    updateProgress();
  }
  function measureBar() {
    if (!els.submitBar) return;
    const hgt = Math.ceil(els.submitBar.getBoundingClientRect().height);
    if (hgt) document.body.style.setProperty('--g-final-bar', hgt + 'px');
  }

  function renderRound() {
    const s = state;
    UI.clear(view.root);
    els = {};
    const shell = h('div.game-shell.g-final.g-final-round');
    shell.style.setProperty('--accent', ACCENT);
    const chip = h('span.g-final-chip', null, s.kind === 'quiz' ? 'All ' + s.total + ' words' : 'Practice · ' + plural(s.total, 'word', 'words'));
    shell.appendChild(topbar(h('button.btn.btn-ghost.btn-sm', { type: 'button', title: 'Leave (Esc)', onclick: confirmQuit }, '✕ Quit'), chip));

    els.progLabel = h('span.g-final-progress-label');
    els.progRight = h('span.muted');
    els.bar = h('div.bar-fill');
    els.barWrap = h('div.bar.bar-mint', { role: 'progressbar', 'aria-label': 'Answers filled in', 'aria-valuemin': '0', 'aria-valuemax': String(s.total) }, els.bar);
    shell.appendChild(h('div.g-final-progress', null, h('div.g-final-progress-head.small', null, els.progLabel, els.progRight), els.barWrap));

    els.filled = h('span.val', null, '0');
    els.blank = h('span.val', null, String(s.total));
    els.time = h('span.val.mono', null, '0:00');
    shell.appendChild(h('div.hud.g-final-hud', null,
      h('div.hud-item.g-final-hud-ok', null, h('span.label', null, 'Answered'), els.filled),
      h('div.hud-item.g-final-hud-bad', null, h('span.label', null, 'Blank'), els.blank),
      h('div.hud-spacer'),
      h('div.hud-item', null, h('span.label', null, 'Time'), els.time)));

    // The paper: one numbered row per word, an answer box each
    const list = h('ol.g-final-qs', { 'aria-label': 'Questions' });
    s.rows.forEach((r) => {
      r.input = h('input.input.g-final-input', { type: 'text', placeholder: 'Spanish…', 'aria-label': 'Answer ' + r.n + ': ' + r.q.prompt, enterkeyhint: 'next', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: false, lang: 'es', dataset: { id: r.entry.id } });
      r.input.addEventListener('focus', () => { els.active = r.input; r.li.classList.add('is-active'); });
      r.input.addEventListener('blur', () => { r.li.classList.remove('is-active'); });
      r.li = h('li.g-final-q', { dataset: { id: r.entry.id, n: String(r.n) } },
        h('span.g-final-q-n', { 'aria-hidden': 'true' }, String(r.n)),
        h('label.g-final-q-prompt', { for: 'g-final-a-' + r.n }, r.q.prompt, r.q.sub ? h('span.g-final-q-sub', null, r.q.sub) : null),
        h('div.g-final-q-answer', null, r.input));
      r.input.id = 'g-final-a-' + r.n;
      list.appendChild(r.li);
    });
    els.paper = h('div.card.card-glass.g-final-paper', null,
      h('div.g-final-paper-head', null,
        h('div', null, h('div.eyebrow', null, s.kind === 'quiz' ? 'Test paper' : 'Practice paper'), h('h3', null, 'Write the Spanish for each one')),
        h('div.small.muted', null, 'Enter moves to the next box · ', h('span.kbd', null, '`'), ' adds an accent')),
      list);
    els.paper.addEventListener('keydown', onPaperKey);
    els.paper.addEventListener('input', onPaperInput);
    shell.appendChild(els.paper);

    // Sticky bar: shared accent keys, the count, the one Submit button
    const keys = h('div.accent-bar.g-final-keys', { role: 'toolbar', 'aria-label': 'Spanish characters' });
    ACCENT_KEYS.forEach((k) => {
      const b = h('button.accent-key', { type: 'button', tabindex: '-1', 'aria-label': 'insert ' + k }, k);
      b.addEventListener('mousedown', (e) => e.preventDefault()); // keep the answer box focused
      b.addEventListener('touchstart', (e) => { e.preventDefault(); UI.insertAtCaret(targetInput(), k); }, { passive: false });
      b.addEventListener('click', () => UI.insertAtCaret(targetInput(), k));
      keys.appendChild(b);
    });
    els.count = h('span.g-final-count');
    els.submit = h('button.btn.btn-primary.btn-lg.g-final-submit', { type: 'button', onclick: () => { Sound.play('click'); attemptSubmit(); } }, '✅ Submit all ' + s.total);
    els.submitBar = h('div.g-final-submitbar', null, keys, h('div.g-final-submit-side', null, els.count, els.submit));
    shell.appendChild(els.submitBar);

    view.root.appendChild(shell);
    paperOpen(true);
    measureBar();
    window.scrollTo(0, 0);
    updateProgress();
    updateTimer();
    // A keyboard user starts in the first box; on a phone the keyboard would otherwise pop up over the paper.
    if (window.matchMedia && window.matchMedia('(pointer: fine)').matches) later(() => focusRow(s.rows[0]), 60);
  }

  function updateProgress() {
    const s = state;
    if (!els.bar || s.screen !== 'round') return;
    const blank = blankRows().length;
    const filled = s.total - blank;
    els.progLabel.textContent = filled + ' of ' + s.total + ' answered';
    els.progRight.textContent = blank ? plural(blank, 'box', 'boxes') + ' still blank' : 'all filled in';
    els.bar.style.width = Math.round(100 * filled / Math.max(1, s.total)) + '%';
    els.barWrap.setAttribute('aria-valuenow', String(filled));
    els.barWrap.setAttribute('aria-valuetext', filled + ' of ' + s.total + ' answered');
    if (els.filled.textContent !== String(filled)) { els.filled.textContent = String(filled); replayClass(els.filled, 'g-final-bump'); }
    els.blank.textContent = String(blank);
    els.count.textContent = filled + ' / ' + s.total;
    els.submit.classList.toggle('is-ready', !blank);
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
    paperOpen(false);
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
        h('div.small.muted', null, 'words right'),
        badge),
      h('div.g-final-result-ring', null, UI.ring(s.accuracy, pct(s.accuracy) + '%', 128), h('div.small.muted.center', null, 'accuracy'))));

    panel.appendChild(h('div.stat-grid', null,
      stat(String(s.correct), 'Correct'),
      stat(String(s.slips), s.slips === 1 ? 'Accent slip' : 'Accent slips'),
      stat(String(s.wrong), 'Wrong'),
      s.blank ? stat(String(s.blank), 'Blank') : null,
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
            typed ? (a.status === 'accent'
              ? h('span.g-final-miss-typed.small.muted', { html: 'you typed ' + Text.diffHtml(typed, a.expected) })
              : h('span.g-final-miss-typed.small.muted', null, 'you typed ', h('s', null, typed))) : null,
            h('span.g-final-miss-tag', null, a.skipped ? 'blank' : a.status === 'accent' ? 'accent slip' : 'wrong'),
            Speech.available() ? h('button.btn.btn-ghost.btn-sm.btn-icon.g-final-say', { type: 'button', title: 'Hear it', 'aria-label': 'Hear ' + a.entry.base, onclick: () => { Speech.say(a.entry.base); } }, '🔊') : null)));
      });
      panel.appendChild(list);
    } else if (s.total) {
      panel.appendChild(h('p.g-final-clean', null, '✨ Nothing to revisit — every word was spot on.'));
    }

    // The marked paper, in the order asked
    if (s.answers.length) {
      const sheet = h('div.g-final-sheet');
      s.answers.forEach((a) => {
        const typed = typeof a.input === 'string' ? a.input : '';
        sheet.appendChild(h('div.g-final-sheet-row', { dataset: { status: a.status } },
          h('span.g-final-sheet-n.mono.muted', null, String(a.n)),
          h('span.g-final-sheet-mark', { 'aria-label': a.status === 'correct' ? 'correct' : a.status === 'accent' ? 'accent slip' : a.skipped ? 'blank' : 'wrong' }, a.status === 'correct' ? '✓' : a.status === 'accent' ? '≈' : '✗'),
          h('span.g-final-sheet-es', { html: Text.highlightAccents(a.expected) }),
          h('span.g-final-sheet-en.small.text-2', null, a.entry.en),
          a.status !== 'correct' ? h('span.g-final-sheet-typed.small.muted', null, a.skipped ? 'blank' : typed ? h('s', null, typed) : '') : null));
      });
      panel.appendChild(h('details.g-final-details', null, h('summary', null, 'The marked paper: all ' + s.answers.length + ' answers in order'), sheet));
    }

    els.again = h('button.btn' + (s.missed.length ? '.btn-outline' : '.btn-primary') + '.btn-lg.g-final-again', { type: 'button', onclick: () => { Sound.play('click'); startRound('quiz', { shuffle: prefs().shuffle !== false }); } }, isQuiz ? '🎓 Take the quiz again' : '🎓 Take the final quiz');
    panel.appendChild(h('div.g-final-actions', null,
      s.missed.length ? h('button.btn.btn-primary.btn-lg.g-final-practice', { type: 'button', onclick: () => { Sound.play('click'); startRound('practice', { entries: s.missed.map((a) => a.entry) }); } }, '✍️ Practise the ' + (s.missed.length === 1 ? 'missed word' : s.missed.length + ' missed words')) : null,
      els.again,
      h('button.btn.btn-ghost.btn-lg', { type: 'button', onclick: () => view.ctx.navigate('/') }, 'Home')));
    shell.appendChild(panel);
    view.root.appendChild(shell);
    window.scrollTo(0, 0);

    els.endTween = tween(900, (k) => { if (els.big) els.big.textContent = String(Math.round(s.correct * k)); });
    // Focus the main action a beat later so a held Enter from the Submit button cannot restart instantly.
    const focusTarget = s.missed.length ? panel.querySelector('.g-final-practice') : els.again;
    later(() => { try { focusTarget.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }, 600);
  }

  /* ------------------------------------------------------------
     Module registration
     ------------------------------------------------------------ */
  PQ.Games.register({
    id: ID,
    name: 'Final Quiz',
    tagline: 'All ' + total() + ' words on one page, typed from the English. One Submit button, no multiple choice.',
    icon: '🎓',
    accent: ACCENT,
    accent2: '#4da3ff',
    order: 9,
    exam: true, // the home page shows this as the test, not as a game card
    mount(root, ctx) {
      view = { root, ctx, timeouts: new Set(), rafs: new Set(), docListeners: [], winListeners: [], modal: null, timerId: null };
      onDoc('keydown', onDocKey);
      onDoc('visibilitychange', onVisibility);
      onWin('resize', measureBar);
      showStart();
    },
    unmount() {
      stopTimer(); closeModal(); paperOpen(false);
      if (view) {
        view.timeouts.forEach(clearTimeout);
        view.rafs.forEach(cancelAnimationFrame);
        view.docListeners.forEach(([type, fn]) => document.removeEventListener(type, fn));
        view.winListeners.forEach(([type, fn]) => window.removeEventListener(type, fn));
        UI.clear(view.root);
      }
      view = null; state = null; els = {};
    },
  });

  /* ---------- Debug / test hooks ---------- */
  PQ.debug = PQ.debug || {};
  PQ.debug[ID] = {
    get state() { return state; },
    get els() { return els; },
    get mounted() { return !!view; },
    prefs,
    /** start({ shuffle: false }) asks in sheet order; start({ entries: [...] }, 'practice') runs a practice paper. */
    start(opts, kind) { startRound(kind || 'quiz', opts || {}); return state; },
    /** Write an answer into a word's box (as typing would). */
    fill(id, value) {
      const row = state && state.rows ? state.rows.find((r) => r.entry.id === id) : null;
      if (!row || !row.input) return false;
      row.input.value = value;
      row.input.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    },
    values() { return state && state.rows ? state.rows.map((r) => ({ id: r.entry.id, value: r.input ? r.input.value : '' })) : []; },
    submit(force) { attemptSubmit(!!force); },
    end(reason) { if (state && state.screen === 'round') { gradePaper(); } },
    showStart() { if (view) showStart(); },
    elapsed: elapsedSec,
  };
})();
