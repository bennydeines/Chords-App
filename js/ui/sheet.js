// Zeichnet ein Lied. Wird für Bühne, Vorschau und Druck benutzt.
import { h } from './dom.js';
import { display } from '../model.js';
import { tokenizeChords } from '../core/parser.js';
import { transposeTab, wrapTab } from '../core/tab.js';

const LETTER = 0.5, CHORD = 0.64; // mittlere Breiten in em, zum Abschätzen von Überlappungen

function chordEl(tok, view, opts) {
  if (!tok.ch) return h('b.c.mut', {}, tok.text);
  const d = display(tok.ch, view, opts);
  const text = (tok.pre || '').replace(/[*'"]/g, '') + d.text + (tok.post || '').replace(/[,;:.*'"]/g, '');
  const el = opts.tap ? h('button.c', { type: 'button' }, text) : h('b.c', {}, text);
  el._chord = d.ch;
  el._tok = tok;
  return el;
}

export function pairLine(block, view, opts) {
  const line = h('div.ln.pair');
  const list = [...block.chords].sort((a, b) => a.at - b.at);
  const lyric = block.lyric;
  const end = Math.max(lyric.length, ...list.map(c => c.at));
  const text = lyric.padEnd(end + (list.some(c => c.at >= lyric.length) ? 1 : 0));
  const els = list.map(c => chordEl(c, view, opts));
  // Platz bis zum nächsten Akkord: reicht er, darf der Akkord überstehen
  const loose = list.map((c, i) => {
    const next = i + 1 < list.length ? list[i + 1].at : Infinity;
    const room = lyric.slice(c.at, next === Infinity ? undefined : next).length * LETTER;
    return next === Infinity ? true : room >= els[i].textContent.length * CHORD + 0.5;
  });
  let k = 0;
  const syll = (from, to, ci) => {
    const s = h('span.s', { data: { at: from } }, ci >= 0 && els[ci], h('span.t', {}, text.slice(from, to) || '\u00a0'));
    if (ci >= 0) s.classList.add(loose[ci] ? 'loose' : 'tight');
    return s;
  };
  for (const m of text.matchAll(/\s+|\S+/g)) {
    const a = m.index, b = a + m[0].length;
    const inside = [];
    while (k < list.length && list[k].at < b) inside.push(k++);
    if (/^\s/.test(m[0])) {
      line.append(' ');
      for (const ci of inside) {
        const s = h('span.s.tight', { data: { at: list[ci].at } }, els[ci], h('span.t', {}, '\u00a0'));
        line.append(h('span.w', {}, s), ' ');
      }
      continue;
    }
    const w = h('span.w');
    let pos = a;
    if (!inside.length || list[inside[0]].at > a) {
      const to = inside.length ? list[inside[0]].at : b;
      w.append(syll(a, to, -1));
      pos = to;
    }
    inside.forEach((ci, i) => {
      const to = i + 1 < inside.length ? list[inside[i + 1]].at : b;
      w.append(syll(pos, Math.max(pos, to), ci));
      pos = to;
    });
    line.append(w);
  }
  return line;
}

function tabBlock(block, view, song, opts) {
  const r = transposeTab(block.rows.map(x => x.text), view.semis, song.tuning);
  const lw = Math.max(0, ...r.labels.map(l => l.length)) + 1;
  const box = h('div.tab');
  const parts = wrapTab(r, Math.max(24, (opts.tabCols || 90) - lw - 1));
  const overlay = (rows, from, to) => rows.map(a => {
    const line = h('div.tl.an');
    let any = false;
    const put = (col, text, el) => {
      const at = lw + col - from, len = line.textContent.length;
      line.append(' '.repeat(at > len ? at - len : len ? 1 : 0), el || text);
      any = true;
    };
    const items = a.type === 'chords'
      ? tokenizeChords(a.text, { german: song.german, lower: song.lower }).map(t => [r.col(t.col), t])
      : [...a.text.matchAll(/\S+/g)].map(m => [r.col(m.index), { text: m[0] }]);
    for (const [col, t] of items) if (col >= from && col < to) put(col, t.text, t.ch ? chordEl(t, view, opts) : null);
    return any ? line : null;
  }).filter(Boolean);
  for (const [from, to] of parts) {
    const sys = h('div.sys');
    sys.append(...overlay(block.above, from, to));
    r.lines.forEach((l, i) => {
      const row = h('div.tl', {}, h('span.lb', {}, (r.labels[i] || '').padEnd(lw - 1) + '|'));
      for (const m of l.slice(from, to).matchAll(/\d+|[^\d]+/g)) row.append(/\d/.test(m[0]) ? h('i', {}, m[0]) : m[0]);
      if (to === r.width && r.tails[i]) row.append(r.tails[i]);
      sys.append(row);
    });
    sys.append(...overlay(block.below, from, to));
    box.append(sys);
  }
  return box;
}

export function sectionEl(sec, view, song, opts, { repeat = 1, short = false, cue } = {}) {
  const el = h('section.sec', { class: `t-${sec.type}`, data: { key: sec.key } });
  const head = opts.tap && opts.onhead
    ? h('button.hd', { type: 'button', onclick: e => opts.onhead(sec, e.currentTarget) })
    : h('div.hd');
  head.append(h('span', {}, sec.name));
  if (repeat > 1) head.append(h('span.rep', {}, `×${repeat}`));
  if (cue) head.append(h('mark', {}, cue));
  el.append(head);
  if (short) { el.classList.add('short'); return el; }
  for (const b of sec.blocks) {
    let n;
    if (b.kind === 'pair') n = pairLine(b, view, opts);
    else if (b.kind === 'chords') n = h('div.ln.inst', {}, b.tokens.map(t => [chordEl(t, view, opts), ' ']));
    else if (b.kind === 'tab') n = tabBlock(b, view, song, opts);
    else if (b.kind === 'gap') n = h('div.gap');
    else if (b.kind === 'note') n = h('div.ln.nt', {}, b.text);
    else n = h('div.ln.ly', { data: { at: 0 } }, b.text);
    n._block = b;
    el.append(n);
  }
  return el;
}

/** Zeichnet den ganzen Ablauf in ein Fragment. */
export function renderFlow(song, flow, view, opts = {}) {
  const frag = document.createDocumentFragment();
  const seen = new Set();
  flow.forEach((f, i) => {
    const short = opts.repeats === 'short' && seen.has(f.key);
    seen.add(f.key);
    const el = sectionEl(f.sec, view, song, opts, { repeat: f.repeat, short, cue: song.cues?.[f.key] });
    el.dataset.i = i;
    frag.append(el);
  });
  return frag;
}
