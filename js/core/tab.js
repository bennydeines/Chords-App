// Tabs lesen und transponieren.
// Beim Transponieren wird nicht nur jeder Bund verschoben: Jeder Ton wird in seine
// neue Tonhöhe umgerechnet und dann auf dem Griffbrett neu gesucht. Eine Strahlsuche
// (beam search) wählt den Weg, den eine Greifhand gut spielen kann: kleine Spannweite,
// wenig Lagenwechsel, höchstens vier Finger, Slides/Hammer-ons/Bendings auf einer
// Saite, Zerlegungen auf verschiedenen Saiten.

import { mod12, notePc } from './theory.js';

const GUITAR = [64, 59, 55, 50, 45, 40];
const TUNINGS = { 4: [43, 38, 33, 28], 5: [43, 38, 33, 28, 23], 6: GUITAR, 7: [...GUITAR, 35], 8: [...GUITAR, 35, 30] };
const UKULELE = [69, 64, 60, 67];
const MAX_FRET = 22;
const HARMONIC = { 12: 12, 7: 19, 19: 19, 5: 24, 24: 24, 4: 28, 9: 28, 16: 28, 3: 31 };

const labelPc = l => {
  const m = /^([A-Ha-h])(#|b|♯|♭|is|es|s)?/.exec(l || '');
  if (!m) return null;
  const acc = /#|♯|is/.test(m[2] || '') ? '#' : m[2] ? 'b' : '';
  return notePc((m[1].toUpperCase() === 'H' ? 'B' : m[1].toUpperCase()) + acc);
};
const nearest = (pc, ref) => {
  const d = mod12(pc - ref);
  return ref + (d > 6 ? d - 12 : d);
};

export function parseTuning(text, count = 6) {
  if (!text) return null;
  const std = TUNINGS[count] || GUITAR;
  const t = text.trim();
  const drop = /drop(?:ped)?\s*([A-G][#b]?)/i.exec(t);
  if (drop && count === 6) {
    const low = nearest(labelPc(drop[1]), std[5] - 2);
    const shift = low - (std[5] - 2);
    return std.map((p, i) => (i === 5 ? low : p + shift));
  }
  const notes = t.match(/[A-Ha-h](?:#|b|♯|♭|is|es)?/g);
  if (notes && notes.length === count && t.replace(/[A-Ha-h#b♯♭\s,\-–]|is|es/g, '').length === 0) {
    return notes.reverse().map((n, i) => nearest(labelPc(n), std[i]));
  }
  return null;
}

/** Offene Saiten (oben nach unten). Gleichmäßig tiefer gestimmt zählt als Standard. */
function openStrings(labels, count, tuningText) {
  const std = TUNINGS[count] || Array.from({ length: count }, (_, i) => GUITAR[i] ?? 40 - 5 * (i - 5));
  const pcs = labels.map(labelPc);
  let open = std;
  if (pcs.every(p => p !== null)) {
    if (count === 4 && pcs.join() === '9,4,0,7') return UKULELE;
    const rev = [...std].reverse();
    if (count === 6 && pcs[0] === 4 && pcs[1] === 9 && pcs[2] === 2) return rev;
    open = pcs.map((p, i) => nearest(p, std[i]));
  }
  if (open.every((p, i) => p === std[i])) open = parseTuning(tuningText, count) || open;
  const d = open[0] - std[0];
  return open.every((p, i) => p - std[i] === d) ? std : open;
}

// ---------- Lesen ----------

const ROW = /^(\s*)([A-Ha-h](?:#|b|♯|♭|is|es)?\d?(?=\s*[|:\-\])[]))?(\s*[|:\])[]{0,1}\s*)(.*)$/;

function splitRow(text) {
  const t = text.replace(/[–—]/g, '-').replace(/\s+$/, '');
  const m = ROW.exec(t);
  let body = m[4], tail = '';
  const end = /\|([^-|]+)$/.exec(body);
  if (end && !/^\s*[:*.\d]*$/.test(end[1])) { tail = end[1]; body = body.slice(0, -tail.length); }
  else if (end && /^\s*[([]?\s*(?:[x×]\s*\d+|\d+\s*[x×])/i.test(end[1])) { tail = end[1]; body = body.slice(0, -tail.length); }
  else {
    const rep = /(\s+[([]?(?:[x×]\s?\d+|\d+\s?[x×])[)\]]?)$/i.exec(body);
    if (rep) { tail = rep[1]; body = body.slice(0, -tail.length); }
  }
  return { label: m[2] || '', start: m[1].length + (m[2] || '').length + m[3].length, body: body.replace(/[ =](?=.*\S)/g, c => (c === ' ' ? '-' : c)), tail };
}

export function parseTab(texts, tuningText) {
  const rows = texts.map(splitRow);
  // Takte angleichen, falls Zeilen um ein Zeichen verrutscht sind
  const bars = rows.map(r => r.body.split('|'));
  if (bars.every(b => b.length === bars[0].length) && bars[0].length > 1) {
    const w = bars[0].map((_, k) => Math.max(...bars.map(b => b[k].length)));
    rows.forEach((r, i) => (r.body = bars[i].map((b, k) => (k === w.length - 1 && w[k] === 0 ? '' : b.padEnd(w[k], '-'))).join('|')));
  }
  const width = Math.max(...rows.map(r => r.body.length));
  rows.forEach(r => (r.body = r.body.padEnd(width, r.body.endsWith('|') ? ' ' : '-')));
  const count = rows.length;
  const barCols = new Set();
  for (let c = 0; c < width; c++) if (rows.filter(r => r.body[c] === '|').length > count / 2) barCols.add(c);

  const notes = [], symbols = [];
  rows.forEach((r, s) => {
    const b = r.body;
    let prev = null, link = null, pendingPre = [];
    for (let c = 0; c < width; ) {
      const ch = b[c];
      if (ch === '-' || ch === ' ') { c++; if (pendingPre.length && ch === '-') pendingPre = flush(pendingPre, prev); continue; }
      if (ch === '|') { if (!barCols.has(c)) symbols.push({ s, col: c, ch, owner: null }); c++; continue; }
      if (/\d/.test(ch)) {
        let run = /^\d+/.exec(b.slice(c))[0];
        const parts = run.length === 2 && +run <= 24 ? [run] : run.length === 1 ? [run] : [...run];
        for (const p of parts) {
          const n = { s, col: c, len: p.length, fret: +p, kind: 'note', link: null, via: '' };
          if (prev && link && c - prev.col <= 14) { n.link = prev; n.via = link.ch; }
          pendingPre.forEach(x => { x.owner = n; });
          pendingPre = [];
          notes.push(n);
          prev = n; link = null;
          c += p.length;
        }
        continue;
      }
      if (/[xX]/.test(ch)) {
        const n = { s, col: c, len: 1, fret: 0, kind: 'dead', text: ch, link: null };
        pendingPre.forEach(x => { x.owner = n; }); pendingPre = [];
        notes.push(n); prev = n; link = null; c++;
        continue;
      }
      if (/[bB^]/.test(ch) && prev && prev.kind === 'note') {
        const amt = /^[bB^]\(?(1\/2|1\/4|3\/4|½|¼|full|f(?:ul)?|1½)\)?/i.exec(b.slice(c)) || (() => {
          const d = /^[bB^]\(?(\d+)\)?/.exec(b.slice(c));
          return d && +d[1] <= prev.fret ? d : null;
        })();
        if (amt) {
          [...amt[0]].forEach((x, k) => symbols.push({ s, col: c + k, ch: x, owner: prev }));
          c += amt[0].length;
          continue;
        }
      }
      const sym = { s, col: c, ch, owner: null };
      symbols.push(sym);
      if (/[hHpPbBrR/\\sStT^]/.test(ch)) { sym.owner = prev; link = sym; if (!prev || c - prev.col > 14) { pendingPre.push(sym); } sym.link = true; }
      else if (/[(<[{]/.test(ch)) pendingPre.push(sym);
      else if (/[)>\]}~*v=]/.test(ch) && prev && c - prev.col < 24) sym.owner = prev;
      c++;
    }
    flush(pendingPre, prev);
  });
  function flush(list, prev) { list.forEach(x => { if (!x.owner && x.link) x.owner = prev; }); return []; }
  // Wiederholungspunkte und Zeichen direkt am Taktstrich gehören zur Saite, nicht zum Ton
  for (const x of symbols) if (/[:*o.]/.test(x.ch) && (barCols.has(x.col - 1) || barCols.has(x.col + 1))) x.owner = null;
  // Flageolett
  for (const n of notes) n.harm = n.kind === 'note' && HARMONIC[n.fret] !== undefined && symbols.some(x => x.s === n.s && x.ch === '<' && x.col === n.col - 1);

  const open = openStrings(rows.map(r => r.label), count, tuningText);
  notes.sort((a, b) => a.col - b.col || a.s - b.s);
  const events = [];
  for (const n of notes) {
    const e = events[events.length - 1];
    if (e && n.col < e.end) { e.notes.push(n); e.end = Math.max(e.end, n.col + n.len); }
    else events.push({ start: n.col, end: n.col + n.len, notes: [n] });
  }
  const barList = [...barCols];
  for (const e of events) e.bar = barList.filter(c => c < e.start).length;
  for (const n of notes) n.pitch = open[n.s] + (n.harm ? HARMONIC[n.fret] : n.fret);
  return { rows, width, barCols, notes, symbols, events, open };
}

export function tabPitches(texts, tuning) {
  if (texts.length < 3) return [];
  return parseTab(texts, tuning).notes.filter(n => n.kind === 'note' && !/[bB^]/.test(n.via)).map(n => n.pitch);
}

// ---------- Greifhand ----------

function fingers(frets) {
  // frets: Array [Saite, Bund] gegriffener Töne. Barré auf dem tiefsten Bund zählt als ein Finger.
  if (!frets.length) return 0;
  const min = Math.min(...frets.map(f => f[1]));
  const low = frets.filter(f => f[1] === min).length;
  return frets.length - low + 1;
}

function shapeCost(pos, event, parallel) {
  const fr = pos.filter((p, i) => p && p[1] > 0 && !isBendTarget(event.notes[i]));
  const all = pos.filter(Boolean);
  let cost = 0;
  if (fr.length) {
    const fs = fr.map(p => p[1]);
    const min = Math.min(...fs), max = Math.max(...fs), span = max - min;
    if (span > 4 && !parallel) return Infinity;
    cost += span <= 2 ? 0 : span === 3 ? 0.25 : span === 4 ? (min >= 5 ? 0.7 : 1.4) : 3;
    const need = fingers(fr);
    if (need > 4) { if (!parallel) return Infinity; cost += 3; }
    // Barré ist unmöglich, wenn dazwischen eine Leersaite klingen soll
    const low = fr.filter(p => p[1] === min);
    if (low.length > 1 && fr.length > 3) {
      const a = Math.min(...low.map(p => p[0])), b = Math.max(...low.map(p => p[0]));
      if (all.some(p => p[1] === 0 && p[0] > a && p[0] < b)) { if (fr.length > 4) return Infinity; cost += 0.3; }
    }
    cost += Math.max(0, max - 9) * 0.06 + Math.max(0, max - 15) * 0.3;
    if (all.some(p => p[1] === 0) && min > 7) cost += 0.4;
  }
  if (all.length >= 3) {
    const ss = all.map(p => p[0]);
    cost += (Math.max(...ss) - Math.min(...ss) + 1 - all.length) * 0.2;
  }
  return cost;
}

const isBendTarget = n => /[bB^]/.test(n?.via || '');

function placements(event, targets, open, semis) {
  const list = [];
  const idx = event.notes.map((n, i) => i).filter(i => event.notes[i].kind === 'note' && targets[i] !== null);
  const pos = new Array(event.notes.length).fill(null);
  const rec = k => {
    if (k === idx.length) {
      const parallel = idx.every(i => pos[i][0] === event.notes[i].s && pos[i][1] === event.notes[i].fret + semis);
      let cost = shapeCost(pos, event, parallel);
      if (cost === Infinity) return;
      for (const i of idx) cost += Math.abs(pos[i][0] - event.notes[i].s) * 0.22;
      const fr = idx.filter(i => pos[i][1] > 0 && !isBendTarget(event.notes[i])).map(i => pos[i][1]);
      const lo = fr.length ? Math.max(1, Math.max(...fr) - 3) : 0;
      const hi = fr.length ? Math.max(lo, Math.min(...fr)) : 0;
      list.push({ pos: pos.slice(), cost, lo, hi });
      return;
    }
    const i = idx[k];
    for (let s = 0; s < open.length; s++) {
      const f = targets[i] - open[s];
      if (f < 0 || f > MAX_FRET || idx.slice(0, k).some(j => pos[j][0] === s)) continue;
      pos[i] = [s, f];
      rec(k + 1);
    }
    pos[i] = null;
  };
  rec(0);
  if (idx.length >= 4) list.push(...revoice(event, idx, targets, open));
  list.sort((a, b) => a.cost - b.cost);
  return list.slice(0, 40);
}

/**
 * Geschlagene Akkorde: Ist die exakte Lage nicht greifbar (z. B. C-Griff zwei Halbtöne
 * tiefer), wird derselbe Akkord mit gleichem Basston neu gegriffen, etwa als Barré.
 */
function revoice(event, idx, targets, open) {
  if (event.notes.some(n => n.link || n.harm)) return [];
  const want = idx.map(i => targets[i]).sort((a, b) => a - b);
  const pcs = new Set(want.map(mod12));
  const out = [], seen = new Set();
  const order = idx.slice().sort((a, b) => event.notes[a].s - event.notes[b].s);
  const down = open[0] > open[open.length - 1];
  const strings = open.map((_, i) => (down ? open.length - 1 - i : i)); // tief nach hoch
  for (let w = 1; w <= 12; w++) {
    for (let b = 0; b < strings.length - 2; b++) {
      const bf = want[0] - open[strings[b]];
      if (bf !== 0 && (bf < w || bf > w + 3)) continue;
      const rec = (k, acc) => {
        if (acc.length >= Math.max(4, idx.length - 1) && [...pcs].every(p => acc.some(([s, f]) => mod12(open[s] + f) === p))) {
          const id = acc.map(a => a.join('.')).join('|');
          if (!seen.has(id)) {
            seen.add(id);
            const pos = event.notes.map(() => null);
            const sorted = acc.slice().sort((x, y) => x[0] - y[0]);
            sorted.forEach((p, i) => { if (order[i] !== undefined) pos[order[i]] = p; else pos.push(p); });
            const base = shapeCost(pos, event, false);
            if (base !== Infinity) {
              const top = Math.max(...acc.map(([s, f]) => open[s] + f));
              const fr = acc.filter(p => p[1] > 0).map(p => p[1]);
              const lo = fr.length ? Math.max(1, Math.max(...fr) - 3) : 0;
              out.push({
                pos, lo, hi: fr.length ? Math.max(lo, Math.min(...fr)) : 0,
                cost: base + 0.8 + (top !== want[want.length - 1] ? 0.3 : 0) + Math.abs(acc.length - idx.length) * 0.15,
              });
            }
          }
        }
        if (k >= strings.length || acc.length > idx.length) return;
        const s = strings[k];
        for (let f = w - 1; f <= w + 3; f++) {
          const fret = f === w - 1 ? 0 : f;
          const p = open[s] + fret;
          if (p <= want[0] || !pcs.has(mod12(p)) || (w > 5 && fret === 0)) continue;
          rec(k + 1, [...acc, [s, fret]]);
        }
      };
      rec(b + 1, [[strings[b], bf]]);
    }
  }
  return out;
}

function solve(tab, semis) {
  const { events, open } = tab;
  const lowest = Math.min(...open), highest = Math.max(...open) + MAX_FRET;
  const used = new Set(tab.notes.map(n => n.s)).size;
  let folded = 0, dropped = 0, base = 0;
  const targets = events.map(e => {
    const t = e.notes.map(n => {
      if (n.kind !== 'note') return null;
      let p = n.pitch + semis;
      let f = 0;
      while (p < lowest) { p += 12; f++; }
      while (p > highest) { p -= 12; f++; }
      if (f) { folded++; base += used >= 4 ? 0.9 : 2.2; }
      return p;
    });
    t.forEach((p, i) => { if (p !== null && t.indexOf(p) < i) { t[i] = null; dropped++; base += 0.5; } });
    return t;
  });
  let beam = [{ cost: base, lo: 0, hi: 0, last: null, prev: null, at: null, strings: {} }];
  events.forEach((e, ei) => {
    let cands = placements(e, targets[ei], open, semis);
    while (!cands.length) {
      // unspielbar: Ton weglassen, der am weitesten innen liegt
      const live = targets[ei].map((p, i) => [p, i]).filter(x => x[0] !== null).sort((a, b) => a[0] - b[0]);
      if (!live.length) break;
      targets[ei][live[Math.floor((live.length - 1) / 2)][1]] = null;
      dropped++;
      cands = placements(e, targets[ei], open, semis);
    }
    if (!cands.length) cands = [{ pos: e.notes.map(() => null), cost: 0, lo: 0, hi: 0 }];
    const next = new Map();
    for (const h of beam) {
      for (const c of cands) {
        let cost = h.cost + c.cost, lo = h.lo, hi = h.hi;
        if (c.lo) {
          if (!h.lo) { lo = c.lo; hi = c.hi; cost += 0.02 * c.lo; }
          else {
            const a = Math.max(h.lo, c.lo), b = Math.min(h.hi, c.hi);
            if (a <= b) { lo = a; hi = b; }
            else { cost += e.bar !== events[ei - 1]?.bar ? 0.2 + 0.12 * (a - b) : 0.45 + 0.3 * (a - b); lo = c.lo; hi = c.hi; }
          }
        }
        const strings = { ...h.strings };
        for (let i = 0; i < e.notes.length; i++) {
          const n = e.notes[i], p = c.pos[i];
          if (!p) continue;
          if (n.link && n.link.kind === 'note') {
            const s = h.strings[n.link.col * 10 + n.link.s];
            if (s && s[0] !== p[0]) cost += 8;
            if (/[bB^]/.test(n.via) && s && s[1] === 0) cost += 6;
            if (/[/\\sS]/.test(n.via) && (p[1] === 0 || (s && s[1] === 0)) && n.fret && n.link.fret) cost += 3;
          } else if (h.last) {
            // Zerlegung: vorher verschiedene Saiten, jetzt dieselbe
            for (const [q, m] of h.last) if (q[0] === p[0] && m.s !== n.s && q[1] !== p[1]) cost += 0.7;
          }
          strings[n.col * 10 + n.s] = p;
        }
        const last = c.pos.map((p, i) => p && e.notes[i] && [p, e.notes[i]]).filter(Boolean);
        const k = c.pos.map(p => (p ? p.join('.') : '_')).join('|') + '/' + lo + '/' + hi;
        const old = next.get(k);
        if (!old || old.cost > cost) next.set(k, { cost, lo, hi, last, prev: h, at: c.pos, strings });
      }
    }
    beam = [...next.values()].sort((a, b) => a.cost - b.cost).slice(0, 48);
    // nur Saiten merken, die spätere Verbindungen brauchen
    const need = new Set(events.slice(ei + 1, ei + 12).flatMap(x => x.notes.filter(n => n.link).map(n => n.link.col * 10 + n.link.s)));
    for (const h of beam) h.strings = Object.fromEntries(Object.entries(h.strings).filter(([k]) => need.has(+k)));
  });
  let h = beam[0];
  const out = new Array(events.length);
  for (let i = events.length - 1; i >= 0; i--) { out[i] = h.at; h = h.prev; }
  return { cost: beam[0].cost, at: out, folded, dropped };
}

// ---------- Ausgabe ----------

function layout(tab, at, semis, extra) {
  const { rows, width, barCols, notes, symbols, events } = tab;
  const place = new Map();
  events.forEach((e, i) => {
    const taken = new Set((at ? at[i] : []).filter(Boolean).map(p => p[0]));
    e.notes.forEach((n, k) => {
      if (n.kind === 'dead') {
        let s = n.s;
        if (at && taken.has(s)) s = [1, -1, 2, -2].map(d => n.s + d).find(x => x >= 0 && x < rows.length && !taken.has(x)) ?? -1;
        if (s >= 0) { taken.add(s); place.set(n, { s, text: n.text }); }
      } else if (!at) place.set(n, { s: n.s, text: String(n.fret) });
      else if (at[i][k]) place.set(n, { s: at[i][k][0], text: String(at[i][k][1]) });
    });
  });
  const lost = n => at && n.harm;
  const map = new Array(width + 1);
  const cells = [];
  const lastEnd = new Array(rows.length).fill(-1);
  let pos = 0;
  const startAt = new Map(events.map(e => [e.start, e]));
  for (let c = 0; c < width; ) {
    const e = startAt.get(c);
    if (!e) { map[c++] = pos++; continue; }
    const put = e.notes.filter(n => place.has(n)).map(n => {
      const p = place.get(n);
      const pushed = !at || symbols.some(x => x.s === n.s && x.col >= e.start && x.col < n.col);
      return { n, s: p.s, text: p.text, off: pushed ? n.col - e.start : 0 };
    });
    if (at) for (const p of at[events.indexOf(e)].slice(e.notes.length)) if (p) put.push({ n: e.notes[0], s: p[0], text: String(p[1]), off: 0 });
    if (put.some(p => lastEnd[p.s] === pos + p.off && !(p.n.col > 0 && !at))) pos++;
    const len = at ? Math.max(1, ...put.map(p => p.off + p.text.length)) : e.end - e.start;
    if (at) for (const p of put) if (!p.off && p.text.length < len && symbols.some(x => x.link && x.owner === p.n && x.col === p.n.col + p.n.len)) p.off = len - p.text.length;
    for (let k = 0; k < e.end - e.start; k++) map[c + k] = pos + Math.min(k, len - 1);
    for (const p of put) { cells.push([p.s, pos + p.off, p.text]); lastEnd[p.s] = pos + p.off + p.text.length; }
    pos += len;
    c = e.end;
  }
  map[width] = pos;
  const grid = rows.map(r => new Array(pos).fill('-'));
  for (const c of barCols) rows.forEach((_, s) => (grid[s][map[c]] = '|'));
  for (const [s, c, text] of cells) [...text].forEach((ch, k) => (grid[s][c + k] = ch));
  for (const x of symbols) {
    if (x.owner && (!place.has(x.owner) || (lost(x.owner) && /[<>]/.test(x.ch)))) continue;
    const s = x.owner ? place.get(x.owner).s : x.s;
    if (grid[s][map[x.col]] === '-') grid[s][map[x.col]] = x.ch;
  }
  // Auffüllung am Zeilenende nicht als Saite zeichnen
  const start = Math.max(...rows.map(r => r.start));
  const labels = rows.map(r => r.label);
  const lines = grid.map(g => g.join(''));
  const col = raw => {
    const c = raw - rows[0].start;
    if (c < 0) return Math.max(0, c + 0);
    return c >= width ? pos + (c - width) : map[c];
  };
  return { labels, lines, tails: rows.map(r => r.tail), bars: [...barCols].map(c => map[c]).sort((a, b) => a - b), width: pos, col, start, ...extra };
}

const cache = new Map();

/**
 * Transponiert einen Tab-Block.
 * @returns {{labels, lines, tails, bars, width, col:(raw:number)=>number, octave:number, folded:number, dropped:number, effort:number, harmonics:number}}
 */
export function transposeTab(texts, semis, tuning) {
  const id = `${semis}|${tuning || ''}|${texts.join('\n')}`;
  if (cache.has(id)) return cache.get(id);
  const tab = parseTab(texts, tuning);
  let res;
  if (!semis || !tab.events.length) res = layout(tab, null, 0, { octave: 0, folded: 0, dropped: 0, effort: 0, harmonics: 0 });
  else {
    const n = tab.events.length;
    const tries = [[semis, 0], [semis + 12, 1], [semis - 12, -1]].map(([st, octave]) => {
      const r = solve(tab, st);
      return { ...r, octave, st };
    });
    // Oktave nur wechseln, wenn Töne sonst unter die tiefste Saite fallen oder über den Hals hinausgehen
    const [home] = tries;
    const forced = home.folded || home.dropped || Math.max(...tab.notes.map(x => (x.kind === 'note' ? x.fret + semis : 0))) > 19;
    for (const t of tries) t.total = t.cost + t.dropped * 1.2 + Math.abs(t.octave) * (forced ? 0.42 : 2) * n;
    tries.sort((a, b) => a.total - b.total);
    const best = tries[0];
    const orig = solve(tab, 0);
    res = layout(tab, best.at, semis, {
      octave: best.octave, folded: best.folded, dropped: best.dropped,
      effort: (best.cost - orig.cost) / n, harmonics: tab.notes.filter(x => x.harm).length,
    });
  }
  if (cache.size > 400) cache.clear();
  cache.set(id, res);
  return res;
}

/** Bricht einen Tab an Taktstrichen um, damit er in `cols` Zeichen passt. */
export function wrapTab(res, cols) {
  if (res.width <= cols) return [[0, res.width]];
  const out = [];
  let from = 0;
  while (res.width - from > cols) {
    const limit = from + cols;
    const bar = res.bars.filter(b => b > from + cols * 0.3 && b < limit).pop();
    let cut = bar !== undefined ? bar + 1 : 0;
    if (!cut) {
      // kein Taktstrich: an einer Stelle trennen, an der keine Saite etwas spielt
      for (cut = limit; cut > from + cols * 0.5; cut--) if (res.lines.every(l => l[cut] === '-' && l[cut - 1] === '-')) break;
    }
    out.push([from, cut]);
    from = cut;
  }
  if (from < res.width) out.push([from, res.width]);
  return out;
}

export function tabToText(res, above = []) {
  const w = Math.max(...res.labels.map(l => l.length));
  return [...above, ...res.lines.map((l, i) => `${res.labels[i].padEnd(w)}|${l}${res.tails[i]}`)].join('\n');
}
