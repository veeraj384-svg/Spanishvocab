/* ============================================================
   VOCABULARY DATA — the active unit
   Each sheet lives in its own file under js/units/ and registers itself in
   window.VOCAB_UNITS. This file picks the unit to show (the one saved in
   localStorage, else the newest) and exposes it through the globals the rest
   of the site reads:
     window.VOCAB             the words (frozen entries)
     window.VOCAB_CATEGORIES  the groups of seven
     window.VOCAB_TOPICS      the sections of the sheet
     window.VOCAB_META        { unit, list, footnote, footer }
     window.VOCAB_UNIT        the active unit record
   window.VocabUnits lists, applies and switches units (PQ.Units wraps it).
   ============================================================ */
(function () {
  'use strict';

  const UNIT_KEY = 'pq.unit.v1';
  const units = (window.VOCAB_UNITS || []).slice().sort((a, b) => a.n - b.n);
  units.forEach((u) => {
    u.vocab.forEach(Object.freeze);
    u.vocab = Object.freeze(u.vocab);
    u.categories = Object.freeze(u.categories.map(Object.freeze));
    u.topics = Object.freeze(u.topics.map(Object.freeze));
    u.meta = Object.freeze(u.meta);
    Object.freeze(u);
  });

  function readSaved() {
    try { const raw = window.localStorage.getItem(UNIT_KEY); return raw == null ? null : JSON.parse(raw); } catch (e) { return null; }
  }
  function writeSaved(id) {
    try { window.localStorage.setItem(UNIT_KEY, JSON.stringify(id)); } catch (e) { /* private mode */ }
  }

  const VocabUnits = {
    KEY: UNIT_KEY,
    all() { return units.slice(); },
    get(id) { return units.find((u) => u.id === id) || null; },
    active() { return window.VOCAB_UNIT || null; },
    /** The unit a new visitor gets: the newest sheet. */
    newest() { return units[units.length - 1] || null; },
    /** The unit saved on this device, or the newest one. */
    saved() { return VocabUnits.get(readSaved()) || VocabUnits.newest(); },
    /** Point the VOCAB globals at a unit (no reload, nothing saved). */
    apply(id) {
      const u = VocabUnits.get(id) || VocabUnits.newest();
      if (!u) return null;
      window.VOCAB = u.vocab;
      window.VOCAB_CATEGORIES = u.categories;
      window.VOCAB_TOPICS = u.topics;
      window.VOCAB_META = u.meta;
      window.VOCAB_UNIT = u;
      return u;
    },
    /** Remember a unit for this device and reload the page on it. */
    select(id, opts) {
      const u = VocabUnits.get(id);
      if (!u) return null;
      writeSaved(u.id);
      if (!(opts && opts.reload === false) && window.location && typeof window.location.reload === 'function') window.location.reload();
      return u;
    },
    /** The localStorage key a per-unit record uses: 'pq.progress.v1' for Unidad 1, 'pq.u2.progress.v1' for Unidad 2. */
    storageKey(name, unit) {
      const u = unit || VocabUnits.active();
      return 'pq.' + (u && u.storage ? u.storage + '.' : '') + name;
    },
  };
  window.VocabUnits = VocabUnits;
  VocabUnits.apply(VocabUnits.saved().id);
})();
