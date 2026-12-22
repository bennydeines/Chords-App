import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTab, transposeTab, wrapTab, tabToText, parseTuning } from '../js/core/tab.js';
import { mod12 } from '../js/core/theory.js';

const PICK = `e|-------0-------0-|-------1-------1-|
B|-----1---1---1---|-----1---1---1---|
G|---0-------0-----|---2-------2-----|
D|-----------------|-3-------3-------|
A|-3-------3-------|-----------------|
E|-----------------|-----------------|`.split('\n');
const LEAD = `e|-----------------12-15b17r15-12----|
B|--12-15-12h15p12----------------15~|
G|--------------------------14/16----|
D|-----------------------------------|
A|-----------------------------------|
E|-----------------------------------|`.split('\n');
const STRUM = `e|--0---3---|
B|--1---0---|
G|--0---0---|
D|--2---0---|
A|--3---2---|
E|--x---3---|`.split('\n');

const pitches = t => parseTab(t).events.map(e => e.notes.filter(n => n.kind === 'note').map(n => n.pitch).sort((a, b) => a - b));
const again = r => pitches(tabToText(r).split('\n'));

test('unverändert bleibt unverändert', () => {
  for (const t of [PICK, LEAD, STRUM]) assert.equal(tabToText(transposeTab(t, 0)), t.join('\n'));
});

test('einzelne Töne treffen immer die richtige Tonhöhe', () => {
  for (const t of [PICK, LEAD]) for (let n = -7; n <= 7; n++) {
    const r = transposeTab(t, n);
    const a = pitches(t), b = again(r);
    assert.equal(b.length, a.length, `Anzahl bei ${n}\n${tabToText(r)}`);
    a.forEach((e, i) => e.forEach((p, k) => {
      if (!r.folded) assert.equal(b[i][k], p + n + 12 * r.octave, `${n}: Ereignis ${i}\n${tabToText(r)}`);
      else assert.equal(mod12(b[i][k] - p - n), 0);
    }));
  }
});

test('Offener C-Griff zwei Halbtöne tiefer wird B-Barré', () => {
  const r = transposeTab(STRUM, -2);
  assert.deepEqual(r.lines.map(l => l.replace(/-/g, '')[0]), ['1', '3', '3', '3', '1', 'x']);
  assert.equal(r.octave, 0);
});

test('Techniken bleiben auf einer Saite', () => {
  for (let n = -7; n <= 7; n++) {
    const text = tabToText(transposeTab(LEAD, n));
    assert.match(text, /\d+h\d+p\d+/, `${n}\n${text}`);
    assert.match(text, /\d+b\d+r\d+/, `${n}\n${text}`);
    assert.match(text, /\d+\/\d+/, `${n}\n${text}`);
    assert.match(text, /\d+~/, `${n}\n${text}`);
  }
});

test('Zufällige Tabs: richtige Töne, spielbar, Zeilen gleich lang', () => {
  let seed = 7;
  const rnd = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  for (let k = 0; k < 60; k++) {
    const rows = ['e|', 'B|', 'G|', 'D|', 'A|', 'E|'];
    const pos = rnd(8);
    for (let c = 0; c < 16; c++) {
      const col = rows.map(() => '');
      const s = rnd(6);
      col[s] = String(rnd(4) ? pos + rnd(4) : 0);
      if (!rnd(4)) col[(s + 2) % 6] = String(pos + rnd(3));
      const w = Math.max(...col.map(x => x.length));
      rows.forEach((_, i) => (rows[i] += col[i].padEnd(w, '-') + '-'));
      if (c % 8 === 7) rows.forEach((_, i) => (rows[i] += '|'));
    }
    for (const n of [-5, -3, -1, 2, 4, 6]) {
      const r = transposeTab(rows, n);
      const text = tabToText(r);
      assert.ok(r.lines.every(l => l.length === r.width), text);
      const a = pitches(rows), b = again(r);
      assert.equal(b.length, a.length, `${rows.join('\n')}\n→ ${n}\n${text}`);
      a.forEach((e, i) => {
        const want = new Set(e.map(p => mod12(p + n)));
        for (const p of b[i]) assert.ok(want.has(mod12(p)), text);
        if (!r.dropped) assert.equal(new Set(b[i].map(mod12)).size, want.size, text);
      });
      for (const e of parseTab(text.split('\n')).events) {
        const f = e.notes.map(x => x.fret).filter(Boolean);
        if (f.length) assert.ok(Math.max(...f) - Math.min(...f) <= 4 && Math.max(...f) <= 22, text);
      }
    }
  }
});

test('Stimmungen', () => {
  assert.deepEqual(parseTuning('Drop D'), [64, 59, 55, 50, 45, 38]);
  assert.deepEqual(parseTuning('D A D G A D'), [62, 57, 55, 50, 45, 38]);
  assert.deepEqual(parseTuning('Eb Ab Db Gb Bb Eb'), [63, 58, 54, 49, 44, 39]);
  const drop = ['e|-----|', 'B|-----|', 'G|-----|', 'D|-0---|', 'A|-0---|', 'D|-0---|'];
  assert.equal(parseTab(drop).open[5], 38);
  const bass = ['G|-----|', 'D|-2-0-|', 'A|-----|', 'E|-0-3-|'];
  assert.equal(parseTab(bass).open[3], 28);
});

test('Umbruch an Taktstrichen', () => {
  const parts = wrapTab(transposeTab(PICK, 0), 24);
  assert.equal(parts.length, 2);
  assert.equal(parts[0][1], 18);
});

test('Verrutschte Zeilen und halbe Bendings', () => {
  const t = ['e|--5b1/2-7---|', 'B|--------------|', 'G|------------|', 'D|------------|', 'A|------------|', 'E|------------|'];
  const p = parseTab(t);
  assert.equal(p.notes.length, 2);
  assert.match(tabToText(transposeTab(t, 2)), /7b1\/2-9/);
});
