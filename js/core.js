/* ============================================================
   SPANISH VOCAB — Core engine
   Shared by every game. Exposes window.PQ = {
     Vocab, Text, Progress, Settings, Quiz, QuizUI, UI, Sound,
     Speech, Games, Router, App, Rand
   }
   Plain script (no modules) so the site works from file:// and
   on any static host (Cloudflare Pages, GitHub Pages, ...).
   ============================================================ */
(function () {
  'use strict';

  const PQ = {};
  window.PQ = PQ;

  /* ------------------------------------------------------------
     Rand — seedable RNG (mulberry32) + helpers
     ------------------------------------------------------------ */
  const Rand = {
    seeded(seed) {
      let a = (seed >>> 0) || 1;
      return function () {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    },
    int(min, max, rng) { const r = rng ? rng() : Math.random(); return Math.floor(r * (max - min + 1)) + min; },
    pick(arr, rng) { if (!arr || !arr.length) return undefined; return arr[Rand.int(0, arr.length - 1, rng)]; },
    shuffle(arr, rng) {
      const a = arr.slice();
      for (let i = a.length - 1; i > 0; i--) {
        const j = Rand.int(0, i, rng);
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    },
    chance(p, rng) { return (rng ? rng() : Math.random()) < p; },
  };
  PQ.Rand = Rand;

  /* ------------------------------------------------------------
     Text — Spanish string helpers
     ------------------------------------------------------------ */
  const ACCENT_MAP = { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú', n: 'ñ', A: 'Á', E: 'É', I: 'Í', O: 'Ó', U: 'Ú', N: 'Ñ' };
  const UNACCENT_MAP = { 'á': 'a', 'é': 'e', 'í': 'i', 'ó': 'o', 'ú': 'u', 'ñ': 'n', 'ü': 'u', 'Á': 'A', 'É': 'E', 'Í': 'I', 'Ó': 'O', 'Ú': 'U', 'Ñ': 'N', 'Ü': 'U' };
  const SPECIAL_CHARS = 'áéíóúñü';

  const Text = {
    ACCENT_MAP,
    SPECIAL_CHARS,
    /** Canonical comparison form: NFC, lowercase, no ¿?¡! punctuation, no "...", single spaces. */
    normalize(s) {
      return String(s == null ? '' : s)
        .normalize('NFC')
        .toLowerCase()
        .replace(/[¿¡?!.,;:"'`´]/g, ' ')
        .replace(/…/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    },
    /** Remove accent marks (á→a, ñ→n, ü→u). */
    stripAccents(s) {
      return String(s == null ? '' : s).normalize('NFC').replace(/[áéíóúñüÁÉÍÓÚÑÜ]/g, (c) => UNACCENT_MAP[c] || c);
    },
    isSpecial(ch) { return SPECIAL_CHARS.indexOf(String(ch).toLowerCase()) >= 0; },
    /** Indices of accented / special characters in s. */
    accentPositions(s) {
      const out = [];
      const str = String(s).normalize('NFC');
      for (let i = 0; i < str.length; i++) if (Text.isSpecial(str[i])) out.push(i);
      return out;
    },
    hasAccent(s) { return Text.accentPositions(s).length > 0; },
    /** Toggle the accent on a single character (a↔á, n↔ñ). Returns the same char if not applicable. */
    toggleAccent(ch) {
      if (ACCENT_MAP[ch]) return ACCENT_MAP[ch];
      if (UNACCENT_MAP[ch]) return UNACCENT_MAP[ch];
      return ch;
    },
    /** Title-case first letter only. */
    cap(s) { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); },
    /** Escape for innerHTML. */
    esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
    /** Wrap accented chars in <span class="accent-char"> for display. */
    highlightAccents(s) {
      return String(s).normalize('NFC').split('').map((c) => (Text.isSpecial(c) ? '<span class="accent-char">' + Text.esc(c) + '</span>' : Text.esc(c))).join('');
    },
    /**
     * Check a typed answer against a list of accepted normalized answers.
     * Returns { status: 'correct' | 'accent' | 'wrong' | 'empty', input, expected }
     *   'accent' = letters right but accents/ñ wrong (teachable moment).
     */
    check(input, accepted, canonical) {
      const n = Text.normalize(input);
      const list = (accepted || []).map(Text.normalize);
      const expected = canonical || list[0] || '';
      if (!n) return { status: 'empty', input: n, expected };
      if (list.includes(n)) return { status: 'correct', input: n, expected: n };
      const ns = Text.stripAccents(n);
      const near = list.find((a) => Text.stripAccents(a) === ns);
      if (near) return { status: 'accent', input: n, expected: near };
      return { status: 'wrong', input: n, expected };
    },
    /**
     * Character-level diff (LCS) between what was typed and what was expected.
     * Returns HTML: kept chars as .d-ok, typed-extra chars as .d-bad, missing/expected chars as .d-fix
     * (or .d-accent when the fix is only an accent on the same base letter).
     */
    diffHtml(typed, expected) {
      const a = String(typed || '').normalize('NFC').split('');
      const b = String(expected || '').normalize('NFC').split('');
      const n = a.length, m = b.length;
      // LCS table
      const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
      for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      const ops = [];
      let i = 0, j = 0;
      while (i < n && j < m) {
        if (a[i] === b[j]) { ops.push(['ok', a[i]]); i++; j++; }
        else if (dp[i + 1][j] >= dp[i][j + 1]) { ops.push(['del', a[i]]); i++; }
        else { ops.push(['ins', b[j]]); j++; }
      }
      while (i < n) ops.push(['del', a[i++]]);
      while (j < m) ops.push(['ins', b[j++]]);
      // Merge del+ins of same base letter into an accent fix
      const html = [];
      for (let k = 0; k < ops.length; k++) {
        const [op, ch] = ops[k];
        const nxt = ops[k + 1];
        if (op === 'del' && nxt && nxt[0] === 'ins' && Text.stripAccents(ch) === Text.stripAccents(nxt[1])) {
          html.push('<span class="d-accent">' + Text.esc(nxt[1]) + '</span>');
          k++;
          continue;
        }
        if (op === 'ok') html.push('<span class="d-ok">' + Text.esc(ch) + '</span>');
        else if (op === 'del') html.push('<span class="d-bad">' + Text.esc(ch === ' ' ? '␣' : ch) + '</span>');
        else html.push('<span class="d-fix">' + Text.esc(ch === ' ' ? '␣' : ch) + '</span>');
      }
      return '<span class="diff">' + html.join('') + '</span>';
    },
    /**
     * Plausible wrong spellings of a word, for multiple-choice distractors.
     * Produces: accent removed, accent moved to another vowel, ñ↔n, and (if still short) vowel swaps.
     */
    accentVariants(word, max) {
      max = max || 6;
      const w = String(word).normalize('NFC');
      const set = new Set();
      const add = (v) => { if (v && v !== w && Text.normalize(v) !== Text.normalize(w)) set.add(v); };
      const chars = w.split('');
      const stripped = Text.stripAccents(w);
      add(stripped);
      const accentIdx = Text.accentPositions(w).filter((i) => 'áéíóú'.indexOf(chars[i]) >= 0);
      // Move accent to a different vowel (keep ñ)
      const base = chars.map((c) => ('áéíóú'.indexOf(c) >= 0 ? UNACCENT_MAP[c] : c));
      for (let i = 0; i < base.length; i++) {
        if ('aeiou'.indexOf(base[i]) < 0) continue;
        if (accentIdx.includes(i)) continue;
        const v = base.slice(); v[i] = ACCENT_MAP[v[i]];
        add(v.join(''));
      }
      // Double accents (keep original + add another)
      if (accentIdx.length) {
        for (let i = 0; i < chars.length; i++) {
          if ('aeiou'.indexOf(chars[i]) < 0) continue;
          const v = chars.slice(); v[i] = ACCENT_MAP[v[i]];
          add(v.join(''));
        }
      }
      // ñ ↔ n
      if (w.indexOf('ñ') >= 0) add(w.replace(/ñ/g, 'n'));
      else if (/n/.test(w) && set.size < max) {
        const idx = w.indexOf('n'); add(w.slice(0, idx) + 'ñ' + w.slice(idx + 1));
      }
      // Common letter confusions: c↔s, b↔v, y↔ll, missing h — only if still short on variants
      if (set.size < max) {
        const swaps = [['c', 's'], ['s', 'c'], ['b', 'v'], ['v', 'b'], ['z', 's'], ['qu', 'k'], ['ll', 'y']];
        for (const [from, to] of swaps) {
          const idx = w.indexOf(from);
          if (idx >= 0) add(w.slice(0, idx) + to + w.slice(idx + from.length));
          if (set.size >= max) break;
        }
      }
      return Array.from(set).slice(0, max);
    },
  };
  PQ.Text = Text;

  /* ------------------------------------------------------------
     Storage helpers
     ------------------------------------------------------------ */
  const Store = {
    get(key, fallback) {
      try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); } catch (e) { return fallback; }
    },
    set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* private mode */ } },
    remove(key) { try { localStorage.removeItem(key); } catch (e) { /* ignore */ } },
  };
  PQ.Store = Store;

  /* ------------------------------------------------------------
     Settings
     ------------------------------------------------------------ */
  const SETTINGS_KEY = 'pq.settings.v1';
  const DEFAULT_SETTINGS = { cats: null /* null = all */, sound: true, music: true, speech: true, strictArticles: false, volMaster: 1, volSfx: 1, volMusic: 0.2 };
  // The unit (vocab sheet) this page runs on; js/data.js picked it before this file loaded.
  const UNIT = window.VOCAB_UNIT || null;
  const UNIT_SUFFIX = UNIT && UNIT.storage ? '.' + UNIT.storage : '';
  const Settings = {
    _s: Object.assign({}, DEFAULT_SETTINGS, Store.get(SETTINGS_KEY, {})),
    // Sound and volume settings are device-wide; the group filter belongs to a unit
    // ('cats' for Unidad 1, 'cats.u2' for Unidad 2), so switching units never carries it over.
    _key(k) { return k === 'cats' ? 'cats' + UNIT_SUFFIX : k; },
    get(k) { const v = Settings._s[Settings._key(k)]; return v === undefined ? DEFAULT_SETTINGS[k] : v; },
    set(k, v) { Settings._s[Settings._key(k)] = v; Store.set(SETTINGS_KEY, Settings._s); window.dispatchEvent(new CustomEvent('pq:settings', { detail: { key: k, value: v } })); },
    all() { const a = Object.assign({}, Settings._s); a.cats = Settings.get('cats'); return a; },
    defaults() { return Object.assign({}, DEFAULT_SETTINGS); },
  };
  PQ.Settings = Settings;

  /* ------------------------------------------------------------
     Vocab — access to the word list
     ------------------------------------------------------------ */
  const Vocab = {
    all() { return window.VOCAB.slice(); },
    categories() { return window.VOCAB_CATEGORIES.slice(); },
    category(id) { return window.VOCAB_CATEGORIES.find((c) => c.id === id) || null; },
    byId(id) { return window.VOCAB.find((e) => e.id === id) || null; },
    byCategory(cat) { return window.VOCAB.filter((e) => e.cat === cat); },
    /** The sections of the sheet (prepositions, estar, nouns): a label per word, not a filter. */
    topics() { return (window.VOCAB_TOPICS || []).slice(); },
    topic(id) { return (window.VOCAB_TOPICS || []).find((t) => t.id === id) || null; },
    byTopic(id) { return window.VOCAB.filter((e) => e.topic === id); },
    /** Words enabled by the user's category filter (never empty: falls back to all). */
    active() {
      const cats = Settings.get('cats');
      if (!Array.isArray(cats) || !cats.length) return Vocab.all();
      const list = window.VOCAB.filter((e) => cats.includes(e.cat));
      return list.length ? list : Vocab.all();
    },
    /** Words that contain at least one accent / ñ (great for accent drills). */
    withAccents(list) { return (list || Vocab.active()).filter((e) => Text.hasAccent(e.base)); },
    meta() { return window.VOCAB_META; },
    /** The active unit record ({ id, n, es, en, vocab, meta, ... }). */
    unit() { return window.VOCAB_UNIT || null; },
  };
  PQ.Vocab = Vocab;

  /* ------------------------------------------------------------
     Units — the vocab sheets the site knows (js/units/*.js), one active at a time.
     Progress and the group filter are kept per unit; sound settings and game
     preferences are shared. Switching saves the choice and reloads the page.
     ------------------------------------------------------------ */
  const Units = {
    all() { return window.VocabUnits ? window.VocabUnits.all() : []; },
    get(id) { return window.VocabUnits ? window.VocabUnits.get(id) : null; },
    active() { return window.VOCAB_UNIT || null; },
    isActive(id) { return !!(window.VOCAB_UNIT && window.VOCAB_UNIT.id === id); },
    /** How far a unit has been practised on this device (reads its own progress record, active or not). */
    summaryOf(unit) {
      const key = window.VocabUnits ? window.VocabUnits.storageKey('progress.v1', unit) : 'pq.progress.v1';
      const d = Store.get(key, null) || { words: {}, xp: 0 };
      const ids = new Set(unit.vocab.map((e) => e.id));
      let seen = 0, mastered = 0;
      Object.keys(d.words || {}).forEach((id) => { if (!ids.has(id)) return; const w = d.words[id]; if (w && (w.n || 0) > 0) seen++; if (w && (w.box || 0) >= 5) mastered++; });
      return { total: unit.vocab.length, seen, mastered, xp: d.xp || 0 };
    },
    /** Switch units: remembered for this device, then the page reloads on the same route. */
    select(id) {
      if (!window.VocabUnits || Units.isActive(id)) return false;
      const u = window.VocabUnits.select(id);
      return !!u;
    },
    /** A short label: "Unidad 2 · Adjectives, ser and describing people". */
    label(unit) { return unit.es + ' · ' + unit.meta.unit; },
  };
  PQ.Units = Units;

  /* ------------------------------------------------------------
     Progress — per-word mastery (Leitner boxes) + XP, persisted
     ------------------------------------------------------------ */
  const PROGRESS_KEY = 'pq' + UNIT_SUFFIX + '.progress.v1';   // Unidad 1 keeps the original key, later units get their own
  const MAX_BOX = 5;
  const Progress = {
    _d: Store.get(PROGRESS_KEY, { words: {}, xp: 0, sessions: 0, games: {}, bestStreak: 0, totalAnswers: 0, totalCorrect: 0 }),
    _save() { Store.set(PROGRESS_KEY, Progress._d); window.dispatchEvent(new CustomEvent('pq:progress')); },
    _w(id) {
      const w = Progress._d.words[id] || (Progress._d.words[id] = { n: 0, ok: 0, acc: 0, wrong: 0, streak: 0, best: 0, box: 0, last: 0, due: 0, ease: 2.5, interval: 0 });
      return w;
    },
    word(id) { return Object.assign({ n: 0, ok: 0, acc: 0, wrong: 0, streak: 0, best: 0, box: 0, last: 0, due: 0, ease: 2.5, interval: 0 }, Progress._d.words[id] || {}); },
    box(id) { return Progress.word(id).box; },
    /** 0..1 mastery fraction for a word. */
    mastery(id) { return Progress.box(id) / MAX_BOX; },
    /**
     * Record an answer. status: 'correct' | 'accent' | 'wrong'.
     * Returns { xp, box, levelUp }.
     */
    record(id, status, opts) {
      opts = opts || {};
      const w = Progress._w(id);
      const now = Date.now();
      w.n++; w.last = now;
      Progress._d.totalAnswers++;
      let xp = 0;
      if (status === 'correct') {
        w.ok++; w.streak++; w.best = Math.max(w.best, w.streak);
        w.box = Math.min(MAX_BOX, w.box + 1);
        Progress._d.totalCorrect++;
        // SM-2 style scheduling
        w.interval = w.interval === 0 ? 1 : w.interval === 1 ? 3 : Math.round(w.interval * w.ease);
        w.ease = Math.min(3.0, w.ease + 0.08);
        xp = 10 + w.box * 2 + (opts.bonus || 0);
      } else if (status === 'accent') {
        w.acc++; w.streak = 0;
        w.box = Math.max(0, w.box - 1);
        w.interval = 1; w.ease = Math.max(1.3, w.ease - 0.15);
        xp = 2;
      } else {
        w.wrong++; w.streak = 0;
        w.box = Math.max(0, w.box - 1);
        w.interval = 0; w.ease = Math.max(1.3, w.ease - 0.25);
        xp = 0;
      }
      w.due = now + w.interval * 24 * 3600 * 1000;
      const before = Progress.level();
      Progress._d.xp += xp;
      const levelUp = Progress.level() > before;
      Progress._save();
      return { xp, box: w.box, levelUp, level: Progress.level() };
    },
    addXp(n) { const before = Progress.level(); Progress._d.xp += Math.max(0, n | 0); Progress._save(); return Progress.level() > before; },
    xp() { return Progress._d.xp; },
    /** Level curve: level n requires 100 * n * (n+1) / 2 xp cumulative. */
    level() { let lvl = 1; while (Progress._d.xp >= Progress.xpForLevel(lvl + 1)) lvl++; return lvl; },
    xpForLevel(lvl) { return 100 * (lvl - 1) * lvl / 2; },
    levelProgress() {
      const lvl = Progress.level();
      const cur = Progress.xpForLevel(lvl), next = Progress.xpForLevel(lvl + 1);
      return { level: lvl, xp: Progress._d.xp, cur, next, frac: Math.min(1, (Progress._d.xp - cur) / (next - cur)) };
    },
    /**
     * Game high scores: Progress.best('platformer') / Progress.setBest('platformer', 1200, extra, onBest).
     *  - counts a play and updates `best` when `score` beats it
     *  - `extra` is merged into the game's record on EVERY call (per-mode bests, last-run info, …)
     *  - `onBest` is merged ONLY when this score is a new best (metadata of the best run, e.g. the wave reached)
     *  - `lastScore` / `lastAt` always describe the most recent run
     * Returns true when the score is a new best.
     */
    best(gameId) { return (Progress._d.games[gameId] || {}).best || 0; },
    gameStats(gameId) { return Object.assign({ best: 0, plays: 0 }, Progress._d.games[gameId] || {}); },
    /** Merge metadata into a game's record without touching best / plays (e.g. the highest level unlocked). */
    setGameMeta(gameId, extra) {
      const g = Progress._d.games[gameId] || (Progress._d.games[gameId] = { best: 0, plays: 0 });
      Object.assign(g, extra || {});
      Progress._save();
      return g;
    },
    /** Save a milestone score mid-run (e.g. a level completed) without counting a play. Returns true on a new best. */
    touchBest(gameId, score, onBest) {
      const g = Progress._d.games[gameId] || (Progress._d.games[gameId] = { best: 0, plays: 0 });
      const isNew = score > g.best;
      if (isNew) { g.best = score; if (onBest) Object.assign(g, onBest); Progress._save(); }
      return isNew;
    },
    setBest(gameId, score, extra, onBest) {
      const g = Progress._d.games[gameId] || (Progress._d.games[gameId] = { best: 0, plays: 0 });
      g.plays++;
      const isNew = score > g.best;
      if (isNew) { g.best = score; if (onBest) Object.assign(g, onBest); }
      if (extra) Object.assign(g, extra);
      g.lastScore = score; g.lastAt = Date.now();
      Progress._save();
      return isNew;
    },
    noteStreak(n) { if (n > Progress._d.bestStreak) { Progress._d.bestStreak = n; Progress._save(); } },
    bestStreak() { return Progress._d.bestStreak; },
    totals() { return { answers: Progress._d.totalAnswers, correct: Progress._d.totalCorrect, xp: Progress._d.xp }; },
    /** Weighted pick weight: weak / unseen / overdue words come up more. */
    weight(entry) {
      const w = Progress.word(entry.id);
      let s = Math.pow(MAX_BOX + 1 - w.box, 2); // 36 (box0) .. 1 (box5)
      if (w.n === 0) s += 20;
      if (w.acc > w.ok) s += 10; // accent trouble
      if (w.due && w.due < Date.now()) s += 8;
      if (w.last && Date.now() - w.last < 60 * 1000) s *= 0.35; // just seen
      return Math.max(0.5, s);
    },
    /**
     * Pick `count` entries from `pool` (default Vocab.active()), weighted toward weak words,
     * avoiding ids in `exclude` where possible. Never returns duplicates.
     */
    pick(count, opts) {
      opts = opts || {};
      const pool = (opts.pool || Vocab.active()).slice();
      const exclude = new Set(opts.exclude || []);
      count = Math.max(0, Math.min(count == null ? 1 : count, pool.length));
      let candidates = pool.filter((e) => !exclude.has(e.id));
      if (candidates.length < count) candidates = pool;
      const out = [];
      const rng = opts.rng;
      while (out.length < count && candidates.length) {
        const weights = candidates.map((e) => (opts.uniform ? 1 : Progress.weight(e)));
        const total = weights.reduce((a, b) => a + b, 0);
        let r = (rng ? rng() : Math.random()) * total;
        let idx = 0;
        for (; idx < candidates.length - 1; idx++) { r -= weights[idx]; if (r <= 0) break; }
        out.push(candidates[idx]);
        candidates.splice(idx, 1);
      }
      return out;
    },
    pickOne(opts) { return Progress.pick(1, opts)[0]; },
    /** Weakest n entries (lowest box, then most accent errors), only among seen words unless includeUnseen. */
    weakest(n, opts) {
      opts = opts || {};
      const list = (opts.pool || Vocab.all()).filter((e) => opts.includeUnseen || Progress.word(e.id).n > 0);
      return Rand.shuffle(list)                       // ties (e.g. a fresh profile) come out in random order, not sheet order
        .map((e) => ({ e, w: Progress.word(e.id) }))
        .sort((x, y) => (x.w.box - y.w.box) || ((y.w.acc + y.w.wrong) - (x.w.acc + x.w.wrong)) || (x.w.ok - y.w.ok))
        .slice(0, n || 5)
        .map((x) => x.e);
    },
    /** Entries due for review (SRS), soonest first. */
    due(pool) {
      const now = Date.now();
      return (pool || Vocab.active()).filter((e) => { const w = Progress.word(e.id); return w.n === 0 || w.due <= now; })
        .sort((a, b) => Progress.word(a.id).due - Progress.word(b.id).due);
    },
    summary(pool) {
      pool = pool || Vocab.all();
      const boxes = [0, 0, 0, 0, 0, 0];
      let seen = 0, mastered = 0, solid = 0, sum = 0;
      pool.forEach((e) => { const w = Progress.word(e.id); boxes[w.box]++; if (w.n) seen++; if (w.box >= MAX_BOX) mastered++; if (w.box >= 3) solid++; sum += w.box; });
      return { total: pool.length, seen, mastered, solid, boxes, avg: pool.length ? sum / (pool.length * MAX_BOX) : 0 };
    },
    reset() { Progress._d = { words: {}, xp: 0, sessions: 0, games: {}, bestStreak: 0, totalAnswers: 0, totalCorrect: 0 }; Progress._save(); },
    MAX_BOX,
  };
  PQ.Progress = Progress;

  /* ------------------------------------------------------------
     Quiz — question generators
     Every question: { kind, entry, prompt, sub, canonical, accepted }
     ------------------------------------------------------------ */
  const Quiz = {
    /** Typed-answer question: show English, type Spanish. gender: 'm' | 'f' | undefined */
    typed(entry, opts) {
      opts = opts || {};
      let gender = opts.gender;
      if (entry.forms && gender === undefined && Rand.chance(0.5)) gender = Rand.pick(['m', 'f']);
      let accepted = entry.answers.slice();
      let canonical = entry.answers[0];
      let sub = '';
      if (entry.forms && gender) {
        canonical = entry.forms[gender];
        accepted = [canonical];
        sub = gender === 'm' ? 'masculine form' : 'feminine form';
      } else if (entry.forms) {
        sub = 'either form is fine';
      }
      const verb = entry.verb || (entry.topic === 'estar' ? 'estar' : null);
      if (!sub && verb) sub = 'a form of ' + verb;
      return { kind: 'typed', entry, prompt: entry.en, sub, canonical, accepted, hint: Quiz.hint(entry, canonical) };
    },
    /** Multiple-choice: show English, choose the correctly spelled Spanish among accent traps. */
    choice(entry, opts) {
      opts = opts || {};
      const n = opts.options || 4;
      const correct = entry.base;
      const variants = Rand.shuffle(Text.accentVariants(correct, 8));
      const distract = variants.slice(0, n - 1);
      if (distract.length < n - 1) {
        const pool = Rand.shuffle(Vocab.all().filter((e) => e.id !== entry.id && e.cat === entry.cat));
        for (const e of pool) { if (distract.length >= n - 1) break; if (!distract.includes(e.base)) distract.push(e.base); }
      }
      const options = Rand.shuffle([{ text: correct, correct: true }].concat(distract.map((t) => ({ text: t, correct: false }))));
      return { kind: 'choice', entry, prompt: entry.en, sub: 'pick the correct spelling', canonical: correct, accepted: [correct], options };
    },
    /** Reverse choice: show Spanish, choose the English meaning. */
    meaning(entry, opts) {
      opts = opts || {};
      const n = opts.options || 4;
      const pool = Rand.shuffle(Vocab.all().filter((e) => e.id !== entry.id && e.en !== entry.en));
      const same = pool.filter((e) => e.cat === entry.cat), other = pool.filter((e) => e.cat !== entry.cat);
      const distract = same.concat(other).slice(0, n - 1).map((e) => ({ text: e.en, correct: false }));
      const options = Rand.shuffle([{ text: entry.en, correct: true }].concat(distract));
      return { kind: 'meaning', entry, prompt: entry.es, sub: 'what does it mean?', canonical: entry.en, accepted: [entry.en], options };
    },
    /** Accent placement: show the word without accents; user clicks the letters that need one (or "no accent"). */
    accent(entry) {
      const word = entry.base.normalize('NFC');
      const shown = Text.stripAccents(word);
      const needs = Text.accentPositions(word);
      return { kind: 'accent', entry, prompt: shown, sub: entry.en, canonical: word, accepted: [word], shown, needs, letters: shown.split('') };
    },
    /** Random kind. kinds default ['typed','choice','accent'] (accent only if word has accents). */
    any(entry, kinds) {
      kinds = (kinds || ['typed', 'choice', 'accent']).filter((k) => k !== 'accent' || Text.hasAccent(entry.base));
      const k = Rand.pick(kinds) || 'typed';
      return Quiz[k](entry);
    },
    /** Short hint for a word: first letter + accent note. */
    hint(entry, canonical) {
      const w = (canonical || entry.base).normalize('NFC');
      const acc = Text.accentPositions(w).map((i) => w[i]);
      const first = w.charAt(0);
      const parts = ['Starts with "' + first + '"', w.replace(/\s/g, '').length + ' letters'];
      if (acc.length) parts.push('has ' + acc.join(' '));
      else parts.push('no accents');
      return parts.join(' · ');
    },
    /** Grade any question. For typed: input string. For choice/meaning: option object. For accent: array of selected indexes. */
    grade(q, answer) {
      if (q.kind === 'typed') return Text.check(answer, q.accepted, q.canonical);
      if (q.kind === 'choice' || q.kind === 'meaning') {
        const opt = answer;
        if (!opt) return { status: 'empty', expected: q.canonical };
        if (opt.correct) return { status: 'correct', input: opt.text, expected: q.canonical };
        if (q.kind === 'choice' && Text.stripAccents(opt.text) === Text.stripAccents(q.canonical)) return { status: 'accent', input: opt.text, expected: q.canonical };
        return { status: 'wrong', input: opt.text, expected: q.canonical };
      }
      if (q.kind === 'accent') {
        const sel = (answer || []).slice().sort((a, b) => a - b);
        const need = q.needs.slice().sort((a, b) => a - b);
        const same = sel.length === need.length && sel.every((v, i) => v === need[i]);
        return { status: same ? 'correct' : 'accent', input: sel, expected: q.canonical };
      }
      return { status: 'wrong', expected: q.canonical };
    },
  };
  PQ.Quiz = Quiz;

  /* ------------------------------------------------------------
     UI — element builder, toasts, modal, accent bar, confetti
     ------------------------------------------------------------ */
  const UI = {
    /** Where floating layers go: inside the fullscreen element when one is active, else <body>. */
    /**
     * The tallest a game stage can be so the whole game shell (top bar, HUD, stage, controls, help) fits in the
     * viewport under the sticky header: the play area fills the screen instead of a strip of it.
     */
    fitStage(stageEl, min, max) {
      const vh = window.innerHeight || 800;
      const full = !!document.fullscreenElement;
      const header = full ? null : document.querySelector('.site-header');
      const hh = header ? header.getBoundingClientRect().height : 0;
      const shell = stageEl.closest('.game-shell') || stageEl.parentElement;
      let above = 0, below = 0, seen = false, n = 0;
      if (shell) for (const el of shell.children) { if (el === stageEl) { seen = true; n++; continue; } const r = el.getBoundingClientRect().height; if (!r) continue; n++; if (seen) below += r; else above += r; }
      const gap = shell ? parseFloat(getComputedStyle(shell).rowGap || getComputedStyle(shell).gap) || 0 : 0;
      const page = stageEl.closest('.page');
      const pcs = page ? getComputedStyle(page) : null;
      const pad = pcs ? (parseFloat(pcs.paddingTop) || 0) + (parseFloat(pcs.paddingBottom) || 0) : 48;
      const h = Math.floor(vh - hh - above - below - gap * Math.max(0, n - 1) - pad - 8);
      return Math.max(min || 320, Math.min(max || 1400, h));
    },
    /** Monoline glyphs for the game cards (no emoji): a bolt, an anvil, a target, a meteor, cards, a car. */
    glyph(id) {
      const paths = {
        platformer: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
        spell: '<path d="M3 9h12l5-3v4l-4 2v2h-5l1 4H8l1-4H5a2 2 0 0 1-2-2z"/>',
        accent: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.5"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/>',
        blaster: '<path d="M21 3l-8.5 8.5M21 3c-2.3 1-4.3 2.4-6 4.2"/><circle cx="8.5" cy="15.5" r="5"/>',
        flash: '<rect x="3" y="6" width="12" height="15" rx="2"/><path d="M8 3h11a2 2 0 0 1 2 2v12"/>',
        highway: '<path d="M3 13l2.2-5.2A1.5 1.5 0 0 1 6.6 7h10.8a1.5 1.5 0 0 1 1.4.8L21 13v5H3z"/><circle cx="7.5" cy="17.5" r="1.6"/><circle cx="16.5" cy="17.5" r="1.6"/><path d="M5 13h14"/>',
        final: '<path d="M3 9l9-4 9 4-9 4z"/><path d="M7 11v5c0 1.5 2.5 3 5 3s5-1.5 5-3v-5"/><path d="M21 9v6"/>',
      };
      const p = paths[id]; if (!p) return null;
      return '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';
    },
    layerRoot() { return document.fullscreenElement || document.webkitFullscreenElement || document.body; },
    /** h('div.card', {onclick}, 'text', child, ...) */
    h(tag, props) {
      const children = Array.prototype.slice.call(arguments, 2);
      const parts = tag.split('.');
      const el = document.createElement(parts[0] || 'div');
      if (parts.length > 1) el.className = parts.slice(1).join(' ');
      if (props) {
        for (const k in props) {
          const v = props[k];
          if (v == null) continue;
          if (k === 'class' || k === 'className') el.className += (el.className ? ' ' : '') + v;
          else if (k === 'style' && typeof v === 'object') { for (const sk in v) { if (sk.indexOf('--') === 0) el.style.setProperty(sk, v[sk]); else el.style[sk] = v[sk]; } }
          else if (k === 'html') el.innerHTML = v;
          else if (k === 'dataset') Object.assign(el.dataset, v);
          else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
          else if (k in el && k !== 'list' && k !== 'form') { try { el[k] = v; } catch (e) { el.setAttribute(k, v); } }
          else el.setAttribute(k, v);
        }
      }
      const append = (c) => {
        if (c == null || c === false) return;
        if (Array.isArray(c)) c.forEach(append);
        else if (c instanceof Node) el.appendChild(c);
        else el.appendChild(document.createTextNode(String(c)));
      };
      children.forEach(append);
      return el;
    },
    clear(el) { while (el && el.firstChild) el.removeChild(el.firstChild); return el; },
    toast(msg, kind, ms) {
      const root = UI.layerRoot();
      let stack = root.querySelector(':scope > .toast-stack');
      if (!stack) { stack = UI.h('div.toast-stack'); root.appendChild(stack); }
      const t = UI.h('div.toast' + (kind ? '.' + kind : ''), { role: 'status' }, msg);
      stack.appendChild(t);
      while (stack.children.length > 3) stack.removeChild(stack.firstChild);
      setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, ms || 2200);
      return t;
    },
    /** The unit picker dialog: one row per vocab sheet, the active one marked; choosing another reloads on it. */
    unitPicker() {
      let modal = null;
      const list = UI.h('div.unit-list', { role: 'list' });
      Units.all().forEach((u) => {
        const on = Units.isActive(u.id);
        const st = Units.summaryOf(u);
        list.appendChild(UI.h('button.unit-opt' + (on ? '.is-active' : ''), { type: 'button', role: 'listitem', dataset: { unit: u.id }, 'aria-current': on ? 'true' : null,
          onclick: () => { if (on) { modal.close(); return; } Sound.play('click'); Units.select(u.id); } },
          UI.h('span.unit-opt-n', null, String(u.n)),
          UI.h('span.unit-opt-text', null,
            UI.h('span.unit-opt-name', null, u.es, on ? UI.h('span.unit-opt-now', null, 'current') : null),
            UI.h('span.unit-opt-desc', null, u.meta.unit),
            UI.h('span.unit-opt-meta', null, st.total + ' words' + (st.seen ? ' · ' + st.seen + ' practiced · ' + st.mastered + ' mastered' : ' · not started'))),
          UI.h('span.unit-opt-arrow', { 'aria-hidden': 'true' }, on ? '✓' : '→')));
      });
      modal = UI.modal({
        title: 'Which unit?',
        content: UI.h('div.stack', null,
          UI.h('p.text-2.small', { style: { margin: 0 } }, 'Each unit is its own word list with its own progress. Sound settings are shared.'),
          list),
      });
      return modal;
    },
    /** modal({title, content: Node|string, closable: true, onClose, large}) → { el, close } */
    modal(opts) {
      opts = opts || {};
      const content = typeof opts.content === 'string' ? UI.h('div', { html: opts.content }) : opts.content;
      const box = UI.h('div.modal' + (opts.large ? '.modal-lg' : ''), { role: 'dialog', 'aria-modal': 'true', tabindex: '-1' });
      const backdrop = UI.h('div.modal-backdrop', null, box);
      const previousFocus = document.activeElement;
      const openedAt = performance.now();
      let closed = false;
      const close = () => {
        if (closed) return; closed = true;
        backdrop.remove();
        document.removeEventListener('keydown', onKey);
        // Give focus back to where it was (if still on the page) — on the next frame, so the keystroke
        // that closed the dialog (e.g. a held Enter) cannot re-activate the button that opened it.
        if (opts.restoreFocus !== false && previousFocus && typeof previousFocus.focus === 'function' && previousFocus !== document.body) {
          requestAnimationFrame(() => { if (previousFocus.isConnected && !document.querySelector('.modal-backdrop')) { try { previousFocus.focus({ preventScroll: true }); } catch (e) { /* ignore */ } } });
        }
        if (opts.onClose) opts.onClose();
      };
      const onKey = (e) => {
        if (e.key === 'Escape' && opts.closable !== false) { e.preventDefault(); close(); return; }
        // the dialog box holds focus when it has no input: keep Space / arrows / page keys from scrolling the page behind it
        if (document.activeElement === box && /^(Space|ArrowUp|ArrowDown|PageUp|PageDown)$/.test(e.code || '')) e.preventDefault();
      };
      if (opts.title || opts.closable !== false) {
        box.appendChild(UI.h('div.modal-head', null,
          UI.h('h3', null, opts.title || ''),
          opts.closable !== false ? UI.h('button.modal-close', { type: 'button', 'aria-label': 'Close', onclick: close }, '✕') : null));
      }
      if (content) box.appendChild(content);
      // Clicking the dim backdrop closes — but not the second half of a double-click / double-tap that opened it
      backdrop.addEventListener('mousedown', (e) => { if (e.target === backdrop && opts.closable !== false && performance.now() - openedAt > 350) close(); });
      document.addEventListener('keydown', onKey);
      UI.layerRoot().appendChild(backdrop);
      // Move focus into the dialog so keystrokes never reach inputs behind the backdrop.
      // A text input inside gets focus; otherwise the dialog box itself (never a button, so a held
      // Space/Enter cannot "click" something by accident).
      if (opts.focus !== false) {
        const inp = box.querySelector('input:not([type=hidden]), textarea, select');
        try { (inp || box).focus({ preventScroll: true }); } catch (e) { /* ignore */ }
      }
      return { el: box, backdrop, close };
    },
    /** Insert text at the caret of an input (keeps focus). */
    insertAtCaret(input, text) {
      const start = input.selectionStart == null ? input.value.length : input.selectionStart;
      const end = input.selectionEnd == null ? start : input.selectionEnd;
      const v = input.value;
      input.value = v.slice(0, start) + text + v.slice(end);
      const pos = start + text.length;
      try { input.setSelectionRange(pos, pos); } catch (e) { /* not supported for this type */ }
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.focus();
    },
    /**
     * Attach Spanish typing helpers to an <input>:
     *  - an on-screen accent bar (á é í ó ú ñ ü ¿ ¡)
     *  - backtick ( ` ) toggles the accent on the character before the caret (a→á, n→ñ)
     * Returns the bar element (already inserted after the input unless opts.mount is given).
     */
    accentBar(input, opts) {
      opts = opts || {};
      const keys = opts.keys || ['á', 'é', 'í', 'ó', 'ú', 'ñ', 'ü', '¿', '¡'];
      const bar = UI.h('div.accent-bar', { role: 'toolbar', 'aria-label': 'Spanish characters' });
      keys.forEach((k) => {
        const b = UI.h('button.accent-key', { type: 'button', tabindex: '-1', 'aria-label': 'insert ' + k }, k);
        b.addEventListener('mousedown', (e) => e.preventDefault()); // keep input focus
        b.addEventListener('click', () => UI.insertAtCaret(input, k));
        bar.appendChild(b);
      });
      input.addEventListener('keydown', (e) => {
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
        }
      });
      input.setAttribute('autocomplete', 'off');
      input.setAttribute('autocapitalize', 'off');
      input.setAttribute('autocorrect', 'off');
      input.setAttribute('spellcheck', 'false');
      input.setAttribute('lang', 'es');
      const hint = opts.hint === false ? null : UI.h('div.accent-hint', { html: 'Tip: type a vowel or <b>n</b> then press <span class="kbd">`</span> to add its accent' });
      if (opts.mount) { opts.mount.appendChild(bar); if (hint) opts.mount.appendChild(hint); }
      else { input.insertAdjacentElement('afterend', bar); if (hint) bar.insertAdjacentElement('afterend', hint); }
      return bar;
    },
    /** Celebration particles. */
    confetti(opts) {
      opts = opts || {};
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const canvas = UI.h('canvas.confetti-canvas');
      UI.layerRoot().appendChild(canvas);
      const ctx = canvas.getContext('2d');
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = window.innerWidth * dpr; canvas.height = window.innerHeight * dpr;
      canvas.style.width = window.innerWidth + 'px'; canvas.style.height = window.innerHeight + 'px';
      ctx.scale(dpr, dpr);
      const colors = ['#4da3ff', '#2b7fe6', '#ff8a2b', '#ffb347', '#ef3b4d', '#ffb347', '#ff8a2b'];
      const n = opts.count || 120;
      const ox = opts.x == null ? window.innerWidth / 2 : opts.x, oy = opts.y == null ? window.innerHeight * 0.4 : opts.y;
      const ps = Array.from({ length: n }, () => {
        const a = Math.random() * Math.PI * 2, s = 4 + Math.random() * 9;
        return { x: ox, y: oy, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 4, r: 3 + Math.random() * 4, c: colors[(Math.random() * colors.length) | 0], rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3, life: 1 };
      });
      let t0 = performance.now();
      const step = (t) => {
        const dt = Math.min(0.05, (t - t0) / 1000); t0 = t;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        let alive = 0;
        ps.forEach((p) => {
          if (p.life <= 0) return; alive++;
          p.vy += 18 * dt; p.vx *= 0.99; p.x += p.vx * dt * 60; p.y += p.vy * dt * 60; p.rot += p.vr; p.life -= dt * 0.6;
          ctx.save(); ctx.globalAlpha = Math.max(0, p.life); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.c; ctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); ctx.restore();
        });
        if (alive) requestAnimationFrame(step); else canvas.remove();
      };
      requestAnimationFrame(step);
    },
    /** Mastery dots element for a word id. */
    masteryDots(id) {
      const box = Progress.box(id);
      const el = UI.h('span.mastery' + (box >= MAX_BOX ? '.m-max' : ''), { title: 'Mastery ' + box + '/' + MAX_BOX, 'aria-label': 'Mastery ' + box + ' of ' + MAX_BOX });
      for (let i = 0; i < MAX_BOX; i++) el.appendChild(UI.h('i' + (i < box ? '.on' : '')));
      return el;
    },
    /** Progress ring element. frac 0..1, label text. */
    ring(frac, label, size) {
      size = size || 120;
      const r = 50, c = 2 * Math.PI * r;
      const el = UI.h('div.ring', { style: { width: size + 'px', height: size + 'px' } });
      el.innerHTML = '<svg viewBox="0 0 120 120"><defs><linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4da3ff"/><stop offset="1" stop-color="#4da3ff"/></linearGradient></defs>' +
        '<circle class="ring-bg" cx="60" cy="60" r="' + r + '"/><circle class="ring-fg" cx="60" cy="60" r="' + r + '" stroke-dasharray="' + c + '" stroke-dashoffset="' + (c * (1 - Math.max(0, Math.min(1, frac)))) + '"/></svg>' +
        '<div class="ring-label">' + Text.esc(label == null ? Math.round(frac * 100) + '%' : label) + '</div>';
      return el;
    },
    fmtTime(sec) { sec = Math.max(0, Math.round(sec)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); },
    /** Three sliders (master, effects, music) bound to Settings; shared by the quick panel and the Settings page. */
    volumeSliders(opts) {
      opts = opts || {};
      const wrap = UI.h('div.vol-sliders');
      const cleanups = [];
      wrap._cleanup = () => { cleanups.splice(0).forEach((f) => f()); };
      if (opts.register) opts.register(wrap._cleanup);
      let lastTick = 0;
      [['volMaster', 'Volume', '🔊'], ['volSfx', 'Effects', '✨'], ['volMusic', 'Music', '🎵']].forEach(([key, label, icon]) => {
        const val = UI.h('span.vol-val.mono', null, Math.round(Sound.level(key) * 100));
        const input = UI.h('input.vol-range', { type: 'range', min: '0', max: '100', step: '1', value: String(Math.round(Sound.level(key) * 100)), 'aria-label': label + ' volume' });
        input.addEventListener('input', () => {
          Settings.set(key, Number(input.value) / 100);
          val.textContent = input.value;
          const now = performance.now();
          if (key !== 'volMusic' && now - lastTick > 140) { lastTick = now; Sound.play('tick'); }
        });
        const onSettings = (e) => {
          if (!wrap.isConnected) { wrap._cleanup(); return; }   // lazily let go once the sliders are gone from the page
          if (e.detail && e.detail.key === key && document.activeElement !== input) { input.value = String(Math.round(Sound.level(key) * 100)); val.textContent = input.value; }
        };
        window.addEventListener('pq:settings', onSettings);
        cleanups.push(() => window.removeEventListener('pq:settings', onSettings));
        wrap.appendChild(UI.h('label.vol-row', null, UI.h('span.vol-label', null, icon + ' ' + label), input, val));
      });
      return wrap;
    },
    /** Quick-access volume popover anchored to a button (one at a time; closes on outside click / Escape). */
    volumePanel(anchor) {
      const existing = document.querySelector('.vol-pop');
      if (existing) { existing.remove(); return null; }
      const muteBtn = UI.h('button.btn.btn-sm.btn-outline', { type: 'button' });
      const paintMute = () => { muteBtn.textContent = Sound.enabled() ? '🔇 Mute everything' : '🔊 Unmute'; };
      muteBtn.addEventListener('click', () => { Sound.toggle(); paintMute(); if (Sound.enabled()) Sound.play('click'); });
      paintMute();
      const musicBtn = UI.h('button.btn.btn-sm.btn-outline', { type: 'button' });
      const paintMusic = () => { musicBtn.textContent = Settings.get('music') !== false ? '🎵 Music on' : '🎵 Music off'; musicBtn.setAttribute('aria-pressed', Settings.get('music') !== false ? 'true' : 'false'); };
      musicBtn.addEventListener('click', () => { PQ.Music.toggle(); paintMusic(); });
      paintMusic();
      const sliders = UI.volumeSliders();
      const pop = UI.h('div.vol-pop.card', { role: 'dialog', 'aria-label': 'Volume' }, UI.h('div.row-between', null, UI.h('b', null, 'Sound'), UI.h('div.row', { style: { gap: '6px' } }, musicBtn, muteBtn)), sliders);
      const r = anchor.getBoundingClientRect();
      pop.style.top = (r.bottom + 8) + 'px';
      pop.style.right = Math.max(8, window.innerWidth - r.right) + 'px';
      if (r.top > window.innerHeight / 2) { pop.style.top = 'auto'; pop.style.bottom = (window.innerHeight - r.top + 8) + 'px'; }
      const close = () => { pop.remove(); sliders._cleanup(); document.removeEventListener('pointerdown', onDown, true); document.removeEventListener('keydown', onKey); };
      const onDown = (e) => { if (!pop.contains(e.target) && e.target !== anchor && !anchor.contains(e.target)) close(); };
      const onKey = (e) => { if (e.key === 'Escape') close(); };
      setTimeout(() => { document.addEventListener('pointerdown', onDown, true); document.addEventListener('keydown', onKey); }, 0);
      UI.layerRoot().appendChild(pop);
      return pop;
    },
    /** Floating dock on game pages: music on/off, volume and fullscreen (for the given page element). */
    gameDock(pageEl) {
      const music = UI.h('button.btn.btn-icon', { type: 'button', title: 'Music on / off', 'aria-label': 'Music' }, '🎵');
      const paintMusic = () => { const on = PQ.Music.enabled(); music.setAttribute('aria-pressed', on ? 'true' : 'false'); music.title = on ? 'Music off' : 'Music on'; };
      music.addEventListener('click', () => { PQ.Music.toggle(); paintMusic(); Sound.play('click'); });
      paintMusic();
      const vol = UI.h('button.btn.btn-icon', { type: 'button', title: 'Volume', 'aria-label': 'Volume', 'aria-pressed': 'true' }, '🔊');
      vol.addEventListener('click', () => UI.volumePanel(vol));
      const home = UI.h('a.btn.btn-icon', { href: '#/', title: 'Back to the site', 'aria-label': 'Home' }, '⌂');
      const dock = UI.h('div.game-dock', null, home, music, vol);
      const canFs = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled) && typeof pageEl.requestFullscreen === 'function';
      if (canFs) {
        const fs = UI.h('button.btn.btn-icon', { type: 'button', title: 'Fullscreen', 'aria-label': 'Fullscreen', 'aria-pressed': 'false' }, '⛶');
        const paintFs = () => { const on = document.fullscreenElement === pageEl; fs.setAttribute('aria-pressed', on ? 'true' : 'false'); fs.title = on ? 'Exit fullscreen (Esc)' : 'Fullscreen'; fs.textContent = on ? '✕' : '⛶'; };
        fs.addEventListener('click', () => {
          if (document.fullscreenElement) { document.exitFullscreen().catch(() => {}); }
          else { pageEl.requestFullscreen({ navigationUI: 'hide' }).catch(() => UI.toast('Fullscreen is not available here', 'warn')); }
          Sound.play('click');
        });
        document.addEventListener('fullscreenchange', paintFs);
        dock.appendChild(fs);
      }
      return dock;
    },
  };
  PQ.UI = UI;

  /* ------------------------------------------------------------
     Sound — tiny WebAudio synth (no assets needed)
     ------------------------------------------------------------ */
  const Sound = {
    _ctx: null,
    _unlocked: false,
    ctx() {
      if (!Sound._ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        try { Sound._ctx = new AC(); } catch (e) { return null; }
      }
      if (Sound._ctx.state === 'suspended') Sound._ctx.resume().catch(() => {});
      return Sound._ctx;
    },
    enabled() { return Settings.get('sound') !== false; },
    toggle() { Settings.set('sound', !Sound.enabled()); return Sound.enabled(); },
    /** 0..1 volume level for a settings key. */
    level(key) { const v = Number(Settings.get(key)); return isFinite(v) ? Math.max(0, Math.min(1, v)) : 1; },
    /** Effects loudness = master × effects. */
    gainFactor() { return Sound.level('volMaster') * Sound.level('volSfx'); },

    // ---- lofi effects bus: everything runs through a gentle lowpass, light compression and a small darkened room,
    //      so the effects sit in the same soft, warm space as the recordings instead of cutting through them ----
    _busNode: null, _busCtx: null, _noiseBuf: null,
    _bus_(ctx) {
      if (Sound._busNode && Sound._busCtx === ctx) return Sound._busNode;
      const inp = ctx.createGain(); inp.gain.value = 1;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3600; lp.Q.value = 0.4;
      const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -20; comp.knee.value = 14; comp.ratio.value = 3; comp.attack.value = 0.004; comp.release.value = 0.14;
      const send = ctx.createGain(); send.gain.value = 0.2;
      const dly = ctx.createDelay(0.5); dly.delayTime.value = 0.17;
      const fb = ctx.createGain(); fb.gain.value = 0.28;
      const dlp = ctx.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 1600;
      inp.connect(lp).connect(comp).connect(ctx.destination);
      inp.connect(send).connect(dly).connect(dlp); dlp.connect(fb).connect(dly); dlp.connect(comp);
      Sound._busNode = inp; Sound._busCtx = ctx;
      return inp;
    },
    _noise(ctx) {
      if (Sound._noiseBuf && Sound._noiseBuf.sampleRate === ctx.sampleRate) return Sound._noiseBuf;
      const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      Sound._noiseBuf = buf;
      return buf;
    },
    _vol(vol, fallback) { return (vol || fallback) * Sound.gainFactor(); },

    /** Soft marimba / kalimba-like note: a sine with quiet partials, a 5 ms attack and a lowpass that closes as it decays. `dark` mutes it further. */
    _pluck(freq, dur, vol, when, dark) {
      const ctx = Sound.ctx(); if (!ctx) return;
      vol = Sound._vol(vol, 0.12); if (vol <= 0.0002) return;
      const t = ctx.currentTime + (when || 0), bus = Sound._bus_(ctx);
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.6;
      f.frequency.setValueAtTime(Math.min(6000, freq * (dark ? 1.6 : 3.2)), t); f.frequency.exponentialRampToValueAtTime(Math.max(120, freq * (dark ? 0.9 : 1.1)), t + dur);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      f.connect(g).connect(bus);
      [[1, 1], [2, dark ? 0.12 : 0.3], [4, dark ? 0.03 : 0.08]].forEach(([mult, lvl]) => {
        const o = ctx.createOscillator(), og = ctx.createGain(); o.type = 'sine'; o.frequency.value = freq * mult; og.gain.value = lvl;
        o.connect(og).connect(f); o.start(t); o.stop(t + dur + 0.03);
      });
    },
    /** Muted low thump (a soft tom / dead kick): a sine falling from f0 to f1. Used where arcade games would buzz. */
    _thump(f0, f1, dur, vol, when) {
      const ctx = Sound.ctx(); if (!ctx) return;
      vol = Sound._vol(vol, 0.15); if (vol <= 0.0002) return;
      const t = ctx.currentTime + (when || 0), bus = Sound._bus_(ctx);
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine';
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(25, f1), t + dur * 0.8);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(bus); o.start(t); o.stop(t + dur + 0.03);
    },
    /** A puff of filtered air: bandpassed noise sweeping from f0 to f1 (brush hits, whooshes, dust). */
    _puff(dur, vol, when, f0, f1, q) {
      const ctx = Sound.ctx(); if (!ctx) return;
      vol = Sound._vol(vol, 0.08); if (vol <= 0.0002) return;
      const t = ctx.currentTime + (when || 0), bus = Sound._bus_(ctx);
      const src = ctx.createBufferSource(); src.buffer = Sound._noise(ctx); src.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = q || 1;
      bp.frequency.setValueAtTime(f0, t); bp.frequency.exponentialRampToValueAtTime(Math.max(60, f1 || f0), t + dur);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(bp).connect(g).connect(bus); src.start(t); src.stop(t + dur + 0.03);
    },
    /** A slow, quiet chord swell under the bigger moments (win, level up). */
    _swell(freqs, dur, vol, when) {
      const ctx = Sound.ctx(); if (!ctx) return;
      vol = Sound._vol(vol, 0.04); if (vol <= 0.0002) return;
      const t = ctx.currentTime + (when || 0), bus = Sound._bus_(ctx);
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1400;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      f.connect(g).connect(bus);
      freqs.forEach((fr) => { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = fr; o.connect(f); o.start(t); o.stop(t + dur + 0.03); });
    },
    _tone(freq, dur, type, vol, when, slide) {
      const ctx = Sound.ctx(); if (!ctx) return;
      vol = Sound._vol(vol, 0.12); if (vol <= 0.0002) return;
      const t = ctx.currentTime + (when || 0), bus = Sound._bus_(ctx);
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(bus); o.start(t); o.stop(t + dur + 0.02);
    },
    /** Public pitched tone (respects the mute setting, runs through the lofi bus): Sound.tone(freq, dur, type?, vol?, when?, slideToFreq?) */
    tone(freq, dur, type, vol, when, slide) { if (!Sound.enabled()) return; try { Sound._tone(freq, dur, type, vol, when, slide); } catch (e) { /* audio not available */ } },
    // notes used by the effects (C major pentatonic, a key that sits well under both recordings)
    N: { C4: 261.63, E4: 329.63, G4: 392.0, A4: 440.0, C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880.0, C6: 1046.5, D6: 1174.66, E6: 1318.51, G6: 1567.98 },
    play(name) {
      if (!Sound.enabled()) return;
      const N = Sound.N;
      try {
        switch (name) {
          case 'correct': Sound._pluck(N.E5, 0.35, 0.15); Sound._pluck(N.A5, 0.5, 0.14, 0.09); Sound._pluck(N.E6, 0.6, 0.05, 0.18); break;
          case 'accent': Sound._pluck(N.G5, 0.3, 0.13); Sound._pluck(N.E5, 0.42, 0.12, 0.11); break;
          case 'wrong': Sound._thump(180, 110, 0.3, 0.22); Sound._pluck(220, 0.32, 0.07, 0.02, true); Sound._puff(0.14, 0.05, 0, 500, 240, 0.8); break;
          case 'jump': Sound._puff(0.13, 0.16, 0, 600, 1900, 1.2); Sound._tone(260, 0.13, 'sine', 0.09, 0, 520); break;
          case 'coin': Sound._pluck(N.A5, 0.2, 0.1); Sound._pluck(N.E6, 0.32, 0.09, 0.07); break;
          case 'energy': Sound._pluck(N.C5, 0.3, 0.11); Sound._pluck(N.E5, 0.36, 0.11, 0.07); Sound._pluck(N.G5, 0.46, 0.11, 0.14); break;
          case 'gate': Sound._pluck(N.G4, 0.3, 0.12); Sound._pluck(N.C5, 0.32, 0.12, 0.1); Sound._pluck(N.E5, 0.6, 0.12, 0.2); Sound._pluck(N.G5, 0.6, 0.05, 0.2); break;
          case 'hurt': Sound._thump(150, 65, 0.3, 0.26); Sound._puff(0.18, 0.14, 0, 320, 120, 0.7); break;
          case 'win': [N.C5, N.E5, N.G5, N.C6].forEach((f, i) => Sound._pluck(f, 0.5, 0.13, i * 0.12)); Sound._pluck(N.E6, 0.9, 0.1, 0.5); Sound._swell([N.C5, N.E5, N.G5], 1.5, 0.045, 0.1); break;
          case 'lose': [N.A4, N.G4, N.E4, N.C4].forEach((f, i) => Sound._pluck(f, 0.45, 0.1, i * 0.16, true)); Sound._thump(90, 55, 0.4, 0.12, 0.5); break;
          case 'tick': Sound._pluck(1400, 0.035, 0.05, 0, true); Sound._puff(0.018, 0.03, 0, 2200, 1600, 2); break;
          case 'click': Sound._pluck(620, 0.07, 0.06, 0, true); break;
          case 'levelup': [N.C5, N.D5, N.E5, N.G5, N.A5].forEach((f, i) => Sound._pluck(f, 0.4, 0.12, i * 0.08)); Sound._pluck(N.C6, 0.8, 0.1, 0.42); Sound._swell([N.C5, N.G5, N.E5], 1.3, 0.04, 0.2); break;
          case 'shoot': Sound._puff(0.09, 0.18, 0, 1600, 500, 1.1); Sound._pluck(N.C6, 0.06, 0.06, 0, true); break;
          case 'explode': Sound._thump(110, 38, 0.4, 0.26); Sound._puff(0.35, 0.18, 0, 520, 150, 0.7); break;
          default: Sound._pluck(600, 0.12, 0.07, 0, true);
        }
      } catch (e) { /* audio not available */ }
    },
  };
  PQ.Sound = Sound;

  /* ------------------------------------------------------------
     Music — generative background pieces (no audio files).
     Each game has a style (key, tempo, chord progression, drum feel,
     lead style). compose() renders a deterministic 40-bar piece:
     intro · A · B · A' · bridge · B, with kick / snare / hats, a
     filtered bass, a detuned pad and a delayed lead. Scheduled with
     lookahead; loops when it ends.
     ------------------------------------------------------------ */
  const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
  const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10] };
  const Music = {
    // Lofi / focus pieces: slow swung beats, soft rim + hats, warm seventh-chord pads, an electric-piano lead, vinyl crackle.
    STYLES: {
      // Recordings (freetouse.com, trimmed to the musical part, level-matched): the home page plays "Vibing" by Pufino,
      // every other page plays "Downtown" by Moavii. The composer parameters stay as a fallback if a recording fails to load.
      home:       { file: 'assets/music/pufino-vibing.mp3', credit: '“Vibing” by Pufino · freetouse.com', vol: 0.85,
                    bpm: 76, root: 48, mode: 'major', prog: [1, 4, 2, 5, 6, 2, 5, 1], swing: 0.2, drums: 'lofi', lead: 'melody', seed: 5 },
      site:       { file: 'assets/music/moavii-downtown.mp3', credit: '“Downtown” by Moavii · freetouse.com', vol: 0.8,
                    bpm: 72, root: 50, mode: 'major', prog: [1, 5, 6, 4, 1, 5, 2, 4], swing: 0.2,  drums: 'soft', lead: 'melody', seed: 89 },
      platformer: { file: 'assets/music/moavii-downtown.mp3', credit: '“Downtown” by Moavii · freetouse.com', vol: 0.8,
                    bpm: 88, root: 50, mode: 'major', prog: [1, 6, 4, 5, 1, 6, 2, 5], swing: 0.18, drums: 'lofi', lead: 'melody', seed: 11 },
      blaster:    { file: 'assets/music/moavii-downtown.mp3', credit: '“Downtown” by Moavii · freetouse.com', vol: 0.8,
                    bpm: 84, root: 45, mode: 'minor', prog: [1, 4, 1, 5, 6, 4, 5, 5], swing: 0.16, drums: 'lofi', lead: 'melody', seed: 23 },
      accent:     { file: 'assets/music/moavii-downtown.mp3', credit: '“Downtown” by Moavii · freetouse.com', vol: 0.8,
                    bpm: 82, root: 53, mode: 'major', prog: [1, 3, 6, 4, 2, 5, 1, 4], swing: 0.2,  drums: 'lofi', lead: 'melody', seed: 37 },
      spell:      { file: 'assets/music/moavii-downtown.mp3', credit: '“Downtown” by Moavii · freetouse.com', vol: 0.8,
                    bpm: 74, root: 55, mode: 'major', prog: [1, 4, 6, 5, 2, 5, 1, 1], swing: 0.2,  drums: 'lofi', lead: 'melody', seed: 53 },
      flash:      { file: 'assets/music/moavii-downtown.mp3', credit: '“Downtown” by Moavii · freetouse.com', vol: 0.8,
                    bpm: 70, root: 48, mode: 'major', prog: [1, 6, 2, 5, 4, 5, 3, 6], swing: 0.22, drums: 'soft', lead: 'melody', seed: 71 },
      highway:    { file: 'assets/music/moavii-downtown.mp3', credit: '“Downtown” by Moavii · freetouse.com', vol: 0.8,
                    bpm: 88, root: 50, mode: 'minor', prog: [1, 6, 4, 5, 1, 6, 7, 5], swing: 0.14, drums: 'lofi', lead: 'melody', seed: 97 },
      final:      { file: 'assets/music/moavii-downtown.mp3', credit: '“Downtown” by Moavii · freetouse.com', vol: 0.8,
                    bpm: 72, root: 50, mode: 'major', prog: [1, 4, 5, 1, 6, 4, 2, 5], swing: 0.2,  drums: 'soft', lead: 'melody', seed: 113 },
    },
    /** The style for a track id; a page or game without its own entry gets the site's. */
    style(id) { return Music.STYLES[id] || Music.STYLES.site || null; },
    _track: null, _song: null, _timer: 0, _step: 0, _next: 0, _bus: null, _noise: null, _armed: false,
    _audio: null,      // the Audio element of the recording currently wanted (one element per file, so each track resumes where it left off)
    _audios: {}, _broken: {},
    enabled() { return Settings.get('music') !== false && Sound.enabled(); },
    playing() { return !!Music._timer || !!(Music._audio && !Music._audio.paused); },
    want(id) { Music._track = id || null; if (id && Music.enabled()) Music.start(); else Music.stop(); },
    toggle() { Settings.set('music', !(Settings.get('music') !== false)); if (Music.enabled() && Music._track) Music.start(); else Music.stop(); return Music.enabled(); },
    /** Music loudness = master × music × the style's own level. */
    gain() { const st = Music.style(Music._track); return 0.11 * (st ? st.vol : 1) * Sound.level('volMaster') * Sound.level('volMusic'); },
    applyVolume() {
      if (Music._bus && Sound._ctx && Music._timer) { const t = Sound._ctx.currentTime; Music._bus.master.gain.cancelScheduledValues(t); Music._bus.master.gain.setTargetAtTime(Math.max(0.0001, Music.gain()), t, 0.08); }
      if (Music._audio) Music._audio.volume = Music.fileVolume();
    },
    /** Loudness of a recorded track = master × music × the track's own level. */
    fileVolume() { const st = Music.style(Music._track); return Math.max(0, Math.min(1, (st && st.vol || 1) * Sound.level('volMaster') * Sound.level('volMusic'))); },
    /** Play a recorded track (looping) instead of the sequencer. Returns true when handled. */
    _startFile(st) {
      let a = Music._audios[st.file];
      if (!a) {
        a = Music._audios[st.file] = new Audio(); a.loop = true; a.preload = 'auto'; a.src = st.file;
        a.addEventListener('error', () => {   // missing / undecodable file: this style falls back to its generated piece
          Music._broken[st.file] = true;
          if (Music._audio === a) { Music._audio = null; if (Music._track && Music.enabled()) Music.start(); }
        });
      }
      if (Music._audio && Music._audio !== a && !Music._audio.paused) Music._audio.pause();
      Music._audio = a;
      a.volume = Music.fileVolume();
      const p = a.play();
      if (p && p.catch) {
        p.catch(() => {   // autoplay policy: start on the first gesture
          if (Music._armed) return;
          Music._armed = true;
          const go = () => { Music._armed = false; if (Music._track && Music.enabled()) Music.start(); };
          ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => document.addEventListener(ev, go, { once: true, passive: true }));
        });
      }
      return true;
    },

    /** Build the piece for a style: an array of steps (16 per bar), each { kick, snare, hat, bass, pad, lead, leadLen }. */
    compose(id) {
      const st = Music.style(id); if (!st) return null;
      const rng = Rand.seeded(st.seed * 7919 + 1);
      const scale = SCALES[st.mode];
      const tone = (deg, oct) => st.root + 12 * (oct || 0) + scale[((deg - 1) % 7 + 7) % 7] + 12 * Math.floor((deg - 1) / 7);
      const chord = (deg) => [tone(deg, 0), tone(deg + 2, 0), tone(deg + 4, 0)];
      const seventh = (deg) => [tone(deg, -1), tone(deg + 2, 0), tone(deg + 4, 0), tone(deg + 6, 0)];   // root dropped an octave
      // song form, in bars: each section says which chords play and how the layers behave
      const form = [
        { bars: 4, lead: 'none',  drums: 'hats',  pad: true,  bass: false },
        { bars: 8, lead: 'A',     drums: st.drums, pad: true, bass: true },
        { bars: 8, lead: 'B',     drums: st.drums, pad: true, bass: true, up: 12 },
        { bars: 8, lead: 'A2',    drums: st.drums, pad: true, bass: true },
        { bars: 4, lead: 'sparse', drums: 'hats', pad: true, bass: true },
        { bars: 8, lead: 'B',     drums: st.drums, pad: true, bass: true, up: 12, fillEvery: 2 },
      ];
      const steps = [];
      let barIndex = 0;
      const leadPhrases = {};
      const makePhrase = (kind, deg, variant) => {   // 16 steps of lead notes (0 = rest), with lengths
        const key = kind + ':' + deg + ':' + variant;
        if (leadPhrases[key]) return leadPhrases[key];
        const ch = chord(deg), notes = new Array(16).fill(0), lens = new Array(16).fill(1);
        const pr = Rand.seeded(st.seed * 131 + deg * 17 + variant * 5);
        const pick = (arr) => arr[Math.floor(pr() * arr.length)];
        if (st.lead === 'arp') {
          const seq = [ch[0], ch[1], ch[2], ch[1] + 12, ch[2], ch[1], ch[0] + 12, ch[2]];
          for (let i = 0; i < 16; i += 2) { notes[i] = seq[(i / 2 + variant) % seq.length] + 12; lens[i] = 2; }
          if (pr() < 0.5) { notes[14] = 0; }
        } else if (st.lead === 'riff') {
          const pat = [0, 3, 6, 8, 10, 11, 14];
          pat.forEach((i, k) => { notes[i] = pick([ch[0], ch[0], ch[2], ch[0] + 12, tone(deg + 6, 0)]) + 12; lens[i] = k % 3 === 2 ? 2 : 1; });
          if (variant) { notes[12] = ch[1] + 12; lens[12] = 2; }
        } else if (st.lead === 'bounce') {
          [0, 4, 8, 12].forEach((i, k) => { notes[i] = (k % 2 ? ch[0] + 12 : ch[k === 0 ? 2 : 1]) + 12; lens[i] = 3; });
          notes[6] = ch[2] + 12; notes[14] = pr() < 0.5 ? ch[1] + 12 : 0; lens[6] = 2; lens[14] = 2;
        } else { // melody: slower stepwise lines aiming at chord tones
          let cur = ch[pick([0, 1, 2])] + 12;
          const rhythm = pick([[0, 4, 8, 12], [0, 6, 8, 14], [0, 8], [0, 3, 6, 8, 12]]);
          rhythm.forEach((i, k) => {
            if (k > 0) { const dir = pr() < 0.5 ? -1 : 1; cur += scale.includes(((cur + dir - st.root) % 12 + 12) % 12) ? dir : dir * 2; if (pr() < 0.35) cur = ch[pick([0, 1, 2])] + 12; }
            notes[i] = cur; lens[i] = Math.max(2, (rhythm[k + 1] || 16) - i - (pr() < 0.3 ? 1 : 0));
          });
        }
        leadPhrases[key] = { notes, lens }; return leadPhrases[key];
      };
      form.forEach((sec) => {
        for (let b = 0; b < sec.bars; b++) {
          const deg = st.prog[b % st.prog.length];
          const ch = chord(deg);
          const lastBar = b === sec.bars - 1, fill = (sec.drums !== 'none' && sec.drums !== 'hats') && (lastBar || (sec.fillEvery && (b + 1) % sec.fillEvery === 0) || (b + 1) % 4 === 0);
          const variant = sec.lead === 'A' ? 0 : sec.lead === 'B' ? 1 : sec.lead === 'A2' ? 2 : 3;
          const phrase = sec.lead === 'none' ? null : makePhrase(sec.lead, deg, variant);
          for (let i = 0; i < 16; i++) {
            const step = { kick: 0, snare: 0, hat: 0, bass: 0, pad: null, lead: 0, leadLen: 1, bar: barIndex, pos: i };
            const d = sec.drums;
            if (d === 'lofi' || d === 'soft') {
              if (i === 0 || i === 8) step.kick = d === 'soft' ? 0.55 : 0.8;
              if (d === 'lofi' && (i === 7 || i === 11) && rng() < 0.45) step.kick = 0.45;          // lazy ghost kicks
              if (i === 4 || i === 12) step.snare = d === 'soft' ? 0.3 : 0.5;                        // rim, never loud
              if (fill && i === 14 && rng() < 0.6) step.snare = 0.4;
            }
            if (d === 'lofi') step.hat = i % 2 === 0 ? 0.55 : (rng() < 0.3 ? 0.3 : 0);
            else if (d === 'soft' || d === 'hats') step.hat = i % 4 === 2 ? 0.4 : 0;
            else if (d === 'none') step.hat = i === 8 ? 0.25 : 0;
            if (sec.bass) {
              if (i === 0) step.bass = ch[0] - 12;
              else if (i === 10 && rng() < 0.7) step.bass = ch[0] - 12;                               // on the "and" of three
              else if (i === 14 && rng() < 0.35) step.bass = (rng() < 0.5 ? ch[2] : tone(deg + 6, 0)) - 12;
            }
            if (sec.pad && i === 0) step.pad = seventh(deg);
            if (phrase && !(sec.lead === 'sparse' && i % 8)) {
              const n = phrase.notes[i];
              if (n && !(sec.lead === 'sparse' && rng() < 0.4)) { step.lead = n + (sec.up || 0); step.leadLen = phrase.lens[i]; }
            }
            steps.push(step);
          }
          barIndex++;
        }
      });
      return { bpm: st.bpm, swing: st.swing || 0, steps, bars: barIndex };
    },

    _ensureNoise(ctx) {
      if (Music._noise) return Music._noise;
      const len = ctx.sampleRate * 0.6, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      Music._noise = buf; return buf;
    },
    _bus_(ctx) {
      if (Music._bus) return Music._bus;
      const master = ctx.createGain(); master.gain.value = 0.0001;
      const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 4; comp.attack.value = 0.01; comp.release.value = 0.2;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 4200;   // tape-like dullness
      master.connect(lp).connect(comp).connect(ctx.destination);
      const delay = ctx.createDelay(1.0), fb = ctx.createGain(), wet = ctx.createGain(); fb.gain.value = 0.28; wet.gain.value = 0.18;
      delay.connect(fb).connect(delay); delay.connect(wet).connect(master);
      const leadIn = ctx.createGain(); leadIn.gain.value = 1; leadIn.connect(master); leadIn.connect(delay);
      Music._bus = { master, delay, leadIn, crackle: null };
      return Music._bus;
    },
    /** Vinyl crackle: a quiet filtered noise bed plus random little clicks, started with the piece. */
    _startCrackle(ctx, bus) {
      if (bus.crackle) return;
      const src = ctx.createBufferSource(); src.buffer = Music._ensureNoise(ctx); src.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3200; bp.Q.value = 0.5;
      const g = ctx.createGain(); g.gain.value = 0.012;
      src.connect(bp).connect(g).connect(bus.master); src.start();
      bus.crackle = { src, g };
    },
    _click(ctx, out, t) { const n = ctx.createBufferSource(); n.buffer = Music._ensureNoise(ctx); const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2500; const g = ctx.createGain(); g.gain.setValueAtTime(0.05 + Math.random() * 0.05, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.012); n.connect(hp).connect(g).connect(out); n.start(t); n.stop(t + 0.015); },
    _kick(ctx, out, t, v) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(44, t + 0.14); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.7 * v, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32); o.connect(g).connect(out); o.start(t); o.stop(t + 0.36); },
    _snare(ctx, out, t, v) {
      const n = ctx.createBufferSource(); n.buffer = Music._ensureNoise(ctx); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1900; bp.Q.value = 0.8;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.32 * v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11); n.connect(bp).connect(g).connect(out); n.start(t); n.stop(t + 0.13);
      const o = ctx.createOscillator(), g2 = ctx.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(420, t); o.frequency.exponentialRampToValueAtTime(300, t + 0.03); g2.gain.setValueAtTime(0.18 * v, t); g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.05); o.connect(g2).connect(out); o.start(t); o.stop(t + 0.07);
    },
    _hat(ctx, out, t, v) { const n = ctx.createBufferSource(); n.buffer = Music._ensureNoise(ctx); const hp = ctx.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = 6500; hp.Q.value = 0.9; const g = ctx.createGain(); g.gain.setValueAtTime(0.07 * v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05); n.connect(hp).connect(g).connect(out); n.start(t); n.stop(t + 0.07); },
    _bass(ctx, out, note, t, dur) { const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(midi(note), t); f.type = 'lowpass'; f.Q.value = 1; f.frequency.setValueAtTime(520, t); f.frequency.exponentialRampToValueAtTime(220, t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.02); g.gain.setValueAtTime(0.5, t + dur * 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(f).connect(g).connect(out); o.start(t); o.stop(t + dur + 0.05); },
    _pad(ctx, out, notes, t, dur) {
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(700, t); f.frequency.linearRampToValueAtTime(1100, t + dur * 0.5); f.frequency.linearRampToValueAtTime(650, t + dur);   // slow, warm sweep
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.1, t + 0.6); g.gain.setValueAtTime(0.1, t + dur - 0.5); g.gain.linearRampToValueAtTime(0.0001, t + dur);
      f.connect(g).connect(out);
      notes.forEach((n) => { [-7, 7].forEach((cents) => { const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = midi(n + 12); o.detune.value = cents; o.connect(f); o.start(t); o.stop(t + dur + 0.05); }); });
    },
    _lead(ctx, bus, note, t, dur) {
      // electric-piano voice: a sine with a quieter octave partial, soft attack, long natural decay
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(2400, t); f.frequency.exponentialRampToValueAtTime(900, t + dur);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.17, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.25, dur));
      f.connect(g).connect(bus.leadIn);
      [['sine', 0, 1], ['triangle', 1200, 0.25]].forEach(([type, cents, lvl]) => { const o = ctx.createOscillator(), og = ctx.createGain(); o.type = type; o.frequency.value = midi(note); o.detune.value = cents; og.gain.value = lvl; o.connect(og).connect(f); o.start(t); o.stop(t + dur + 0.05); });
    },
    start() {
      if (!Music._track) return;
      const st = Music.style(Music._track);
      if (st && st.file && !Music._broken[st.file]) { if (Music._timer) Music.stop(); Music._startFile(st); return; }
      if (Music._audio && !Music._audio.paused) Music._audio.pause();
      if (Music._timer) return;
      const ctx = Sound.ctx(); if (!ctx) return;
      if (ctx.state === 'suspended') {   // autoplay policy: wait for the first gesture, then start
        if (!Music._armed) { Music._armed = true; const go = () => { Music._armed = false; if (Music._track && Music.enabled()) Music.start(); }; ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => document.addEventListener(ev, go, { once: true, passive: true })); }
        return;
      }
      const composed = Music._song && Music._song.id === Music._track ? Music._song : Music.compose(Music._track);
      if (!composed) return;
      const song = Object.assign(composed, { id: Music._track });
      Music._song = song;
      const bus = Music._bus_(ctx);
      const beat = 60 / song.bpm, stepDur = beat / 4;
      bus.delay.delayTime.value = beat * 0.75;
      bus.master.gain.cancelScheduledValues(ctx.currentTime); bus.master.gain.setValueAtTime(0.0001, ctx.currentTime); bus.master.gain.exponentialRampToValueAtTime(Math.max(0.0001, Music.gain()), ctx.currentTime + 0.8);
      Music._step = 0; Music._next = ctx.currentTime + 0.06;
      Music._startCrackle(ctx, bus);
      let nextClick = ctx.currentTime + 0.4;
      const tick = () => {
        const t0 = ctx.currentTime;
        while (nextClick < t0 + 0.25) { Music._click(ctx, bus.master, nextClick); nextClick += 0.15 + Math.random() * 1.1; }
        while (Music._next < t0 + 0.25) {
          const i = Music._step % song.steps.length, st = song.steps[i];
          const t = Music._next + (i % 2 ? song.swing * stepDur : 0);
          if (st.kick) Music._kick(ctx, bus.master, t, st.kick);
          if (st.snare) Music._snare(ctx, bus.master, t, st.snare);
          if (st.hat) Music._hat(ctx, bus.master, t, st.hat);
          if (st.bass) Music._bass(ctx, bus.master, st.bass, t, stepDur * 3.2);
          if (st.pad) Music._pad(ctx, bus.master, st.pad, t, beat * 4);
          if (st.lead) Music._lead(ctx, bus, st.lead, t, stepDur * st.leadLen * 0.95);
          Music._next += stepDur; Music._step++;
        }
      };
      tick();
      Music._timer = setInterval(tick, 50);
    },
    stop() {
      if (Music._audio && !Music._audio.paused) Music._audio.pause();
      if (Music._timer) { clearInterval(Music._timer); Music._timer = 0; }
      if (Music._bus && Music._bus.crackle) { try { Music._bus.crackle.src.stop(); } catch (e) { /* ignore */ } Music._bus.crackle = null; }
      if (Music._bus && Sound._ctx) { try { const t = Sound._ctx.currentTime; Music._bus.master.gain.cancelScheduledValues(t); Music._bus.master.gain.setValueAtTime(Math.max(0.0001, Music._bus.master.gain.value), t); Music._bus.master.gain.exponentialRampToValueAtTime(0.0001, t + 0.3); } catch (e) { /* ignore */ } }
    },
  };
  PQ.Music = Music;
  document.addEventListener('visibilitychange', () => { if (document.hidden) Music.stop(); else if (Music._track && Music.enabled()) Music.start(); });
  window.addEventListener('pq:settings', (e) => {
    const k = e.detail && e.detail.key;
    if (k === 'sound' || k === 'music') { if (Music.enabled() && Music._track) Music.start(); else Music.stop(); }
    if (k === 'volMaster' || k === 'volMusic') Music.applyVolume();
  });

  // Unlock audio on first user gesture (browser autoplay policy)
  ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => document.addEventListener(ev, function unlock() { Sound._unlocked = true; if (Sound.enabled()) Sound.ctx(); }, { once: true, passive: true }));

  /* ------------------------------------------------------------
     Speech — pronounce Spanish with the Web Speech API
     ------------------------------------------------------------ */
  const Speech = {
    _voice: undefined,
    available() { return 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined'; },
    enabled() { return Speech.available() && Settings.get('speech') !== false; },
    /**
     * Voice quality depends entirely on the device: the browser only exposes the voices the OS
     * installed. Score them so the most natural one wins (neural / "Natural" / "Premium" /
     * Google cloud voices first, robotic eSpeak last) unless the learner picked one in Settings.
     */
    score(v) {
      let s = 0;
      const name = (v.name || '') + ' ' + (v.voiceURI || '');
      if (/natural|neural|premium|enhanced|online|wavenet|journey|studio/i.test(name)) s += 10;
      if (/google/i.test(name)) s += 6;
      if (/siri|m[oó]nica|paulina|jorge|juan|lucia|elvira|alvaro|dalia|sabina|helena|laura|pablo|esperanza/i.test(name)) s += 3;
      if (/es[-_]ES/i.test(v.lang)) s += 4; else if (/es[-_](MX|US|419)/i.test(v.lang)) s += 3;
      if (v.localService === false) s += 2;
      if (/espeak|compact|novelty|whisper|bad news|bells|cellos|zarvox|trinoids/i.test(name)) s -= 20;
      return s;
    },
    /** Spanish voices on this device, best first. */
    voices() {
      if (!Speech.available()) return [];
      const all = window.speechSynthesis.getVoices() || [];
      return all.filter((v) => /^es([-_]|$)/i.test(v.lang)).sort((a, b) => Speech.score(b) - Speech.score(a));
    },
    voice() {
      const list = Speech.voices();
      if (!list.length) return null;
      const wanted = Settings.get('voiceURI');
      return (wanted && list.find((v) => v.voiceURI === wanted)) || list[0];
    },
    rate() { const r = Number(Settings.get('speechRate')); return r > 0 ? r : 0.8; },
    say(text, opts) {
      if (!Speech.enabled()) return false;
      opts = opts || {};
      try {
        const u = new SpeechSynthesisUtterance(String(text).replace(/…/g, '').replace(/[¿¡]/g, ''));
        const v = Speech.voice();
        u.lang = v ? v.lang : 'es-ES';
        if (v) u.voice = v;
        u.rate = opts.rate || Speech.rate();   // slower than normal speech: every syllable and accent should be audible
        u.pitch = 1;
        u.volume = 1;
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(u);
        return true;
      } catch (e) { return false; }
    },
  };
  PQ.Speech = Speech;
  if (Speech.available() && window.speechSynthesis.addEventListener) {
    try { window.speechSynthesis.addEventListener('voiceschanged', () => { Speech._voice = undefined; }); } catch (e) { /* ignore */ }
  }

  /* ------------------------------------------------------------
     QuizUI — the shared question widget
     QuizUI.ask(question, { mount, onResult, autoContinue, showContinue, allowHint, focus })
       → controller { el, destroy, submit }
     onResult(result) fires AFTER feedback is shown and the learner continues
       result = { status, xp, box, question, elapsed, usedHint }
     ------------------------------------------------------------ */
  const QuizUI = {
    ask(q, opts) {
      opts = opts || {};
      const root = UI.h('div.quiz', { 'data-kind': q.kind });
      let answered = false, usedHint = false, destroyed = false;
      const t0 = performance.now();
      const createdAt = t0;                 // keystrokes older than this (e.g. the Enter that started a round) are ignored
      let hiddenSince = 0, hiddenTotal = 0; // time spent in a background tab does not count as thinking time
      const kindLabel = { typed: 'Spell it in Spanish', choice: 'Pick the correct spelling', meaning: 'What does it mean?', accent: 'Place the accents' }[q.kind] || 'Question';
      root.appendChild(UI.h('div.quiz-kind', null, kindLabel));
      const promptEl = UI.h('div.quiz-prompt', null,
        q.kind === 'accent' ? UI.h('span', { html: Text.esc(q.shown) }) : q.prompt,
        q.sub ? UI.h('span.sub', null, q.sub) : null);
      root.appendChild(promptEl);
      const body = UI.h('div.quiz-body');
      root.appendChild(body);
      const feedbackSlot = UI.h('div.quiz-feedback-slot');
      root.appendChild(feedbackSlot);           // feedback reads first, the Continue button sits below it
      const actions = UI.h('div.quiz-actions');
      root.appendChild(actions);

      let selected = []; // accent kind
      let input = null;
      root._cleanup = [];
      const onVis = () => { if (document.hidden) { if (!hiddenSince) hiddenSince = performance.now(); } else if (hiddenSince) { hiddenTotal += performance.now() - hiddenSince; hiddenSince = 0; } };
      document.addEventListener('visibilitychange', onVis);
      root._cleanup.push(() => document.removeEventListener('visibilitychange', onVis));
      /** True for a keystroke this widget should not act on: auto-repeat, or older than the widget itself. */
      const staleKey = (e) => !!(e.repeat || e.timeStamp <= createdAt);
      /** True when a modal that does NOT contain this widget is on top (e.g. a game's quit dialog). */
      const blockedByModal = () => {
        const backs = document.querySelectorAll('.modal-backdrop');
        if (!backs.length) return false;
        return !backs[backs.length - 1].contains(root);
      };

      const finish = (status, extra) => {
        if (answered || destroyed) return;
        answered = true;
        const rec = Progress.record(q.entry.id, status, { bonus: opts.bonus });
        if (hiddenSince) { hiddenTotal += performance.now() - hiddenSince; hiddenSince = 0; }
        const elapsed = Math.max(0, (performance.now() - t0 - hiddenTotal) / 1000);
        const result = Object.assign({ status, xp: rec.xp, box: rec.box, levelUp: rec.levelUp, question: q, elapsed, usedHint }, extra || {});
        Sound.play(status === 'correct' ? 'correct' : status === 'accent' ? 'accent' : 'wrong');
        if (rec.levelUp) setTimeout(() => { Sound.play('levelup'); UI.toast('Level ' + rec.level + ' reached', 'ok'); }, 350);
        UI.clear(actions); // Check / Hint / Confirm are no longer meaningful once graded
        showFeedback(result);
        if (opts.onAnswer) opts.onAnswer(result);
        let continued = false;
        const cont = () => { if (continued || destroyed) return; continued = true; if (opts.onResult) opts.onResult(result); };
        if (opts.autoContinue) {
          const tm = setTimeout(cont, typeof opts.autoContinue === 'number' ? opts.autoContinue : (status === 'correct' ? 900 : 2200));
          root._cleanup.push(() => clearTimeout(tm));
        } else {
          const btn = UI.h('button.btn.btn-primary', { type: 'button', onclick: cont }, status === 'correct' ? 'Continue →' : 'Got it →');
          actions.appendChild(btn);
          // Focus Continue right away: while the disabled input or the pressed option still holds focus, an Enter
          // would be swallowed by it instead of continuing.
          try { btn.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
          // The keystroke that submitted the answer is still bubbling: ignore events older than now.
          const armedAt = performance.now();
          const onKey = (e) => {
            if (e.key !== 'Enter' || e.repeat || e.timeStamp <= armedAt || blockedByModal()) return;
            const ae = document.activeElement;
            if (ae && ae !== btn && ae.tagName === 'BUTTON' && root.contains(ae)) return; // let a focused button (e.g. Hear it) handle Enter itself
            e.preventDefault(); e.stopPropagation(); document.removeEventListener('keydown', onKey); cont();
          };
          document.addEventListener('keydown', onKey);
          root._cleanup.push(() => document.removeEventListener('keydown', onKey));
        }
      };
      const showFeedback = (r) => {
        UI.clear(feedbackSlot);
        const canon = q.kind === 'meaning' ? q.canonical : q.canonical;
        let fb;
        if (r.status === 'correct') {
          fb = UI.h('div.quiz-feedback.ok', null,
            UI.h('div.fb-title', null, 'Correct · +' + r.xp + ' XP'),
            UI.h('div.fb-answer', { html: Text.highlightAccents(q.kind === 'meaning' ? q.entry.es : canon) }),
            q.kind !== 'meaning' ? UI.h('div.fb-note', null, q.entry.en + (q.entry.note ? ' · ' + q.entry.note : '')) : UI.h('div.fb-note', null, q.entry.en));
        } else if (r.status === 'accent') {
          const typed = q.kind === 'accent' ? null : (r.input || '');
          fb = UI.h('div.quiz-feedback.accent', null,
            UI.h('div.fb-title', null, 'Right letters, wrong accents'),
            typed != null ? UI.h('div', { html: Text.diffHtml(typed, r.expected || canon) }) : UI.h('div.fb-answer', { html: Text.highlightAccents(canon) }),
            UI.h('div.fb-note', { html: 'Correct spelling: <b>' + Text.highlightAccents(r.expected || canon) + '</b>' + (q.entry.note ? ' · ' + Text.esc(q.entry.note) : '') }));
        } else {
          const typed = (q.kind === 'typed') ? (r.input || '') : null;
          fb = UI.h('div.quiz-feedback.bad', null,
            UI.h('div.fb-title', null, 'Not quite'),
            typed ? UI.h('div', { html: Text.diffHtml(typed, r.expected || canon) }) : null,
            UI.h('div.fb-answer', { html: Text.highlightAccents(q.kind === 'meaning' ? q.entry.es + '  =  ' + q.entry.en : canon) }),
            UI.h('div.fb-note', null, (q.kind === 'meaning' ? '' : q.entry.en) + (q.entry.note ? ' · ' + q.entry.note : '')));
        }
        if (Speech.enabled() && q.kind !== 'meaning') {
          const sp = UI.h('button.btn.btn-ghost.btn-sm', { type: 'button', title: 'Hear it', onclick: () => Speech.say(q.entry.base) }, '🔊 Hear it');
          fb.appendChild(UI.h('div', { style: { marginTop: '8px' } }, sp));
        }
        feedbackSlot.appendChild(fb);
      };

      // ---- Build body by kind ----
      if (q.kind === 'typed') {
        input = UI.h('input.input.input-lg', { type: 'text', placeholder: 'Type in Spanish…', 'aria-label': 'Your answer', enterkeyhint: 'done' });
        const wrap = UI.h('div');
        wrap.appendChild(input);
        body.appendChild(wrap);
        UI.accentBar(input, { mount: wrap });
        const submit = () => {
          if (answered || blockedByModal()) return;
          const r = Text.check(input.value, q.accepted, q.canonical);
          if (r.status === 'empty') { input.classList.add('is-wrong'); setTimeout(() => input.classList.remove('is-wrong'), 500); try { input.focus({ preventScroll: true }); } catch (e) { /* ignore */ } return; }
          input.classList.add(r.status === 'correct' ? 'is-correct' : r.status === 'accent' ? 'is-accent' : 'is-wrong');
          input.disabled = true;
          finish(r.status, { input: r.input, expected: r.expected });
        };
        input.addEventListener('keydown', (e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          if (answered) return; // graded: let the Enter reach the document-level Continue handler
          e.stopPropagation();
          if (!staleKey(e)) submit();
        });
        const submitBtn = UI.h('button.btn.btn-primary', { type: 'button', onclick: submit }, 'Check');
        actions.appendChild(submitBtn);
        if (opts.allowHint !== false) {
          const hintBtn = UI.h('button.btn.btn-ghost', { type: 'button', onclick: () => {
            if (answered) return; usedHint = true; hintBtn.disabled = true;
            body.appendChild(UI.h('div.small.muted.anim-pop', { style: { marginTop: '8px', textAlign: 'center' } }, '💡 ' + q.hint));
            try { input.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
          } }, 'Hint');
          actions.appendChild(hintBtn);
        }
        if (opts.allowSkip) actions.appendChild(UI.h('button.btn.btn-ghost', { type: 'button', onclick: () => { if (!answered) { input.disabled = true; finish('wrong', { input: '', expected: q.canonical, skipped: true }); } } }, "Don't know"));
        root._submit = submit;
        if (opts.focus !== false) {
          // Deferred focus for widgets not mounted through `mount` — but never steal focus from a dialog
          // that opened meanwhile, or from something the caller focused on purpose.
          const tm = setTimeout(() => {
            if (destroyed || answered || blockedByModal() || !input.isConnected) return;
            const ae = document.activeElement;
            if (ae && ae !== document.body && ae !== input && !root.contains(ae) && !(ae.classList && ae.classList.contains('modal') && ae.contains(root))) return;
            try { input.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
          }, 30);
          root._cleanup.push(() => clearTimeout(tm));
        }
      } else if (q.kind === 'choice' || q.kind === 'meaning') {
        const grid = UI.h('div.quiz-options', { role: 'group' });
        const btns = q.options.map((opt, i) => {
          const b = UI.h('button.quiz-option', { type: 'button', dataset: { idx: String(i) } }, UI.h('span.key', null, String(i + 1)), UI.h('span', { html: q.kind === 'choice' ? Text.esc(opt.text) : Text.esc(opt.text) }));
          b.addEventListener('click', () => choose(i));
          grid.appendChild(b);
          return b;
        });
        const choose = (i) => {
          if (answered || blockedByModal()) return;
          const opt = q.options[i];
          const r = Quiz.grade(q, opt);
          btns.forEach((b, k) => { b.disabled = true; if (q.options[k].correct) b.classList.add('is-correct'); });
          if (!opt.correct) btns[i].classList.add('is-wrong');
          finish(r.status, { input: opt.text, expected: q.canonical });
        };
        body.appendChild(grid);
        const onKey = (e) => {
          if (answered || blockedByModal() || staleKey(e)) return;
          const n = parseInt(e.key, 10);
          if (n >= 1 && n <= q.options.length && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); choose(n - 1); }
        };
        document.addEventListener('keydown', onKey);
        root._cleanup.push(() => document.removeEventListener('keydown', onKey));
        if (opts.allowSkip) actions.appendChild(UI.h('button.btn.btn-ghost', { type: 'button', onclick: () => { if (!answered) { btns.forEach((b, k) => { b.disabled = true; if (q.options[k].correct) b.classList.add('is-correct'); }); finish('wrong', { input: '', expected: q.canonical, skipped: true }); } } }, "Don't know"));
      } else if (q.kind === 'accent') {
        body.appendChild(UI.h('div.small.text-2.center', null, 'Tap every letter that needs an accent or tilde (ñ). Then confirm.'));
        const row = UI.h('div.quiz-letters', { role: 'group', 'aria-label': 'letters' });
        const tiles = q.letters.map((ch, i) => {
          if (ch === ' ') { const sp = UI.h('span.quiz-letter.is-space'); row.appendChild(sp); return sp; }
          const canAccent = 'aeioun'.indexOf(ch.toLowerCase()) >= 0;
          const t = UI.h('button.quiz-letter', { type: 'button', dataset: { idx: String(i) }, 'aria-pressed': 'false', title: canAccent ? 'Toggle accent' : 'This letter cannot take an accent' }, ch);
          t.addEventListener('click', () => {
            if (answered) return;
            if (!canAccent) { t.classList.add('anim-shake'); setTimeout(() => t.classList.remove('anim-shake'), 500); Sound.play('tick'); return; }
            const k = selected.indexOf(i);
            if (k >= 0) { selected.splice(k, 1); t.textContent = ch; t.setAttribute('aria-pressed', 'false'); t.classList.remove('is-on'); }
            else { selected.push(i); t.textContent = Text.toggleAccent(ch); t.setAttribute('aria-pressed', 'true'); t.classList.add('is-on'); }
            Sound.play('click');
          });
          row.appendChild(t);
          return t;
        });
        body.appendChild(row);
        const confirm = () => {
          if (answered || blockedByModal()) return;
          const r = Quiz.grade(q, selected);
          tiles.forEach((t, i) => {
            if (!(t instanceof HTMLButtonElement)) return;
            t.disabled = true;
            const need = q.needs.includes(i), sel = selected.includes(i);
            if (need && sel) t.classList.add('is-correct');
            else if (need && !sel) { t.classList.add('is-missed'); t.textContent = q.canonical[i]; }
            else if (!need && sel) t.classList.add('is-wrong');
          });
          finish(r.status, { input: selected.slice(), expected: q.canonical });
        };
        actions.appendChild(UI.h('button.btn.btn-primary', { type: 'button', onclick: confirm }, 'Confirm'));
        actions.appendChild(UI.h('button.btn.btn-outline', { type: 'button', onclick: () => { if (answered) return; selected = []; tiles.forEach((t, i) => { if (t instanceof HTMLButtonElement) { t.textContent = q.letters[i]; t.setAttribute('aria-pressed', 'false'); t.classList.remove('is-on'); } }); confirm(); } }, 'No accents needed'));
        const onKey = (e) => { if (!answered && e.key === 'Enter' && !blockedByModal() && !staleKey(e)) { e.preventDefault(); confirm(); } };
        document.addEventListener('keydown', onKey);
        root._cleanup.push(() => document.removeEventListener('keydown', onKey));
        root._submit = confirm;
      }

      const controller = {
        el: root,
        question: q,
        get answered() { return answered; },
        get destroyed() { return destroyed; },
        submit() { if (root._submit) root._submit(); },
        destroy() {
          if (destroyed) return; destroyed = true;
          root._cleanup.forEach((f) => { try { f(); } catch (e) { /* ignore */ } }); root._cleanup = [];
          if (opts.mount && opts.mount._pqQuiz === controller) opts.mount._pqQuiz = null;
          root.remove();
        },
      };

      if (opts.mount) {
        // A new question in the same container replaces (and cleans up) the previous widget.
        if (opts.mount._pqQuiz && opts.mount._pqQuiz !== controller) { try { opts.mount._pqQuiz.destroy(); } catch (e) { /* ignore */ } }
        UI.clear(opts.mount).appendChild(root);
        opts.mount._pqQuiz = controller;
        if (input && opts.focus !== false) { try { input.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
      }

      return controller;
    },
  };
  PQ.QuizUI = QuizUI;

  /* ------------------------------------------------------------
     Games registry + Router
     ------------------------------------------------------------ */
  const Games = {
    _list: [],
    register(def) {
      if (!def || !def.id || typeof def.mount !== 'function') throw new Error('Games.register: id and mount() are required');
      const i = Games._list.findIndex((g) => g.id === def.id);
      if (i >= 0) Games._list[i] = def; else Games._list.push(def);
      Games._list.sort((a, b) => (a.order || 99) - (b.order || 99));
      return def;
    },
    all() { return Games._list.slice(); },
    get(id) { return Games._list.find((g) => g.id === id) || null; },
  };
  PQ.Games = Games;

  /** Pages.register(id, fn) or Pages.register(id, { mount(root, ctx, route), unmount() }) */
  const Pages = {
    _list: {},
    register(id, def) { Pages._list[id] = typeof def === 'function' ? { mount: def } : def; },
    get(id) { return Pages._list[id]; },
  };
  PQ.Pages = Pages;

  const Router = {
    _current: null, // { game, root }
    _root: null,
    parse() {
      const h = (location.hash || '#/').replace(/^#/, '');
      const parts = h.split('/').filter(Boolean);
      return { path: '/' + parts.join('/'), parts, page: parts[0] || 'home', param: parts[1] || '' };
    },
    go(path) { location.hash = '#' + (path.charAt(0) === '/' ? path : '/' + path); },
    ctx() { return { Vocab, Text, Progress, Settings, Quiz, QuizUI, UI, Sound, Music, Speech, Rand, navigate: Router.go, vocab: Vocab, quiz: Quiz, progress: Progress, ui: UI, sound: Sound }; },
    _unmountCurrent() {
      const cur = Router._current;
      Router._current = null;
      if (cur && cur.game && typeof cur.game.unmount === 'function') { try { cur.game.unmount(); } catch (e) { console.error('unmount failed', e); } }
      if (cur && cur.page && typeof cur.page.unmount === 'function') { try { cur.page.unmount(); } catch (e) { console.error('page unmount failed', e); } }
      window.dispatchEvent(new CustomEvent('pq:unmount', { detail: cur ? { game: cur.game ? cur.game.id : null, page: cur.pageId || null } : null }));
      document.querySelectorAll('.modal-backdrop').forEach((m) => m.remove());
      Music.want(null);
      if (document.fullscreenElement && document.exitFullscreen) { try { document.exitFullscreen().catch(() => {}); } catch (e) { /* ignore */ } }
      document.body.classList.remove('in-game');
    },
    render() {
      const r = Router.parse();
      Router._unmountCurrent();
      const root = Router._root;
      UI.clear(root);
      window.scrollTo(0, 0);
      document.querySelectorAll('.nav a').forEach((a) => a.classList.toggle('active', a.getAttribute('href') === '#/' + (r.page === 'home' ? '' : r.page)));
      if (r.page === 'play' && r.param) {
        const game = Games.get(r.param);
        if (!game) { root.appendChild(UI.h('div.page.container', null, UI.h('h2', null, 'Game not found'), UI.h('a.btn', { href: '#/' }, '← Back home'))); return; }
        document.body.classList.add('in-game');
        document.title = game.name + ' · Spanish Vocab';
        const page = UI.h('div.page.container.game-page');
        const mountEl = UI.h('div.game-mount');
        page.appendChild(mountEl);
        page.appendChild(UI.gameDock(page));
        root.appendChild(page);
        Router._current = { game, root: mountEl };
        try { Music.want(game.id); } catch (e) { console.error('Music failed to start', e); }
        try { game.mount(mountEl, Router.ctx()); }
        catch (e) { console.error('Game mount failed', e); mountEl.appendChild(UI.h('div.card', null, UI.h('h3', null, 'This game hit an error'), UI.h('p.muted', null, String(e && e.message || e)), UI.h('a.btn', { href: '#/' }, '← Back home'))); }
        return;
      }
      const pageDef = Pages.get(r.page) || Pages.get('home');
      document.title = (r.page === 'home' ? 'Spanish Vocab' : Text.cap(r.page) + ' · Spanish Vocab');
      Router._current = { page: pageDef, pageId: Pages.get(r.page) ? r.page : 'home' };
      try { Music.want(Router._current.pageId === 'home' ? 'home' : 'site'); } catch (e) { console.error('Music failed to start', e); }
      try { pageDef.mount(root, Router.ctx(), r); }
      catch (e) { console.error('Page render failed', e); root.appendChild(UI.h('div.page.container', null, UI.h('h2', null, 'Something went wrong'), UI.h('p.muted', null, String(e && e.message || e)))); }
    },
    start(rootEl) {
      Router._root = rootEl;
      window.addEventListener('hashchange', Router.render);
      Router.render();
    },
  };
  PQ.Router = Router;

  /* ------------------------------------------------------------
     Home page (built-in)
     ------------------------------------------------------------ */
  Pages.register('home', function (root) {
    const page = UI.h('div.page.container');
    const summary = Progress.summary();
    const lp = Progress.levelProgress();
    const weakest = Progress.weakest(5);

    // Unit tabs: one per vocab sheet, the active one highlighted
    if (Units.all().length > 1) {
      const tabs = UI.h('div.unit-tabs', { role: 'tablist', 'aria-label': 'Vocabulary unit' });
      Units.all().forEach((u) => {
        const on = Units.isActive(u.id);
        const st = Units.summaryOf(u);
        tabs.appendChild(UI.h('button.unit-tab' + (on ? '.is-active' : ''), { type: 'button', role: 'tab', 'aria-selected': on ? 'true' : 'false', dataset: { unit: u.id }, title: Units.label(u),
          onclick: () => { if (!on) { Sound.play('click'); Units.select(u.id); } } },
          UI.h('span.unit-tab-name', null, u.es),
          UI.h('span.unit-tab-desc', null, u.meta.unit),
          UI.h('span.unit-tab-meta', null, st.seen ? st.seen + ' of ' + st.total + ' practiced' : st.total + ' words')));
      });
      page.appendChild(tabs);
    }

    // Hero
    const hero = UI.h('section.hero', null,
      UI.h('div.hero-text', null,
        UI.h('div.eyebrow', null, Vocab.meta().list),
        UI.h('h1', null, 'Practice your ', UI.h('em.accent-word', null, 'Spanish'), ' vocab'),
        UI.h('p.text-2', null, 'Spelling and accents, in short games. The words you miss come back more often.'),
        UI.h('div.row', { style: { marginTop: '18px' } },
          UI.h('a.btn.btn-primary.btn-lg', { href: '#/play/' + (Games.all()[0] ? Games.all()[0].id : 'spell') }, '▶ Start playing'),
          UI.h('a.btn.btn-outline.btn-lg', { href: '#/words' }, 'Browse the ' + Vocab.all().length + ' words'))),
      UI.h('div.hero-stats.card.card-glass', null,
        UI.h('div.row-between', null,
          UI.ring(summary.avg, Math.round(summary.avg * 100) + '%', 110),
          UI.h('div.stack', { style: { gap: '6px', flex: '1', minWidth: '140px' } },
            UI.h('div.small.muted', null, 'Overall progress'),
            UI.h('div', null, UI.h('b', null, summary.seen), ' of ' + summary.total + ' words practiced'),
            UI.h('div.small.text-2', null, UI.h('b', null, summary.solid), ' solid · ', UI.h('b', null, summary.mastered), ' mastered'),
            UI.h('div.small.muted', null, 'Solid after 3 correct in a row, mastered after 5'))),
        UI.h('div', { style: { marginTop: '14px' } },
          UI.h('div.row-between.small', null, UI.h('span', null, 'Level ' + lp.level), UI.h('span.muted', null, (lp.xp - lp.cur) + ' / ' + (lp.next - lp.cur) + ' XP')),
          UI.h('div.bar', { style: { marginTop: '6px' } }, UI.h('div.bar-fill', { style: { width: Math.round(lp.frac * 100) + '%' } }))),
        UI.h('div.row-between', { style: { marginTop: '12px' } },
          UI.h('a.small.muted', { href: '#/stats' }, 'Full progress →'),
          UI.h('button.btn.btn-ghost.btn-sm.home-reset', { type: 'button', onclick: confirmReset }, 'Reset progress'))));
    page.appendChild(hero);

    /** Wipe everything on this device, after a confirmation. */
    function confirmReset() {
      let modal = null;
      const cancel = UI.h('button.btn.btn-outline', { type: 'button', onclick: () => modal.close() }, 'Keep my progress');
      const ok = UI.h('button.btn.btn-danger', { type: 'button', onclick: () => {
        Progress.reset();
        Settings.set('cats', null);
        modal.close();
        UI.toast('Progress reset', 'warn');
        Router.render();
      } }, 'Yes, reset everything');
      modal = UI.modal({
        title: 'Reset all progress?',
        content: UI.h('div.stack', null,
          UI.h('p.text-2', { style: { margin: 0 } }, 'This clears every word’s mastery, your XP and level, streaks and all game high scores for ' + (Vocab.unit() ? Vocab.unit().es : 'this unit') + ' on this device' + (Units.all().length > 1 ? ' (the other units keep theirs)' : '') + '. It cannot be undone.'),
          UI.h('div.row', null, cancel, ok)),
      });
      setTimeout(() => { try { cancel.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }, 30);
    }

    // Games grid
    page.appendChild(UI.h('div.page-head', { style: { marginTop: '40px' } }, UI.h('div', null, UI.h('div.eyebrow', null, 'Play'), UI.h('h2', null, 'Games'))));
    const grid = UI.h('div.grid.grid-3');
    const games = Games.all().filter((g) => !g.exam);
    if (!games.length) grid.appendChild(UI.h('div.card', null, 'No games loaded yet.'));
    games.forEach((g) => {
      const best = Progress.best(g.id);
      const card = UI.h('a.card.card-hover.game-card', { href: '#/play/' + g.id, style: { '--accent': g.accent || 'var(--c-amber)', '--accent-2': g.accent2 || g.accent || 'var(--c-mint)' } },
        UI.glyph(g.id) ? UI.h('div.icon', { html: UI.glyph(g.id) }) : UI.h('div.icon', null, g.icon || '🎮'),
        UI.h('div', null, UI.h('div.game-name', null, g.name), UI.h('div.game-tag', null, g.tagline || '')),
        UI.h('div.game-cta', null, UI.h('span', null, best ? 'Best: ' + best : 'Play now'), UI.h('span.arrow', null, '→')));
      grid.appendChild(card);
    });
    page.appendChild(grid);

    // The test: every word once, typed (shown apart from the games)
    Games.all().filter((g) => g.exam).forEach((g) => {
      const st = Progress.gameStats(g.id);
      const outOf = st.outOf || Vocab.all().length;
      const bestText = st.plays ? 'Best ' + st.best + ' / ' + outOf + ' · ' + st.plays + (st.plays === 1 ? ' attempt' : ' attempts') : 'Not taken yet';
      page.appendChild(UI.h('a.card.card-hover.exam-card', { href: '#/play/' + g.id, style: { '--accent': g.accent || 'var(--c-lav)' }, 'aria-label': g.name + ': ' + (g.tagline || '') },
        UI.glyph(g.id) ? UI.h('div.icon', { html: UI.glyph(g.id) }) : UI.h('div.icon', null, g.icon || '🎓'),
        UI.h('div.exam-text', null,
          UI.h('div.eyebrow', null, 'Test yourself'),
          UI.h('div.exam-name', null, g.name),
          UI.h('div.exam-tag.text-2', null, g.tagline || '')),
        UI.h('div.exam-side', null,
          UI.h('div.exam-best.small' + (st.plays ? '' : '.muted'), null, bestText),
          UI.h('span.btn.btn-primary', null, st.plays ? 'Take it again →' : 'Take the quiz →'))));
    });

    // Weak words + category filter
    const lower = UI.h('div.grid.grid-2', { style: { marginTop: '32px' } });
    const weakCard = UI.h('div.card', null, UI.h('div.eyebrow', null, 'Review'), UI.h('h3', null, 'Words you keep missing'));
    if (!weakest.length) weakCard.appendChild(UI.h('p.muted', null, 'After a round or two, the words you miss most will show up here.'));
    else weakest.forEach((e) => weakCard.appendChild(UI.h('div.word-row', { style: { marginBottom: '8px' } }, UI.h('span.es', { html: Text.highlightAccents(e.es) }), UI.h('span.en', null, e.en), UI.masteryDots(e.id))));
    lower.appendChild(weakCard);

    const catCard = UI.h('div.card', null, UI.h('div.eyebrow', null, 'Focus'), UI.h('h3', null, 'Which word groups to practice'), UI.h('p.small.muted', null, 'Applies to every game. Deselect all to practice everything.'));
    const chips = UI.h('div.chip-group');
    const cur = Settings.get('cats') || [];
    Vocab.categories().forEach((c) => {
      const on = cur.includes(c.id);
      const chip = UI.h('button.chip', { type: 'button', 'aria-pressed': on ? 'true' : 'false', title: c.sub || c.en }, c.icon + ' ' + c.en + (c.sub ? ' · ' + c.sub : '') + ' (' + Vocab.byCategory(c.id).length + ')');
      chip.addEventListener('click', () => {
        const list = (Settings.get('cats') || []).slice();
        const i = list.indexOf(c.id);
        if (i >= 0) list.splice(i, 1); else list.push(c.id);
        Settings.set('cats', list.length ? list : null);
        chip.setAttribute('aria-pressed', i >= 0 ? 'false' : 'true');
        Sound.play('click');
      });
      chips.appendChild(chip);
    });
    catCard.appendChild(chips);
    lower.appendChild(catCard);
    page.appendChild(lower);
    root.appendChild(page);
  });

  /* ------------------------------------------------------------
     Garage — a hidden extra: triple-click the logo on the home page and a Playgama car game
     opens in a fresh blank tab. The game is served from Playgama's partner embed endpoint
     (playgama.com/export/game/<slug>), which is built to be framed; the tab itself stays about:blank
     and only holds a full-screen iframe.
     ------------------------------------------------------------ */
  const Garage = {
    GAME: { slug: 'extreme-car-driving-simulator', name: 'Extreme Car Driving Simulator' },
    CLID: '',   // a Playgama partner id, if you register one: it is appended to the embed URL
    TAPS: 3, WINDOW_MS: 700,
    url() { return 'https://playgama.com/export/game/' + Garage.GAME.slug + (Garage.CLID ? '?clid=' + encodeURIComponent(Garage.CLID) : ''); },
    /** The whole document written into the blank tab: a dark page with the game filling it. */
    html() {
      const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
      return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'
        + '<title>' + esc(Garage.GAME.name) + '</title>'
        + '<style>html,body{margin:0;height:100%;background:#0b0e14;overflow:hidden}iframe{position:fixed;inset:0;width:100%;height:100%;border:0;display:block}</style></head>'
        + '<body><iframe src="' + esc(Garage.url()) + '" title="' + esc(Garage.GAME.name) + '" allow="autoplay; fullscreen; gamepad; accelerometer; gyroscope; clipboard-write" allowfullscreen></iframe></body></html>';
    },
    /** Open the blank tab and write the game page into it. Returns the window, or null if pop-ups are blocked. */
    open() {
      let w = null;
      try { w = window.open('about:blank', '_blank'); } catch (e) { w = null; }
      if (!w) { UI.toast('Pop-ups are blocked for this site'); return null; }
      try { w.document.open(); w.document.write(Garage.html()); w.document.close(); }
      catch (e) { console.error('garage failed', e); }
      return w;
    },
    /** Count quick clicks on the logo; the third one on the home page opens the garage. */
    attach(el) {
      let taps = 0, last = 0;
      el.addEventListener('click', (e) => {
        if (Router.parse().page !== 'home') { taps = 0; return; }
        const now = Date.now();
        taps = now - last < Garage.WINDOW_MS ? taps + 1 : 1; last = now;
        if (taps < Garage.TAPS) return;
        taps = 0; e.preventDefault();
        Garage.open();
      });
    },
  };
  PQ.Garage = Garage;

  /* ------------------------------------------------------------
     App boot
     ------------------------------------------------------------ */
  const App = {
    start() {
      const root = document.getElementById('app');
      const brand = document.querySelector('.brand');
      if (brand) Garage.attach(brand);
      // The footer line follows the active unit
      const unit = Vocab.unit();
      const foot = document.getElementById('footUnit');
      if (foot && unit) foot.textContent = unit.meta.footer || unit.meta.unit;
      // Header unit pill: opens the unit picker
      const ub = document.getElementById('unitBtn');
      if (ub && unit && Units.all().length > 1) {
        UI.clear(ub);
        ub.appendChild(UI.h('span.unit-pill-long', null, unit.es));          // "Unidad 2"
        ub.appendChild(UI.h('span.unit-pill-short', null, 'U' + unit.n));    // "U2" on phones
        ub.title = Units.label(unit) + ' · change unit';
        ub.setAttribute('aria-label', Units.label(unit) + '. Change unit');
        ub.hidden = false;
        ub.addEventListener('click', () => { Sound.play('click'); UI.unitPicker(); });
      }
      // Header XP pill + sound toggle
      const refreshXp = () => {
        const pill = document.getElementById('xpPill'); if (!pill) return;
        const lp = Progress.levelProgress();
        pill.innerHTML = '<span class="lvl">' + lp.level + '</span><span class="xp-text">' + lp.xp + ' XP</span>';
        pill.title = 'Level ' + lp.level + ' · ' + Math.round(lp.frac * 100) + '% to next level';
      };
      window.addEventListener('pq:progress', refreshXp);
      refreshXp();
      const sb = document.getElementById('soundBtn');
      if (sb) {
        const paint = () => {
          const on = Sound.enabled() && Sound.level('volMaster') > 0;
          sb.textContent = !on ? '🔇' : Sound.level('volMaster') < 0.5 ? '🔉' : '🔊';
          sb.setAttribute('aria-pressed', on ? 'true' : 'false'); sb.title = 'Volume';
        };
        sb.addEventListener('click', () => UI.volumePanel(sb));
        window.addEventListener('pq:settings', (e) => { if (!e.detail || /^(sound|volMaster)$/.test(e.detail.key)) paint(); });
        paint();
      }
      Router.start(root);
    },
  };
  PQ.App = App;
})();
