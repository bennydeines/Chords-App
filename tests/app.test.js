import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { detectPitch, nearestNote, midiFreq } from '../js/core/pitch.js';

test('sw.js kennt alle Dateien (npm run stamp)', () => {
  execFileSync('node', [new URL('../scripts/stamp.mjs', import.meta.url).pathname, '--check']);
});

test('Stimmgerät erkennt alle Saiten auf wenige Cent genau', () => {
  const rate = 48000;
  for (const midi of [40, 45, 50, 55, 59, 64]) for (const cents of [-20, 0, 15]) {
    const f = midiFreq(midi) * 2 ** (cents / 1200);
    // Grundton mit kräftigen Obertönen wie bei einer Gitarrensaite
    const buf = Float32Array.from({ length: 4096 }, (_, i) => [0.5, 0.6, 0.3, 0.2].reduce((s, a, k) => s + a * Math.sin((2 * Math.PI * f * (k + 1) * i) / rate + k), 0) * 0.4);
    const got = detectPitch(buf, rate), hz = got?.freq ?? got;
    assert.ok(hz, `Saite ${midi} nicht erkannt`);
    assert.ok(Math.abs(1200 * Math.log2(hz / f)) < 4, `${f} Hz gelesen als ${hz}`);
    assert.equal(nearestNote(hz).midi, midi);
  }
});

test('Kein Regex-Lookbehind, sonst startet die App vor iPadOS 16.4 nicht', () => {
  const root = new URL('../js/', import.meta.url);
  for (const f of readdirSync(root, { recursive: true }).filter(f => f.endsWith('.js'))) assert.doesNotMatch(readFileSync(new URL(f, root), 'utf8'), /\(\?<[=!]/, f);
});
