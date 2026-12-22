import test from 'node:test';
import assert from 'node:assert/strict';
import { parseChord, chordInfo, transposeChord, chordText, detectKey, keyLabel, parseKey, mod12, notePc } from '../js/core/theory.js';
import { voicings } from '../js/core/voicings.js';

const c = (s, o) => parseChord(s, o);
const tr = (s, n, key) => chordText(transposeChord(c(s), n, parseKey(key)));

test('Akkorde werden erkannt', () => {
  for (const s of ['C', 'Am', 'F#m7', 'Bbmaj7', 'Esus4', 'Asus2', 'Cadd9', 'G/B', 'D/F#', 'C6/9', 'F#m7b5', 'E7#9', 'Dm7/G', 'A7sus4', 'Gm(maj7)', 'Co7', 'B°', 'D5', 'Eb', 'Abmaj7', 'E(add9)', 'G7(b9)', 'Fmaj7#11', 'Bbm7/Ab', 'C#dim7', 'G+', 'A-7', 'D7+', 'Gsus', 'F2']) assert.ok(c(s), s);
});

test('Wörter sind keine Akkorde', () => {
  for (const s of ['Das', 'Go', 'Emma', 'Baby', 'Bus', 'Add', 'Dim', 'Gees', 'Abend', 'Hello', 'Eis', 'Ad', 'Bad', 'Desus', 'Can', 'Am.Ende', 'Halle', 'Dadd', 'Gott']) {
    if (s === 'Eis') continue; // Eis = E# ist ein echter Ton
    assert.equal(c(s), null, s);
  }
});

test('deutsche Schreibweise', () => {
  assert.equal(chordText(c('H7')), 'B7');
  assert.equal(chordText(c('B', { german: true })), 'Bb');
  assert.equal(chordText(c('B')), 'B');
  assert.equal(chordText(c('Fis')), 'F#');
  assert.equal(chordText(c('Es')), 'Eb');
  assert.equal(chordText(c('Esus4')), 'Esus4');
  assert.equal(chordText(c('Asus2')), 'Asus2');
  assert.equal(chordText(c('As7')), 'Ab7');
  assert.equal(chordText(c('a', { lower: true })), 'Am');
  assert.equal(chordText(c('fis', { lower: true })), 'F#m');
  assert.equal(chordText(c('Bbm7'), { german: true }), 'Bm7');
  assert.equal(chordText(c('B'), { german: true }), 'H');
});

test('Transponieren mit passender Schreibweise', () => {
  assert.equal(tr('G', 1, 'Ab'), 'Ab');
  assert.equal(tr('D/F#', 3, 'Bb'), 'F/A');
  assert.equal(tr('C', 4, 'E'), 'E');
  assert.equal(tr('F', 2, 'A'), 'G');
  assert.equal(tr('E/G#', -2, 'D'), 'D/F#');
  assert.equal(tr('A/C#', -4, 'F'), 'F/A');
  assert.equal(tr('Bb', 2, 'D'), 'C');
  assert.equal(tr('F', -1, 'B'), 'E');
  assert.equal(tr('C#dim7', 2, 'D'), 'D#dim7');
  assert.equal(tr('Am7/G', 2, 'A'), 'Bm7/A');
});

test('Hin und zurück ergibt dieselben Töne', () => {
  for (const s of ['F#m7b5', 'Bb/D', 'Ebmaj7', 'G#m', 'C/Bb']) for (let n = -11; n < 12; n++) {
    const a = transposeChord(c(s), n, { pc: mod12(n), minor: false });
    const b = transposeChord(a, -n, { pc: 0, minor: false });
    assert.equal(notePc(b.root), notePc(c(s).root));
    if (b.bass) assert.equal(notePc(b.bass), notePc(c(s).bass));
    assert.equal(b.qual, c(s).qual);
  }
});

test('Tonart', () => {
  const cases = {
    'G D Em C': 'G', 'Am F C G Am': 'Am', 'C G Am F': 'C', 'E7 A7 E7 B7 A7 E7': 'E', 'Dm7 G7 Cmaj7': 'C', 'D C G D': 'D',
    'Am C D F Am E Am': 'Am', 'F Bb C Dm F': 'F', 'Bm G D A Bm': 'Bm', 'E A B C#m': 'E', 'Am D7 G C': 'G', 'Gb Db Ebm Cb Gb': 'Gb', 'Em D C B7 Em': 'Em',
    'Cm Ab Eb Bb Cm': 'Cm', 'Bbm Gb Ab Bbm': 'Bbm', 'A E F#m D A': 'A', 'G5 C5 D5 G5': 'G',
  };
  for (const [s, k] of Object.entries(cases)) assert.equal(keyLabel(detectKey([s.split(' ').map(x => c(x))]).key), k, s);
});

test('Griffbilder enthalten die richtigen Töne', () => {
  const open = [40, 45, 50, 55, 59, 64];
  const quals = ['', 'm', '7', 'm7', 'maj7', 'sus4', 'sus2', 'add9', 'dim', 'dim7', 'm7b5', '6', 'm6', '9', 'm9', 'maj9', '13', '7#9', '7b9', '5', 'aug', '7sus4', '6/9'];
  for (const r of ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']) for (const q of quals) {
    const list = voicings(c(r + q));
    assert.ok(list.length, r + q);
    const ok = new Set(chordInfo(q).intervals.map(i => mod12(i + notePc(r))));
    for (const v of list) {
      const notes = v.map((f, s) => (f < 0 ? null : mod12(open[s] + f))).filter(x => x !== null);
      assert.ok(notes.every(n => ok.has(n)), `${r}${q}: ${v}`);
      assert.equal(notes[0], notePc(r), `Basston ${r}${q}: ${v}`);
    }
  }
});
