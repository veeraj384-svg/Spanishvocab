/* ============================================================
   UNIDAD 2 — Adjectives, the verb ser and describing people
   The second vocab sheet ("Unidad 2 · Lista de vocabulario"), transcribed
   with its accents, in the order the sheet lists the words (left column, then
   right column, then each section in turn), and cut into groups of seven.

   Same entry shape as Unidad 1 (see js/units/unidad-1.js), plus:
     verb     optional: the verb a form belongs to ("a form of ser" hint)
   Questions are displayed with their ¿? marks; answers are checked without
   them, so "cómo eres tú" and "¿Cómo eres tú?" are both right.
   ============================================================ */
(function () {
  'use strict';

  const TOPICS = [
    { id: 'adj',      es: 'Adjetivos',                 en: 'Adjectives',             icon: '🎭' },
    { id: 'describe', es: 'Para describir a alguien',  en: 'To describe someone',    icon: '🙋' },
    { id: 'ask',      es: 'Preguntar sobre los demás', en: 'To ask about people',    icon: '❓' },
    { id: 'other',    es: 'Otras palabras útiles',     en: 'Other useful words',     icon: '✨' },
  ];

  // Groups of seven, in sheet order. `sub` names the first and last word of the group.
  const CATEGORIES = [
    { id: 'g1', es: 'Grupo 1', en: 'Group 1', sub: 'artístico → reservado',            icon: '1️⃣', color: '#4da3ff' },
    { id: 'g2', es: 'Grupo 2', en: 'Group 2', sub: 'serio → estudioso',                icon: '2️⃣', color: '#2ec4a6' },
    { id: 'g3', es: 'Grupo 3', en: 'Group 3', sub: 'gracioso → tú eres',               icon: '3️⃣', color: '#ffb347' },
    { id: 'g4', es: 'Grupo 4', en: 'Group 4', sub: 'él es → el amigo',                 icon: '4️⃣', color: '#ff8a2b' },
    { id: 'g5', es: 'Grupo 5', en: 'Group 5', sub: 'la amiga → ¿Cómo te llamas?',      icon: '5️⃣', color: '#b48cff' },
    { id: 'g6', es: 'Grupo 6', en: 'Group 6', sub: '¿Cómo se llama él / ella? → según mi familia', icon: '6️⃣', color: '#ef3b4d' },
  ];

  /** A gendered adjective: both spellings accepted, the masculine one is canonical. */
  const adj = (id, m, f, en, cat, extra) => Object.assign({
    id, es: m + ', ' + f, base: m, en, cat, topic: 'adj',
    answers: [m, f, m + ' ' + f, m + '/' + f, m + '/a'],
    forms: { m, f },
  }, extra || {});
  /** An adjective with one form for both genders. */
  const same = (id, word, en, cat, extra) => Object.assign({ id, es: word, base: word, en, cat, topic: 'adj', answers: [word] }, extra || {});

  const V = [
    /* ---------- Grupo 1 · Adjetivos ---------- */
    adj('artistico',   'artístico',   'artística',   'artistic',       'g1', { note: 'The accent sits on the í.' }),
    adj('atrevido',    'atrevido',    'atrevida',    'daring',         'g1'),
    adj('bueno',       'bueno',       'buena',       'good',           'g1'),
    same('deportista', 'deportista',  'sport-minded', 'g1', { note: 'Ends in -a for everyone: un chico deportista, una chica deportista.' }),
    adj('desordenado', 'desordenado', 'desordenada', 'messy',          'g1'),
    same('paciente',   'paciente',    'patient',        'g1'),
    adj('reservado',   'reservado',   'reservada',   'reserved, shy',  'g1'),

    /* ---------- Grupo 2 · Adjetivos ---------- */
    adj('serio',       'serio',       'seria',       'serious',        'g2'),
    adj('simpatico',   'simpático',   'simpática',   'nice, friendly', 'g2', { note: 'The accent sits on the á.' }),
    same('sociable',   'sociable',    'sociable',       'g2'),
    adj('talentoso',   'talentoso',   'talentosa',   'talented',       'g2'),
    adj('trabajador',  'trabajador',  'trabajadora', 'hardworking',    'g2', { note: 'The feminine adds an -a: trabajadora.' }),
    adj('perezoso',    'perezoso',    'perezosa',    'lazy',           'g2'),
    adj('estudioso',   'estudioso',   'estudiosa',   'studious',       'g2'),

    /* ---------- Grupo 3 · Adjetivos, then Para describir a alguien ---------- */
    adj('gracioso',    'gracioso',    'graciosa',    'funny',          'g3'),
    same('impaciente', 'impaciente',  'impatient',      'g3'),
    same('inteligente', 'inteligente', 'intelligent',   'g3'),
    adj('ordenado',    'ordenado',    'ordenada',    'neat',           'g3'),
    { id: 'ser',     es: 'ser',     base: 'ser',     en: 'to be',               cat: 'g3', topic: 'describe', answers: ['ser'], note: 'ser is the to be for what someone is like; estar (Unidad 1) is for where something is.' },
    { id: 'yo-soy',  es: 'yo soy',  base: 'yo soy',  en: 'I am',                cat: 'g3', topic: 'describe', verb: 'ser', answers: ['yo soy', 'soy'] },
    { id: 'tu-eres', es: 'tú eres', base: 'tú eres', en: 'you (informal) are',  cat: 'g3', topic: 'describe', verb: 'ser', answers: ['tú eres', 'eres'], note: 'tú (you) carries an accent; eres does not.' },

    /* ---------- Grupo 4 · Para describir a alguien ---------- */
    { id: 'el-es',    es: 'él es',    base: 'él es',    en: 'he is',                      cat: 'g4', topic: 'describe', verb: 'ser', answers: ['él es', 'es'], note: 'él with an accent is he; el without it is the.' },
    { id: 'ella-es',  es: 'ella es',  base: 'ella es',  en: 'she is',                     cat: 'g4', topic: 'describe', verb: 'ser', answers: ['ella es', 'es'] },
    { id: 'usted-es', es: 'usted es', base: 'usted es', en: 'you (formal / singular) are', cat: 'g4', topic: 'describe', verb: 'ser', answers: ['usted es', 'es'] },
    { id: 'nosotros-somos', es: 'nosotros, nosotras somos', base: 'nosotros somos', en: 'we are', cat: 'g4', topic: 'describe', verb: 'ser', answers: ['nosotros somos', 'nosotras somos', 'nosotros nosotras somos', 'somos'], forms: { m: 'nosotros somos', f: 'nosotras somos' } },
    { id: 'ellos-son', es: 'ellos, ellas son', base: 'ellos son', en: 'they are',          cat: 'g4', topic: 'describe', verb: 'ser', answers: ['ellos son', 'ellas son', 'ellos ellas son', 'son'], forms: { m: 'ellos son', f: 'ellas son' } },
    { id: 'ustedes-son', es: 'ustedes son', base: 'ustedes son', en: 'you (plural) are',  cat: 'g4', topic: 'describe', verb: 'ser', answers: ['ustedes son', 'son'] },
    { id: 'el-amigo', es: 'el amigo', base: 'el amigo', en: 'male friend',                cat: 'g4', topic: 'describe', answers: ['el amigo', 'amigo'] },

    /* ---------- Grupo 5 · Para describir a alguien, then Preguntar ---------- */
    { id: 'la-amiga', es: 'la amiga', base: 'la amiga', en: 'female friend',              cat: 'g5', topic: 'describe', answers: ['la amiga', 'amiga'] },
    { id: 'el-chico', es: 'el chico', base: 'el chico', en: 'boy',                        cat: 'g5', topic: 'describe', answers: ['el chico', 'chico'] },
    { id: 'la-chica', es: 'la chica', base: 'la chica', en: 'girl',                       cat: 'g5', topic: 'describe', answers: ['la chica', 'chica'] },
    { id: 'como-eres-tu', es: '¿Cómo eres tú?', base: 'cómo eres tú', en: 'What are you like?', cat: 'g5', topic: 'ask', answers: ['cómo eres tú', 'cómo eres'], note: 'Two accents: cómo (a question word) and tú (you). The ¿? marks are optional when you type.' },
    { id: 'como-es-el-ella', es: '¿Cómo es él / ella?', base: 'cómo es él', en: 'What is he / she like?', cat: 'g5', topic: 'ask', answers: ['cómo es él', 'cómo es ella', 'cómo es él/ella', 'cómo es él / ella', 'cómo es él ella'], forms: { m: 'cómo es él', f: 'cómo es ella' }, note: 'cómo and él both carry an accent.' },
    { id: 'eres-tu', es: '¿Eres tú …?', base: 'eres tú', en: 'Are you …?', cat: 'g5', topic: 'ask', answers: ['eres tú'], note: 'Finish it with an adjective: ¿Eres tú deportista?' },
    { id: 'como-te-llamas', es: '¿Cómo te llamas?', base: 'cómo te llamas', en: 'How do you call yourself? (What is your name?)', cat: 'g5', topic: 'ask', answers: ['cómo te llamas'], note: 'Only cómo carries an accent.' },

    /* ---------- Grupo 6 · Preguntar, then Otras palabras útiles ---------- */
    { id: 'como-se-llama', es: '¿Cómo se llama él / ella?', base: 'cómo se llama él', en: 'How does he / she call himself / herself? (What is his / her name?)', cat: 'g6', topic: 'ask', answers: ['cómo se llama él', 'cómo se llama ella', 'cómo se llama él/ella', 'cómo se llama él / ella', 'cómo se llama él ella', 'cómo se llama'], forms: { m: 'cómo se llama él', f: 'cómo se llama ella' }, note: 'cómo and él both carry an accent.' },
    { id: 'a-veces', es: 'a veces', base: 'a veces', en: 'sometimes',                     cat: 'g6', topic: 'other', answers: ['a veces'] },
    { id: 'muy',     es: 'muy',     base: 'muy',     en: 'very',                          cat: 'g6', topic: 'other', answers: ['muy'] },
    { id: 'pero',    es: 'pero',    base: 'pero',    en: 'but',                           cat: 'g6', topic: 'other', answers: ['pero'] },
    { id: 'segun',   es: 'según',   base: 'según',   en: 'according to',                  cat: 'g6', topic: 'other', answers: ['según'], note: 'The accent sits on the ú.' },
    { id: 'segun-mi-familia', es: 'según mi familia', base: 'según mi familia', en: 'according to my family', cat: 'g6', topic: 'other', answers: ['según mi familia'] },
  ];

  (window.VOCAB_UNITS = window.VOCAB_UNITS || []).push({
    id: 'u2',
    n: 2,
    storage: 'u2',                    // progress and the group filter live apart from Unidad 1's
    es: 'Unidad 2',
    en: 'Unit 2',
    vocab: V,
    categories: CATEGORIES,
    topics: TOPICS,
    meta: {
      unit: 'Adjectives, ser and describing people',
      list: 'Adjectives, the verb ser, questions about people and other useful words, in six groups of seven',
      footnote: 'artístico and simpático carry an accent; so do tú (you), él (he), cómo in every question and según.',
      footer: 'Vocabulario · Adjetivos · El verbo ser · Para describir a alguien',
    },
  });
})();
