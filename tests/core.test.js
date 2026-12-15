/* Pure-logic tests for js/core.js (no browser). Run: node tests/core.test.js */
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');

const w = {};
const store = { _s: {}, getItem(k) { return this._s[k] == null ? null : this._s[k]; }, setItem(k, v) { this._s[k] = String(v); }, removeItem(k) { delete this._s[k]; } };
w.localStorage = store;
store.setItem('pq.unit.v1', '"u1"');   // the assertions below are written against Unidad 1; Unidad 2 is checked at the end
['js/units/unidad-1.js', 'js/units/unidad-2.js', 'js/data.js'].forEach((f) => new Function('window', fs.readFileSync(path.join(root, f), 'utf8'))(w));
const stubDoc = { addEventListener() {}, createElement() { return {}; }, querySelector() { return null; }, getElementById() { return null; }, querySelectorAll() { return []; }, body: {} };
const globals = {
  window: w, document: stubDoc, localStorage: store, performance: { now: () => Date.now() }, location: { hash: '' },
  CustomEvent: class { constructor(n, o) { this.type = n; this.detail = o && o.detail; } }, Event: class {}, Node: class {}, HTMLButtonElement: class {},
  requestAnimationFrame() {}, setTimeout, console,
};
w.addEventListener = () => {}; w.dispatchEvent = () => {}; w.matchMedia = () => ({ matches: false });
new Function(...Object.keys(globals), fs.readFileSync(path.join(root, 'js/core.js'), 'utf8'))(...Object.values(globals));
const { Text, Quiz, Progress, Vocab } = w.PQ;

let fails = 0, count = 0;
const t = (name, cond) => { count++; if (!cond) { fails++; console.log('FAIL', name); } };

// --- data integrity ---
t('41 entries', w.VOCAB.length === 41);
t('unique ids', new Set(w.VOCAB.map((e) => e.id)).size === 41);
t('6 groups', w.VOCAB_CATEGORIES.length === 6 && w.VOCAB_CATEGORIES.map((c) => c.id).join() === 'g1,g2,g3,g4,g5,g6');
t('groups of seven, in sheet order', w.VOCAB_CATEGORIES.map((c) => Vocab.byCategory(c.id).length).join() === '7,7,7,7,7,6' && w.VOCAB.every((e, i) => e.cat === 'g' + (Math.floor(i / 7) + 1)));
t('group subtitles name the first and last word', w.VOCAB_CATEGORIES.every((c) => { const ws = Vocab.byCategory(c.id); return c.sub === ws[0].es + ' → ' + ws[ws.length - 1].es; }));
t('3 topics', w.VOCAB_TOPICS.length === 3 && Vocab.topics().map((x) => x.id).join() === 'prep,estar,noun' && Vocab.byTopic('prep').length === 17 && Vocab.byTopic('estar').length === 9 && Vocab.byTopic('noun').length === 15);
w.VOCAB.forEach((e) => {
  t('category exists ' + e.id, !!Vocab.category(e.cat));
  t('topic exists ' + e.id, !!Vocab.topic(e.topic));
  t('answers normalized ' + e.id, e.answers.every((a) => a === Text.normalize(a)));
  t('base accepted ' + e.id, e.answers.includes(Text.normalize(e.base)));
  if (e.forms) t('forms accepted ' + e.id, e.answers.includes(e.forms.m) && e.answers.includes(e.forms.f));
});
// Sheet spot checks (accents exactly as printed)
const SHEET = ['al lado de', 'allí', 'aquí', 'debajo de', 'delante de', 'detrás de', 'en', 'encima de', 'hay', 'entre', 'a la derecha', 'a la izquierda', 'cerca de', 'lejos de', 'afuera de', 'adentro de', 'arriba',
  'estar', 'yo estoy', 'tú estás', 'él está', 'ella está', 'usted está', 'nosotros, nosotras estamos', 'ellos, ellas están', 'ustedes están',
  'la bandera', 'la silla', 'la pantalla', 'el teclado', 'la papelera', 'el escritorio', 'el pupitre', 'la mesa', 'la puerta', 'la pared', 'el suelo', 'las ventanas', 'el sacapunta', 'el ratón', 'la sala de clases'];
t('sheet order kept', w.VOCAB.map((e) => e.es).join('|') === SHEET.join('|'));
SHEET.forEach((es) => t('sheet word present: ' + es, w.VOCAB.some((e) => e.es === es)));

// --- Text ---
t('normalize ¿Cuál?', Text.normalize('¿Cuál?') === 'cuál');
t('normalize NFD', Text.normalize('cuál') === 'cuál');
t('normalize dots', Text.normalize('la clase de ...') === 'la clase de');
t('normalize spaces', Text.normalize('  Educación   Física ') === 'educación física');
t('strip', Text.stripAccents('señor único Ñ') === 'senor unico N');
t('positions', Text.accentPositions('después').join() === '5');
t('toggle', Text.toggleAccent('a') === 'á' && Text.toggleAccent('á') === 'a' && Text.toggleAccent('n') === 'ñ' && Text.toggleAccent('x') === 'x');
t('esc', Text.esc('<b>&"') === '&lt;b&gt;&amp;&quot;');
t('diff accent', Text.diffHtml('despues', 'después').includes('d-accent'));
t('diff missing', Text.diffHtml('despus', 'después').includes('d-fix'));

w.VOCAB.forEach((e) => {
  t('correct via es ' + e.id, Text.check(e.es, e.answers).status === 'correct');
  t('correct uppercase ' + e.id, Text.check(e.base.toUpperCase(), e.answers).status === 'correct');
  if (Text.hasAccent(e.base)) t('accent-only ' + e.id, Text.check(Text.stripAccents(e.base), e.answers).status === 'accent');
  t('wrong ' + e.id, Text.check('zzzz', e.answers).status === 'wrong');
  t('empty ' + e.id, Text.check('   ', e.answers).status === 'empty');
  const q = Quiz.choice(e);
  t('choice 4 unique options, 1 correct ' + e.id, q.options.length === 4 && q.options.filter((o) => o.correct).length === 1 && new Set(q.options.map((o) => o.text)).size === 4);
  t('choice correct is base ' + e.id, q.options.find((o) => o.correct).text === e.base);
  const qa = Quiz.accent(e);
  t('accent q grade ' + e.id, Quiz.grade(qa, qa.needs).status === 'correct' && (qa.needs.length === 0 || Quiz.grade(qa, []).status === 'accent'));
  t('accent q shown stripped ' + e.id, qa.shown === Text.stripAccents(e.base));
  const m = Quiz.meaning(e);
  t('meaning 4 options ' + e.id, m.options.length === 4 && m.options.filter((o) => o.correct).length === 1 && new Set(m.options.map((o) => o.text)).size === 4);
  if (e.forms) {
    const qf = Quiz.typed(e, { gender: 'f' });
    t('feminine prompt ' + e.id, Text.check(e.forms.f, qf.accepted).status === 'correct' && Text.check(e.forms.m, qf.accepted).status !== 'correct');
    const qm = Quiz.typed(e, { gender: 'm' });
    t('masculine prompt ' + e.id, Text.check(e.forms.m, qm.accepted).status === 'correct');
  }
  const qt = Quiz.typed(e);
  t('typed hint ' + e.id, typeof qt.hint === 'string' && qt.hint.length > 0);
});
t('allí accent', Text.check('alli', Vocab.byId('alli').answers).status === 'accent');
t('detrás accent', Text.check('detras de', Vocab.byId('detras-de').answers).status === 'accent');
t('tu vs tú', Text.check('tu estas', Vocab.byId('tu-estas').answers).status === 'accent' && Text.check('Tú estás', Vocab.byId('tu-estas').answers).status === 'correct');
t('el vs él', Text.check('el esta', Vocab.byId('el-esta').answers).status === 'accent');
t('bare verb accepted', Text.check('estoy', Vocab.byId('yo-estoy').answers).status === 'correct' && Text.check('estamos', Vocab.byId('nosotros-estamos').answers).status === 'correct');
t('noun without its article accepted', Text.check('silla', Vocab.byId('la-silla').answers).status === 'correct' && Text.check('La Silla', Vocab.byId('la-silla').answers).status === 'correct');
t('preposition without de accepted', Text.check('debajo', Vocab.byId('debajo-de').answers).status === 'correct');
t('sacapuntas spelling accepted', Text.check('el sacapuntas', Vocab.byId('el-sacapunta').answers).status === 'correct');
t('estar forms get a hint', Quiz.typed(Vocab.byId('el-esta')).sub === 'a form of estar' && Quiz.typed(Vocab.byId('la-silla')).sub === '');
t('any() never accent for no-accent word', Array.from({ length: 30 }, () => Quiz.any(Vocab.byId('la-silla')).kind).every((k) => k !== 'accent'));
t('variants exclude the word', !Text.accentVariants('después').includes('después'));

// --- Progress ---
Progress.reset();
const r1 = Progress.record('la-mesa', 'correct'); t('xp on correct', r1.xp > 0 && r1.box === 1);
Progress.record('la-mesa', 'accent'); t('box down on accent', Progress.box('la-mesa') === 0 && Progress.word('la-mesa').acc === 1);
Progress.record('la-mesa', 'wrong'); t('box floor 0', Progress.box('la-mesa') === 0);
for (let i = 0; i < 10; i++) Progress.record('el-suelo', 'correct');
t('box cap 5', Progress.box('el-suelo') === 5 && Progress.mastery('el-suelo') === 1);
const picks = Progress.pick(10); t('pick 10 unique', picks.length === 10 && new Set(picks.map((p) => p.id)).size === 10);
t('pick exclude', !Progress.pick(5, { exclude: picks.map((p) => p.id) }).some((p) => picks.includes(p)));
t('pick all', Progress.pick(100).length === 41);
t('pick pool', Progress.pick(3, { pool: Vocab.byCategory('g1') }).every((p) => p.cat === 'g1'));
t('pick 0', Progress.pick(0).length === 0);
t('weight favors weak', Progress.weight(Vocab.byId('la-mesa')) > Progress.weight(Vocab.byId('el-suelo')));
t('weakest first', Progress.weakest(1)[0].id === 'la-mesa');
t('due includes unseen', Progress.due().length >= 39);
t('level curve', Progress.xpForLevel(1) === 0 && Progress.xpForLevel(2) === 100 && Progress.xpForLevel(3) === 300);
t('setBest', Progress.setBest('x', 10) === true && Progress.setBest('x', 5) === false && Progress.best('x') === 10 && Progress.gameStats('x').plays === 2);
Progress.setBest('y', 100, { mode: 'a' }, { wave: 3 }); Progress.setBest('y', 20, { mode: 'b' }, { wave: 1 });
t('touchBest updates best without a play', Progress.touchBest('z', 50, { lvl: 2 }) === true && Progress.gameStats('z').best === 50 && Progress.gameStats('z').plays === 0 && Progress.gameStats('z').lvl === 2 && Progress.touchBest('z', 10) === false);
t('setGameMeta merges without a play', (Progress.setGameMeta('m', { maxLevel: 3 }), Progress.gameStats('m').maxLevel === 3 && Progress.gameStats('m').plays === 0));
t('music pieces compose for every game and the home page', ['home', 'site', 'platformer', 'spell', 'accent', 'blaster', 'flash', 'highway'].every((id) => { const sg = w.PQ.Music.compose(id); return sg && sg.bars === 40 && sg.steps.length === 640 && sg.steps.some((x) => x.lead) && sg.steps.some((x) => x.pad) && sg.steps.some((x) => x.kick) && sg.bpm <= 90; }));
t('home track is the recorded file', w.PQ.Music.STYLES.home.file === 'assets/music/pufino-vibing.mp3' && /Pufino/.test(w.PQ.Music.STYLES.home.credit));
t('every other page plays the Downtown recording', ['site', 'platformer', 'spell', 'accent', 'blaster', 'flash', 'highway'].every((id) => w.PQ.Music.STYLES[id].file === 'assets/music/moavii-downtown.mp3' && /Moavii/.test(w.PQ.Music.STYLES[id].credit)));
t('composer is deterministic', JSON.stringify(w.PQ.Music.compose('spell').steps.slice(0, 64)) === JSON.stringify(w.PQ.Music.compose('spell').steps.slice(0, 64)));
t('sound gain follows the volume settings', (w.PQ.Settings.set('volMaster', 0.5), w.PQ.Settings.set('volSfx', 0.5), Math.abs(w.PQ.Sound.gainFactor() - 0.25) < 1e-9 && (w.PQ.Settings.set('volMaster', 1), w.PQ.Settings.set('volSfx', 1), true)));
t('default volumes: master 100, effects 100, music 20', (() => { const d = w.PQ.Settings.defaults ? w.PQ.Settings.defaults() : null; return d ? d.volMaster === 1 && d.volSfx === 1 && d.volMusic === 0.2 : Math.abs(w.PQ.Sound.level('volMusic') - 0.2) < 1e-9 && w.PQ.Sound.level('volMaster') === 1 && w.PQ.Sound.level('volSfx') === 1; })());
t('every effect name is handled without throwing (no audio context here)', ['correct', 'accent', 'wrong', 'jump', 'coin', 'energy', 'gate', 'hurt', 'win', 'lose', 'tick', 'click', 'levelup', 'shoot', 'explode', 'other'].every((n) => { w.PQ.Sound.play(n); return true; }) && typeof w.PQ.Sound._pluck === 'function' && w.PQ.Sound.N.C5 > 500);
t('setBest onBest kept from the best run', Progress.gameStats('y').wave === 3 && Progress.gameStats('y').mode === 'b' && Progress.gameStats('y').lastScore === 20 && Progress.gameStats('y').best === 100);
const sum = Progress.summary(); t('summary', sum.total === 41 && sum.mastered === 1 && sum.boxes.reduce((a, b) => a + b, 0) === 41);
w.PQ.Settings.set('cats', ['g1']); t('active respects filter', Vocab.active().length === 7 && Vocab.active().every((e) => e.cat === 'g1'));
w.PQ.Settings.set('cats', ['g3', 'g6']); t('active with two groups', Vocab.active().length === 13 && Vocab.active().every((e) => e.cat === 'g3' || e.cat === 'g6'));
w.PQ.Settings.set('cats', ['nope']); t('active falls back', Vocab.active().length === 41);
w.PQ.Settings.set('cats', null);
t('withAccents', Vocab.withAccents().every((e) => Text.hasAccent(e.base)) && Vocab.withAccents().length === 10);
Progress.reset();
const wk1 = Progress.weakest(10, { includeUnseen: true }).map((e) => e.id).join(), wk2 = Progress.weakest(10, { includeUnseen: true }).map((e) => e.id).join();
t('weakest breaks ties randomly', wk1 !== wk2 || Progress.weakest(10, { includeUnseen: true }).map((e) => e.id).join() !== wk1);
t('weakest still ranks weak words first', (Progress.record('la-mesa', 'wrong'), Progress.record('la-mesa', 'wrong'), Progress.weakest(1)[0].id === 'la-mesa'));

// --- Units: the selector and Unidad 2's data ---
const Units = w.PQ.Units;
t('two units, newest is Unidad 2', w.VocabUnits.all().map((u) => u.id).join() === 'u1,u2' && w.VocabUnits.newest().id === 'u2' && Units.all().length === 2);
t('Unidad 1 is active (pinned by the test)', w.VOCAB_UNIT.id === 'u1' && Vocab.unit().id === 'u1' && Units.isActive('u1') && !Units.isActive('u2'));
t('storage keys per unit', w.VocabUnits.storageKey('progress.v1') === 'pq.progress.v1' && w.VocabUnits.storageKey('progress.v1', w.VocabUnits.get('u2')) === 'pq.u2.progress.v1');
t('unit labels', Units.label(w.VocabUnits.get('u2')) === 'Unidad 2 · Adjectives, ser and describing people' && w.VocabUnits.get('u1').meta.footer.includes('Preposiciones') && w.VocabUnits.get('u2').meta.footer.includes('Adjetivos'));
t('select remembers without reloading', (w.VocabUnits.select('u2', { reload: false }), store.getItem('pq.unit.v1') === '"u2"' && w.VocabUnits.saved().id === 'u2'));
t('select of an unknown unit is ignored', w.VocabUnits.select('nope', { reload: false }) === null && store.getItem('pq.unit.v1') === '"u2"');
t('summaryOf reads a unit that is not active', (() => { store.setItem('pq.u2.progress.v1', JSON.stringify({ words: { artistico: { n: 3, box: 5 }, 'yo-soy': { n: 1, box: 1 }, ghost: { n: 9, box: 5 } }, xp: 120 })); const s2 = Units.summaryOf(w.VocabUnits.get('u2')); return s2.total === 41 && s2.seen === 2 && s2.mastered === 1 && s2.xp === 120; })());
t('summaryOf an untouched unit', (() => { store.removeItem('pq.u2.progress.v1'); const s2 = Units.summaryOf(w.VocabUnits.get('u2')); return s2.seen === 0 && s2.mastered === 0 && s2.xp === 0 && s2.total === 41; })());

w.VocabUnits.apply('u2');
t('apply switches the globals', w.VOCAB_UNIT.id === 'u2' && Vocab.all().length === 41 && Vocab.meta().unit === 'Adjectives, ser and describing people' && Vocab.unit().es === 'Unidad 2');
t('u2: unique ids', new Set(w.VOCAB.map((e) => e.id)).size === 41);
t('u2: 6 groups of seven, in sheet order', w.VOCAB_CATEGORIES.map((c) => Vocab.byCategory(c.id).length).join() === '7,7,7,7,7,6' && w.VOCAB.every((e, i) => e.cat === 'g' + (Math.floor(i / 7) + 1)));
t('u2: group subtitles name the first and last word', w.VOCAB_CATEGORIES.every((c) => { const ws = Vocab.byCategory(c.id); return c.sub === ws[0].base + ' → ' + ws[ws.length - 1].base || c.sub === ws[0].es + ' → ' + ws[ws.length - 1].es; }));
t('u2: 4 topics', Vocab.topics().map((x) => x.id).join() === 'adj,describe,ask,other' && Vocab.byTopic('adj').length === 18 && Vocab.byTopic('describe').length === 13 && Vocab.byTopic('ask').length === 5 && Vocab.byTopic('other').length === 5);
const SHEET2 = ['artístico, artística', 'atrevido, atrevida', 'bueno, buena', 'deportista', 'desordenado, desordenada', 'paciente', 'reservado, reservada',
  'serio, seria', 'simpático, simpática', 'sociable', 'talentoso, talentosa', 'trabajador, trabajadora', 'perezoso, perezosa', 'estudioso, estudiosa',
  'gracioso, graciosa', 'impaciente', 'inteligente', 'ordenado, ordenada', 'ser', 'yo soy', 'tú eres',
  'él es', 'ella es', 'usted es', 'nosotros, nosotras somos', 'ellos, ellas son', 'ustedes son', 'el amigo',
  'la amiga', 'el chico', 'la chica', '¿Cómo eres tú?', '¿Cómo es él / ella?', '¿Eres tú …?', '¿Cómo te llamas?',
  '¿Cómo se llama él / ella?', 'a veces', 'muy', 'pero', 'según', 'según mi familia'];
t('u2: sheet order kept', w.VOCAB.map((e) => e.es).join('|') === SHEET2.join('|'));
w.VOCAB.forEach((e) => {
  t('u2 category exists ' + e.id, !!Vocab.category(e.cat));
  t('u2 topic exists ' + e.id, !!Vocab.topic(e.topic));
  t('u2 answers normalized ' + e.id, e.answers.every((a) => a === Text.normalize(a)));
  t('u2 base accepted ' + e.id, e.answers.includes(Text.normalize(e.base)) && e.answers[0] === Text.normalize(e.base));
  if (e.forms) t('u2 forms accepted ' + e.id, e.answers.includes(e.forms.m) && e.answers.includes(e.forms.f));
  t('u2 correct via es ' + e.id, Text.check(e.es, e.answers).status === 'correct');
  t('u2 correct uppercase ' + e.id, Text.check(e.base.toUpperCase(), e.answers).status === 'correct');
  if (Text.hasAccent(e.base)) t('u2 accent-only ' + e.id, Text.check(Text.stripAccents(e.base), e.answers).status === 'accent');
  t('u2 wrong ' + e.id, Text.check('zzzz', e.answers).status === 'wrong');
  const q = Quiz.choice(e);
  t('u2 choice 4 unique options ' + e.id, q.options.length === 4 && q.options.filter((o) => o.correct).length === 1 && new Set(q.options.map((o) => o.text)).size === 4);
  const qa = Quiz.accent(e);
  t('u2 accent q grade ' + e.id, Quiz.grade(qa, qa.needs).status === 'correct' && (qa.needs.length === 0 || Quiz.grade(qa, []).status === 'accent'));
  const m = Quiz.meaning(e);
  t('u2 meaning 4 options ' + e.id, m.options.length === 4 && m.options.filter((o) => o.correct).length === 1 && new Set(m.options.map((o) => o.text)).size === 4);
  if (e.forms) {
    const qf = Quiz.typed(e, { gender: 'f' });
    t('u2 feminine prompt ' + e.id, Text.check(e.forms.f, qf.accepted).status === 'correct' && Text.check(e.forms.m, qf.accepted).status !== 'correct');
  }
  t('u2 typed hint ' + e.id, typeof Quiz.typed(e).hint === 'string' && Quiz.typed(e).hint.length > 0);
});
t('u2: 11 words with accents', Vocab.withAccents(Vocab.all()).length === 11 && Vocab.withAccents(Vocab.all()).map((e) => e.id).join() === 'artistico,simpatico,tu-eres,el-es,como-eres-tu,como-es-el-ella,eres-tu,como-te-llamas,como-se-llama,segun,segun-mi-familia');
t('u2: both adjective spellings accepted', Text.check('artística', Vocab.byId('artistico').answers).status === 'correct' && Text.check('Artístico', Vocab.byId('artistico').answers).status === 'correct' && Text.check('artístico/a', Vocab.byId('artistico').answers).status === 'correct' && Text.check('artistico', Vocab.byId('artistico').answers).status === 'accent');
t('u2: trabajadora accepted', Text.check('trabajadora', Vocab.byId('trabajador').answers).status === 'correct');
t('u2: bare ser forms accepted', Text.check('soy', Vocab.byId('yo-soy').answers).status === 'correct' && Text.check('eres', Vocab.byId('tu-eres').answers).status === 'correct' && Text.check('somos', Vocab.byId('nosotros-somos').answers).status === 'correct' && Text.check('son', Vocab.byId('ellos-son').answers).status === 'correct');
t('u2: tu vs tú', Text.check('tu eres', Vocab.byId('tu-eres').answers).status === 'accent' && Text.check('Tú eres', Vocab.byId('tu-eres').answers).status === 'correct');
t('u2: el vs él', Text.check('el es', Vocab.byId('el-es').answers).status === 'accent');
t('u2: questions typed with or without ¿?', Text.check('¿Cómo eres tú?', Vocab.byId('como-eres-tu').answers).status === 'correct' && Text.check('cómo eres tú', Vocab.byId('como-eres-tu').answers).status === 'correct' && Text.check('como eres tu', Vocab.byId('como-eres-tu').answers).status === 'accent' && Text.check('¿Eres tú…?', Vocab.byId('eres-tu').answers).status === 'correct' && Text.check('¿Cómo te llamas?', Vocab.byId('como-te-llamas').answers).status === 'correct');
t('u2: él / ella questions accept either or both', ['¿Cómo es él?', '¿Cómo es ella?', '¿Cómo es él/ella?', '¿Cómo es él / ella?'].every((x) => Text.check(x, Vocab.byId('como-es-el-ella').answers).status === 'correct') && ['¿Cómo se llama él?', 'cómo se llama ella', '¿Cómo se llama él / ella?'].every((x) => Text.check(x, Vocab.byId('como-se-llama').answers).status === 'correct'));
t('u2: nouns without the article', Text.check('amigo', Vocab.byId('el-amigo').answers).status === 'correct' && Text.check('chica', Vocab.byId('la-chica').answers).status === 'correct');
t('u2: según accent', Text.check('segun', Vocab.byId('segun').answers).status === 'accent' && Text.check('según mi familia', Vocab.byId('segun-mi-familia').answers).status === 'correct');
t('u2: ser forms get a hint, nouns and ser itself do not', Quiz.typed(Vocab.byId('el-es')).sub === 'a form of ser' && Quiz.typed(Vocab.byId('ustedes-son')).sub === 'a form of ser' && Quiz.typed(Vocab.byId('el-amigo')).sub === '' && Quiz.typed(Vocab.byId('ser')).sub === '');
t('u2: either-form hint on gendered words', Quiz.typed(Vocab.byId('artistico'), { gender: null }).sub === 'either form is fine' && Quiz.typed(Vocab.byId('nosotros-somos'), { gender: null }).sub === 'either form is fine' && Quiz.typed(Vocab.byId('deportista'), { gender: null }).sub === '');
t('u2: Progress.pick covers the new words', Progress.pick(100).length === 41 && Progress.pick(100).every((e) => Vocab.byId(e.id)));
w.VocabUnits.apply('u1');
t('back to Unidad 1', w.VOCAB_UNIT.id === 'u1' && Vocab.byId('alli') !== null);

console.log(count - fails + '/' + count + ' passed');
process.exit(fails ? 1 : 0);
