/* ============================================================
   UNIDAD 1 — Prepositions, the verb estar and the classroom
   The first vocab sheet, transcribed (accents matter!), in the order the
   sheet lists them, and cut into groups of seven so a week's words can be
   practised on their own. The groups are the site's "categories": every
   filter, deck and mastery view works per group.

   Entry shape:
     id       unique slug
     es       display form exactly as on the sheet
     base     the single canonical spelling used for accent games / hints
     en       English meaning as on the sheet
     cat      group id (see VOCAB_CATEGORIES)
     topic    section of the sheet the word comes from (see VOCAB_TOPICS)
     answers  every accepted spelling (lowercase, no ¿?¡! punctuation)
              answers[0] is the canonical one shown after a mistake
     forms    optional { m, f } gendered forms
     note     optional usage note
   ============================================================ */
(function () {
  'use strict';

  const TOPICS = [
    { id: 'prep',  es: 'Preposiciones',  en: 'Prepositions',     icon: '📍' },
    { id: 'estar', es: 'El verbo estar', en: 'The verb to be',   icon: '🧭' },
    { id: 'noun',  es: 'Sustantivos',    en: 'Classroom nouns',  icon: '🏫' },
  ];

  // Groups of seven, in sheet order. `sub` names the first and last word of the group.
  const CATEGORIES = [
    { id: 'g1', es: 'Grupo 1', en: 'Group 1', sub: 'al lado de → en',       icon: '1️⃣', color: '#4da3ff' },
    { id: 'g2', es: 'Grupo 2', en: 'Group 2', sub: 'encima de → lejos de',  icon: '2️⃣', color: '#2ec4a6' },
    { id: 'g3', es: 'Grupo 3', en: 'Group 3', sub: 'afuera de → él está',   icon: '3️⃣', color: '#ffb347' },
    { id: 'g4', es: 'Grupo 4', en: 'Group 4', sub: 'ella está → la silla',  icon: '4️⃣', color: '#ff8a2b' },
    { id: 'g5', es: 'Grupo 5', en: 'Group 5', sub: 'la pantalla → la puerta', icon: '5️⃣', color: '#b48cff' },
    { id: 'g6', es: 'Grupo 6', en: 'Group 6', sub: 'la pared → la sala de clases', icon: '6️⃣', color: '#ef3b4d' },
  ];

  const V = [
    /* ---------- Grupo 1 · Preposiciones ---------- */
    { id: 'al-lado-de',   es: 'al lado de',   base: 'al lado de',   en: 'next to, beside',       cat: 'g1', topic: 'prep', answers: ['al lado de', 'al lado'] },
    { id: 'alli',         es: 'allí',         base: 'allí',         en: 'there',                 cat: 'g1', topic: 'prep', answers: ['allí'], note: 'The accent sits on the last í.' },
    { id: 'aqui',         es: 'aquí',         base: 'aquí',         en: 'here',                  cat: 'g1', topic: 'prep', answers: ['aquí'], note: 'The accent sits on the last í.' },
    { id: 'debajo-de',    es: 'debajo de',    base: 'debajo de',    en: 'underneath',            cat: 'g1', topic: 'prep', answers: ['debajo de', 'debajo'] },
    { id: 'delante-de',   es: 'delante de',   base: 'delante de',   en: 'in front of',           cat: 'g1', topic: 'prep', answers: ['delante de', 'delante'] },
    { id: 'detras-de',    es: 'detrás de',    base: 'detrás de',    en: 'behind',                cat: 'g1', topic: 'prep', answers: ['detrás de', 'detrás'], note: 'detrás carries an accent on the á.' },
    { id: 'en',           es: 'en',           base: 'en',           en: 'in, on',                cat: 'g1', topic: 'prep', answers: ['en'] },

    /* ---------- Grupo 2 · Preposiciones ---------- */
    { id: 'encima-de',    es: 'encima de',    base: 'encima de',    en: 'on top of',             cat: 'g2', topic: 'prep', answers: ['encima de', 'encima'] },
    { id: 'hay',          es: 'hay',          base: 'hay',          en: 'there is, there are',   cat: 'g2', topic: 'prep', answers: ['hay'], note: 'One word for both there is and there are.' },
    { id: 'entre',        es: 'entre',        base: 'entre',        en: 'between',               cat: 'g2', topic: 'prep', answers: ['entre'] },
    { id: 'a-la-derecha', es: 'a la derecha', base: 'a la derecha', en: 'to the right of',       cat: 'g2', topic: 'prep', answers: ['a la derecha', 'a la derecha de'] },
    { id: 'a-la-izquierda', es: 'a la izquierda', base: 'a la izquierda', en: 'to the left of',  cat: 'g2', topic: 'prep', answers: ['a la izquierda', 'a la izquierda de'] },
    { id: 'cerca-de',     es: 'cerca de',     base: 'cerca de',     en: 'close (to), near',      cat: 'g2', topic: 'prep', answers: ['cerca de', 'cerca'] },
    { id: 'lejos-de',     es: 'lejos de',     base: 'lejos de',     en: 'far (from)',            cat: 'g2', topic: 'prep', answers: ['lejos de', 'lejos'] },

    /* ---------- Grupo 3 · Preposiciones, then El verbo estar ---------- */
    { id: 'afuera-de',    es: 'afuera de',    base: 'afuera de',    en: 'outside (of)',          cat: 'g3', topic: 'prep', answers: ['afuera de', 'afuera'] },
    { id: 'adentro-de',   es: 'adentro de',   base: 'adentro de',   en: 'inside (of)',           cat: 'g3', topic: 'prep', answers: ['adentro de', 'adentro'] },
    { id: 'arriba',       es: 'arriba',       base: 'arriba',       en: 'up',                    cat: 'g3', topic: 'prep', answers: ['arriba'] },
    { id: 'estar',        es: 'estar',        base: 'estar',        en: 'to be',                 cat: 'g3', topic: 'estar', answers: ['estar'], note: 'estar is the to be for where something is and how someone feels.' },
    { id: 'yo-estoy',     es: 'yo estoy',     base: 'yo estoy',     en: "I'm",                   cat: 'g3', topic: 'estar', answers: ['yo estoy', 'estoy'] },
    { id: 'tu-estas',     es: 'tú estás',     base: 'tú estás',     en: 'you (informal) are',    cat: 'g3', topic: 'estar', answers: ['tú estás', 'estás'], note: 'Two accents: tú (you) and estás.' },
    { id: 'el-esta',      es: 'él está',      base: 'él está',      en: 'he is',                 cat: 'g3', topic: 'estar', answers: ['él está', 'está'], note: 'él with an accent is he; el without it is the.' },

    /* ---------- Grupo 4 · El verbo estar, then Sustantivos ---------- */
    { id: 'ella-esta',    es: 'ella está',    base: 'ella está',    en: 'she is',                cat: 'g4', topic: 'estar', answers: ['ella está', 'está'] },
    { id: 'usted-esta',   es: 'usted está',   base: 'usted está',   en: 'you are (formal/singular)', cat: 'g4', topic: 'estar', answers: ['usted está', 'está'] },
    { id: 'nosotros-estamos', es: 'nosotros, nosotras estamos', base: 'nosotros estamos', en: 'we are', cat: 'g4', topic: 'estar', answers: ['nosotros estamos', 'nosotras estamos', 'nosotros nosotras estamos', 'estamos'], forms: { m: 'nosotros estamos', f: 'nosotras estamos' } },
    { id: 'ellos-estan',  es: 'ellos, ellas están', base: 'ellos están', en: 'they are',          cat: 'g4', topic: 'estar', answers: ['ellos están', 'ellas están', 'ellos ellas están', 'están'], forms: { m: 'ellos están', f: 'ellas están' } },
    { id: 'ustedes-estan', es: 'ustedes están', base: 'ustedes están', en: 'you are (plural)',    cat: 'g4', topic: 'estar', answers: ['ustedes están', 'están'] },
    { id: 'la-bandera',   es: 'la bandera',   base: 'la bandera',   en: 'the flag',              cat: 'g4', topic: 'noun', answers: ['la bandera', 'bandera'] },
    { id: 'la-silla',     es: 'la silla',     base: 'la silla',     en: 'the chair',             cat: 'g4', topic: 'noun', answers: ['la silla', 'silla'] },

    /* ---------- Grupo 5 · Sustantivos ---------- */
    { id: 'la-pantalla',  es: 'la pantalla',  base: 'la pantalla',  en: 'the screen',            cat: 'g5', topic: 'noun', answers: ['la pantalla', 'pantalla'] },
    { id: 'el-teclado',   es: 'el teclado',   base: 'el teclado',   en: 'the keyboard',          cat: 'g5', topic: 'noun', answers: ['el teclado', 'teclado'] },
    { id: 'la-papelera',  es: 'la papelera',  base: 'la papelera',  en: 'the wastepaper basket', cat: 'g5', topic: 'noun', answers: ['la papelera', 'papelera'] },
    { id: 'el-escritorio', es: 'el escritorio', base: 'el escritorio', en: 'the desk (large)',   cat: 'g5', topic: 'noun', answers: ['el escritorio', 'escritorio'] },
    { id: 'el-pupitre',   es: 'el pupitre',   base: 'el pupitre',   en: 'the student desk',      cat: 'g5', topic: 'noun', answers: ['el pupitre', 'pupitre'] },
    { id: 'la-mesa',      es: 'la mesa',      base: 'la mesa',      en: 'the table',             cat: 'g5', topic: 'noun', answers: ['la mesa', 'mesa'] },
    { id: 'la-puerta',    es: 'la puerta',    base: 'la puerta',    en: 'the door',              cat: 'g5', topic: 'noun', answers: ['la puerta', 'puerta'] },

    /* ---------- Grupo 6 · Sustantivos ---------- */
    { id: 'la-pared',     es: 'la pared',     base: 'la pared',     en: 'the wall',              cat: 'g6', topic: 'noun', answers: ['la pared', 'pared'] },
    { id: 'el-suelo',     es: 'el suelo',     base: 'el suelo',     en: 'the floor',             cat: 'g6', topic: 'noun', answers: ['el suelo', 'suelo'] },
    { id: 'las-ventanas', es: 'las ventanas', base: 'las ventanas', en: 'the windows',           cat: 'g6', topic: 'noun', answers: ['las ventanas', 'ventanas'] },
    { id: 'el-sacapunta', es: 'el sacapunta', base: 'el sacapunta', en: 'the pencil sharpener',  cat: 'g6', topic: 'noun', answers: ['el sacapunta', 'sacapunta', 'el sacapuntas', 'sacapuntas'], note: 'Spelled sacapunta on the sheet; dictionaries write sacapuntas. Both are accepted.' },
    { id: 'el-raton',     es: 'el ratón',     base: 'el ratón',     en: 'the mouse',             cat: 'g6', topic: 'noun', answers: ['el ratón', 'ratón'], note: 'ratón carries an accent on the ó.' },
    { id: 'la-sala-de-clases', es: 'la sala de clases', base: 'la sala de clases', en: 'the classroom', cat: 'g6', topic: 'noun', answers: ['la sala de clases', 'sala de clases', 'la sala de clase', 'sala de clase'] },
  ];

  (window.VOCAB_UNITS = window.VOCAB_UNITS || []).push({
    id: 'u1',
    n: 1,
    storage: '',                      // the first unit keeps the site's original storage keys
    es: 'Unidad 1',
    en: 'Unit 1',
    vocab: V,
    categories: CATEGORIES,
    topics: TOPICS,
    meta: {
      unit: 'Prepositions, estar and the classroom',
      list: 'Prepositions, the verb estar and classroom nouns, in six groups of seven',
      footnote: 'tú (you) and él (he) carry an accent; so do allí, aquí, detrás, está, estás, están and ratón.',
      footer: 'Vocabulario · Preposiciones · El verbo estar · La sala de clases',
    },
  });
})();
