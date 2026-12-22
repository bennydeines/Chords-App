import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { importText, buildSong, analyzeKey, writePair, classify, readChordToken } from '../js/core/parser.js';
import { keyLabel, chordText } from '../js/core/theory.js';

const load = f => {
  const r = importText(readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8'));
  const b = buildSong(r);
  return { ...r, b, flow: b.flow.map(f => f.key + (f.repeat > 1 ? `x${f.repeat}` : '')).join(' > '), k: keyLabel(analyzeKey(b, r.meta.tuning).key) };
};
const chordsOf = b => b.sections.flatMap(s => s.blocks.flatMap(x => (x.chords || x.tokens || []).filter(c => c.ch).map(c => chordText(c.ch))));

test('Ultimate-Guitar-Kopie mit Seitenresten', () => {
  const r = load('ug.txt');
  assert.equal(r.meta.title, 'Amazing Grace');
  assert.equal(r.meta.artist, 'John Newton');
  assert.equal(r.meta.capo, 2);
  assert.equal(r.flow, 'intro > verse 1 > chorusx2 > bridge > chorus > outro');
  assert.equal(r.k, 'G');
  const chorus = r.b.sections.find(s => s.key === 'chorus');
  assert.equal(chorus.blocks.filter(b => b.kind === 'pair').length, 2);
  assert.ok(!r.issues.length, JSON.stringify(r.issues));
});

test('ChordPro', () => {
  const r = load('chordpro.cho');
  assert.deepEqual([r.meta.title, r.meta.artist, r.meta.capo, r.meta.tempo], ['Amazing Grace', 'John Newton', 2, 80]);
  assert.equal(r.flow, 'verse 1 > chorus > bridge > chorus');
  const line = r.b.sections[0].blocks[0];
  assert.equal(line.lyric, 'Amazing grace, how sweet the sound');
  assert.deepEqual(line.chords.map(c => c.at), [1, 8, 19, 29]);
});

test('deutsches Sheet mit H und B', () => {
  const r = load('german.txt');
  assert.equal(r.german, true);
  assert.equal(r.meta.capo, 3);
  assert.equal(r.flow, 'intro > strophe 1 > refrain > strophe 2 > refrain');
  const c = chordsOf(r.b);
  assert.ok(c.includes('B7') && c.includes('Bb') && c.includes('F#') && c.includes('G#7'));
  assert.equal(r.k, 'Em');
});

test('B als deutsches B erraten', () => {
  const r = load('flatb.txt');
  assert.equal(r.germanGuessed, true);
  assert.equal(r.k, 'F');
  assert.ok(chordsOf(r.b).includes('Bb'));
});

test('ohne Überschriften, nummerierte Strophen, Leerzeilen, verlorene Abstände', () => {
  assert.equal(load('plain.txt').flow, 'strophe 1 > refrain > strophe 2 > refrain');
  const h = load('hymn.txt');
  assert.equal(h.meta.title, 'Testchoral');
  assert.equal(h.flow, 'strophe 1 > strophe 2 > refrain');
  assert.equal(h.b.sections[0].blocks[0].lyric, 'Erste Zeile singt');
  assert.equal(load('spaced.txt').b.sections[0].blocks.filter(b => b.kind === 'pair').length, 2);
  const c = load('collapsed.txt');
  assert.equal(c.issues.length, 2);
  assert.ok(c.b.sections[0].blocks[0].chords.at(-1).at > 30);
});

test('kleingeschriebene Mollakkorde', () => {
  const r = load('lower.txt');
  assert.equal(r.k, 'Am');
  assert.ok(chordsOf(r.b).includes('F#m'));
});

test('Tabs mit Akkorden und Zählzeiten', () => {
  const r = load('tab.txt');
  const tabs = r.b.sections.flatMap(s => s.blocks.filter(b => b.kind === 'tab'));
  assert.equal(tabs.length, 3);
  assert.deepEqual(tabs.map(t => t.rows.length), [6, 6, 6]);
  assert.equal(tabs[0].above.length, 2);
  assert.equal(r.meta.tuning, 'Drop D');
});

test('Textzeilen, die wie Akkorde aussehen', () => {
  const lyrics = ['Am Abend kommt die Ruhe', 'Es war einmal', 'A place to be', 'Des Nachts', 'E lucevan le stelle', 'Go', 'Halleluja', 'Oh oh oh', 'A', 'Du und ich - ja', 'He is good', 'As long as I live', 'Hey', 'Am I dreaming', 'Bed and Breakfast', 'Gebt Gott die Ehre', 'Ade', 'A B C, die Katze lief im Schnee', 'Refrain of my heart is singing'];
  for (const l of lyrics) {
    if (l === 'A') continue; // allein stehendes A ist ein Akkord
    const [t] = classify([l], {});
    assert.equal(t, 'lyrics', l);
  }
});

test('Akkordzeilen in vielen Formen', () => {
  const lines = ['G', 'Am', 'G D Em C', '| G | D/F# | Em | C |', 'G - D - Em - C', 'G-D-Em-C', '(G) (D)', 'G* D* Em', 'C  G/B  Am7  x2', 'Em7  Cadd9  Dsus4  A7sus4', 'G D Em C (4x)', 'N.C.', 'G  /  /  D  /  /', 'F#m7b5  B7(b9)  Em(maj7)', '||: G  D :||', 'G, D, Em, C', 'Bb  F/A  Gm7  Eb(add9)', 'G   D   (let it ring out)', 'C  Csus2  C  Csus4', 'A♭  E♭  F♯m'];
  for (const l of lines) assert.equal(classify([l], {})[0], 'chords', l);
});

test('Überschriften in vielen Formen', () => {
  const heads = ['[Verse 1]', '[Chorus]', 'Verse 1:', 'CHORUS', 'Refrain:', '2. Strophe', 'Strophe 2', '(Chorus)', 'Pre-Chorus', '[Guitar Solo]', 'Chorus x2', '[Chorus] (2x)', 'Bridge:', '*** Intro ***', 'Zwischenspiel', 'Verse II', 'Outro', 'Vers 3:', 'Припев:', '[Verse 1 - Tim]'];
  for (const l of heads) {
    const r = importText(`${l}\nG  D  Em\nEin Text zum Testen\n`);
    assert.equal(r.types[0], 'section', `${l} -> ${r.types[0]} ${r.text}`);
    assert.equal(r.types.filter(t => t === 'section').length, 1, l);
  }
});

test('Zurückschreiben: Akkorde über Text oder inline', () => {
  assert.deepEqual(writePair([{ at: 0, text: 'G' }, { at: 6, text: 'D/F#' }], 'Hallo Welt'), { lines: ['G     D/F#', 'Hallo Welt'], types: ['chords', 'lyrics'] });
  assert.deepEqual(writePair([{ at: 0, text: 'Gmaj7' }, { at: 2, text: 'D' }], 'Hallo'), { lines: ['[Gmaj7]Ha[D]llo'], types: ['inline'] });
});

test('Speichern und Laden ist stabil', () => {
  for (const f of ['ug.txt', 'german.txt', 'tab.txt', 'chordpro.cho', 'hymn.txt']) {
    const r = load(f);
    const again = buildSong({ text: r.text, types: r.types, german: r.german, lower: r.lower });
    assert.deepEqual(again.flow, r.b.flow);
  }
});

test('Weitere Formate aus dem Alltag', () => {
  const want = {
    songselect: ['Silent Night', 'Joseph Mohr', undefined, 'Bb', 'verse 1 > instrumental > verse 2x2'],
    labels: ['Oh Susanna', 'Stephen Foster', 3, 'C', 'intro > verse 1 > chorus > solo > verse 2 > chorusx2'],
    paren: [undefined, undefined, undefined, 'Am', 'verse'],
    germ: ['Stille Nacht', undefined, 2, 'G', 'strophe 1 > refrain > zwischenspiel > strophe 2'],
    fiss: ['Der Mond ist aufgegangen', undefined, undefined, 'F#m', 'strophe 1'],
    tabmix: ['Romance', 'Anonymous', undefined, 'Em', 'intro > verse'],
    bass: ['Bassline in G', undefined, undefined, 'G', 'main riff'],
    dropd: [undefined, undefined, undefined, 'Dm', 'riff'],
    nolabel: [undefined, undefined, undefined, 'C', 'tab'],
    trail: ['Scarborough Fair', undefined, undefined, 'Am', 'verse 1 > instrumental'],
    chordie: ['Down By The Riverside', undefined, undefined, 'G', 'strophe > chorus'],
    mobile: ['Amazing Grace', 'John Newton', 0, 'G', 'strophe 1 > zwischenteil > refrain'],
    kurz: [undefined, undefined, undefined, 'A', 'strophe 1'],
  };
  const parts = readFileSync(new URL('./fixtures/mix.txt', import.meta.url), 'utf8').split(/^=== /m).slice(1);
  assert.equal(parts.length, Object.keys(want).length);
  for (const p of parts) {
    const name = p.slice(0, p.indexOf('\n'));
    const r = importText(p.slice(name.length + 1)), b = buildSong(r);
    const flow = b.flow.map(f => f.key + (f.repeat > 1 ? `x${f.repeat}` : '')).join(' > ');
    assert.deepEqual([r.meta.title, r.meta.artist, r.meta.capo, keyLabel(analyzeKey(b, r.meta.tuning).key), flow], want[name], name);
  }
});

test('Akkordschreibweisen und Wörter, die wie Akkorde aussehen', () => {
  const en = 'Em7(b5) C/G* Gsus G5 Fmaj7#11 A7/13 Dm7-5 C2 E7#9 D6/9 CM7 C-7 CΔ Co7 C° C+ E(sus4) A(add9) C7(#9) Cm(maj7) E7b9 Bm7add11 D7sus4/A Cadd9/E C? Am* (G)';
  for (const c of en.split(' ')) assert.ok(readChordToken(c, {}), c);
  for (const c of 'Fism H7sus4 Es7 Cisdim Hm7b5 As Des/F Fis/Ais H/D# D/Fis'.split(' ')) assert.ok(readChordToken(c, { german: true }), c);
  for (const o of [{}, { german: true, lower: true }]) {
    for (const w of ['Be', 'Dad', 'Face', 'Hm hm hm', 'Es war einmal', 'Am Abend', 'Ab in den Süden', 'A man', 'Des Nachts', 'Do Re Mi']) assert.equal(classify([w], o)[0], 'lyrics', w);
  }
});

test('Nur Text ohne Akkorde', () => {
  const r = importText('Nur ein Text\n\nohne Akkorde\nmit zwei Zeilen');
  assert.ok(!r.types.includes('skip'));
  assert.equal(analyzeKey(buildSong(r)), null);
});
