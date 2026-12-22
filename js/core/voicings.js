// Griffbilder: bekannte offene Griffe plus Suche nach spielbaren Griffen für alles andere.
import { chordInfo, mod12, notePc } from './theory.js';

const OPEN = [40, 45, 50, 55, 59, 64]; // tief nach hoch
const BOOK = {
  'C': 'x32010', 'D': 'xx0232', 'E': '022100', 'F': '133211', 'G': '320003', 'A': 'x02220', 'B': 'x24442',
  'Cm': 'x35543', 'Dm': 'xx0231', 'Em': '022000', 'Fm': '133111', 'Gm': '355333', 'Am': 'x02210', 'Bm': 'x24432',
  'C#': 'x46664', 'Eb': 'x68886', 'F#': '244322', 'Ab': '466544', 'Bb': 'x13331',
  'C#m': 'x46654', 'Ebm': 'x68876', 'F#m': '244222', 'G#m': '466444', 'Bbm': 'x13321',
  'C7': 'x32310', 'D7': 'xx0212', 'E7': '020100', 'F7': '131211', 'G7': '320001', 'A7': 'x02020', 'B7': 'x21202', 'F#7': '242322', 'Bb7': 'x13131',
  'Cmaj7': 'x32000', 'Dmaj7': 'xx0222', 'Emaj7': '021100', 'Fmaj7': 'xx3210', 'Gmaj7': '320002', 'Amaj7': 'x02120', 'Bbmaj7': 'x13231',
  'Dm7': 'xx0211', 'Em7': '022030', 'Am7': 'x02010', 'Bm7': 'x24232', 'F#m7': '242222', 'C#m7': 'x46454', 'Gm7': '353333', 'Cm7': 'x35343', 'Fm7': '131111',
  'Cadd9': 'x32030', 'Gadd9': '3x0203', 'Dsus4': 'xx0233', 'Dsus2': 'xx0230', 'Asus4': 'x02230', 'Asus2': 'x02200', 'Esus4': '022200', 'Gsus4': '3x0013', 'A7sus4': 'x02030', 'D7sus4': 'xx0213', 'E7sus4': '020200',
  'D/F#': '200232', 'G/B': 'x20033', 'C/G': '332010', 'C/E': '032010', 'A/C#': 'x42220', 'F/C': 'x33211', 'Am/G': '302210', 'Am/C': 'x32210', 'D/A': 'x00232', 'E/G#': '4x2400', 'Em/B': 'x22000', 'G/D': 'xx0003', 'Em/G': '322000', 'C/B': 'x22010', 'G5': '3x0033', 'E5': '022xxx', 'A5': 'x022xx', 'D5': 'xx023x',
};

// Verschiebbare Formen, Zahl davor = Bund des Grundtons in der Schablone
const SHAPES = {
  '': ['6:1:133211', '5:1:x13331'], m: ['6:1:133111', '5:1:x13321'], 7: ['6:1:131211', '5:1:x13131'], m7: ['6:1:131111', '5:1:x13121'],
  maj7: ['5:1:x13231', '6:1:1x221x'], sus4: ['6:1:133311', '5:1:x13341'], sus2: ['5:1:x13311'], '7sus4': ['6:1:131311', '5:1:x13141'],
  m7b5: ['5:1:x1212x', '6:2:2x221x'], dim7: ['5:2:x2313x', '6:2:2x121x'], dim: ['5:1:x1232x'], '+': ['5:3:x3211x'], aug: ['5:3:x3211x'], 6: ['5:1:x13333'], m6: ['6:2:2x122x'],
  9: ['5:3:x32333'], m9: ['5:3:x3133x'], maj9: ['5:3:x3243x'], '6/9': ['5:3:x32233'], 69: ['5:3:x32233'], 13: ['6:1:1x123x'], '7#9': ['5:2:x2123x'], '7b9': ['5:2:x2121x'], 5: ['6:1:133xxx', '5:1:x133xx'],
};

const toFrets = s => [...s].map(c => (c === 'x' ? -1 : +c));
const cache = new Map();

export function voicings(ch) {
  const id = `${notePc(ch.root)}|${ch.qual}|${ch.bass ? notePc(ch.bass) : ''}`;
  if (cache.has(id)) return cache.get(id);
  const root = notePc(ch.root), info = chordInfo(ch.qual);
  const bass = ch.bass ? notePc(ch.bass) : root;
  const full = new Set(info.intervals.map(i => mod12(i + root)));
  if (ch.bass) full.add(bass);
  const need = new Set(full);
  const out = [];
  const norm = info.type === 'maj' && /^(?:maj|M)?$/.test(ch.qual) ? '' : ch.qual.replace(/^(?:min|mi|-)/, 'm').replace(/M7|Δ7?/, 'maj7').replace(/[()]/g, '');
  const names = [ch.root, { Db: 'C#', 'D#': 'Eb', Gb: 'F#', 'G#': 'Ab', 'A#': 'Bb' }[ch.root], { Ab: 'G#', Eb: 'D#' }[ch.root]].filter(Boolean);
  for (const n of names) {
    const b = BOOK[n + norm + (ch.bass ? '/' + ch.bass : '')];
    if (b) { out.push(toFrets(b)); break; }
  }
  if (!ch.bass) {
    const forms = [];
    for (const f of SHAPES[norm] || []) {
      const [str, at, shape] = f.split(':');
      let shift = mod12(root - (OPEN[6 - str] + +at));
      if (+at + shift > 12) shift -= 12;
      const v = toFrets(shape).map(x => (x < 0 ? x : x + shift));
      if (v.every(x => x >= -1) && v.filter(x => x >= 0).every(x => x >= 0) && !v.some((x, i) => x < 0 && shape[i] !== 'x')) forms.push(v);
    }
    forms.sort((a, b) => Math.max(...a) - Math.max(...b));
    for (const v of forms) if (!out.some(o => o.join() === v.join())) out.push(v);
  }
  // Quinte und Grundton dürfen bei großen Akkorden fehlen
  if (full.size > 4 || (full.size === 4 && ch.bass)) need.delete(mod12(root + 7));
  if (full.size > 5 && ch.bass) need.delete(root);
  const found = [];
  for (let w = 1; w <= 11; w++) {
    const opts = OPEN.map(o => {
      const list = [-1];
      if (full.has(mod12(o)) && w <= 5) list.push(0);
      for (let f = w; f <= w + 3; f++) if (full.has(mod12(o + f))) list.push(f);
      return list;
    });
    const rec = (s, acc) => {
      if (s === 6) { const c = rate(acc, need, bass, info); if (c < 99) found.push([c, acc]); return; }
      const started = acc.some(f => f >= 0);
      for (const f of opts[s]) {
        if (f < 0 && started && s < 5 && acc[s - 1] < 0) continue;
        if (f >= 0 && !started && mod12(OPEN[s] + f) !== bass) continue;
        rec(s + 1, [...acc, f]);
      }
    };
    rec(0, []);
  }
  found.sort((a, b) => a[0] - b[0]);
  for (const [, v] of found) {
    if (out.length >= 5) break;
    const lo = x => Math.min(...x.filter(f => f > 0), 99);
    if (out.some(o => o.join() === v.join() || (Math.abs(lo(o) - lo(v)) < 2 && o.filter((f, i) => f !== v[i]).length < 3))) continue;
    out.push(v);
  }
  if (cache.size > 600) cache.clear();
  cache.set(id, out);
  return out;
}

function rate(v, need, bass, info) {
  const on = v.map((f, s) => [s, f]).filter(x => x[1] >= 0);
  if (on.length < (info.type === 'power' ? 3 : 4)) return 99;
  const have = new Set(on.map(([s, f]) => mod12(OPEN[s] + f)));
  for (const n of need) if (!have.has(n)) return 99;
  const fr = on.filter(x => x[1] > 0);
  const min = Math.min(...fr.map(x => x[1])), max = Math.max(...fr.map(x => x[1]));
  if (fr.length && max - min > 3) return 99;
  const low = fr.filter(x => x[1] === min);
  let fingers = fr.length;
  if (low.length > 1) {
    const a = low[0][0], b = low[low.length - 1][0];
    if (!on.some(([s, f]) => f === 0 && s > a && s < b)) fingers = fr.length - low.length + 1;
  }
  if (fingers > 4) return 99;
  const inner = v.slice(on[0][0], on[on.length - 1][0]).filter(f => f < 0).length;
  const open = on.length - fr.length;
  return fingers * 0.5 + (max - min) * 0.4 + inner * 1.6 + (min > 1 ? (min - 1) * 0.22 : 0) - open * 0.35 - on.length * 0.35 + (open && max > 4 ? 2.2 : 0) + (open && min > 4 ? 1 : 0) + (v[5] < 0 ? 0.4 : 0);
}

/** 0 = offener Anfängergriff, höher = schwerer */
export function chordEffort(ch) {
  const v = voicings(ch)[0];
  if (!v) return 3;
  const fr = v.filter(f => f > 0), open = v.filter(f => f === 0).length;
  if (!fr.length) return 0;
  const min = Math.min(...fr), low = v.filter(f => f === min).length;
  return open >= 1 ? 0.3 + (Math.max(...fr) - min) * 0.15 + Math.max(0, fr.length - 3) * 0.2 : low > 1 ? 2.2 : 1.8;
}

export function voicingPitches(v) {
  return v.map((f, s) => (f < 0 ? null : OPEN[s] + f)).filter(p => p !== null);
}

/** Fingersatz für das Griffbild: [{string, fret, finger}], Barré als {from,to,fret} */
export function fingering(v) {
  const fr = v.map((f, s) => ({ s, f })).filter(x => x.f > 0).sort((a, b) => a.f - b.f || a.s - b.s);
  if (!fr.length) return { dots: [], barre: null };
  const min = fr[0].f;
  const low = fr.filter(x => x.f === min);
  let barre = null;
  if (fr.length > 4 || (low.length > 1 && fr.length > 3 && low[low.length - 1].s - low[0].s > 2)) {
    const a = low[0].s, b = low[low.length - 1].s;
    if (low.length > 1 && !v.slice(a, b + 1).includes(0)) barre = { from: a, to: b, fret: min };
  }
  let finger = 1;
  const dots = fr.map(x => ({ string: x.s, fret: x.f, finger: barre && x.f === min ? 1 : barre ? ++finger : finger++ }));
  return { dots, barre };
}
