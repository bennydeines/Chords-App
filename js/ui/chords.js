import { h, btn, popup } from './dom.js';
import { voicings, fingering, voicingPitches } from '../core/voicings.js';
import { chordText, chordInfo, spellRoot, notePc, noteLabel, mod12 } from '../core/theory.js';
import { strum } from '../audio.js';
import { settings } from '../store.js';

const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs, text) => {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (text !== undefined) e.textContent = text;
  return e;
};

/** Griffbild als SVG */
export function diagram(v) {
  const svg = s('svg', { viewBox: '0 0 100 112', class: 'dia', role: 'img', 'aria-label': 'Griff ' + v.map(f => (f < 0 ? 'x' : f)).join(' ') });
  const fr = v.filter(f => f > 0), max = Math.max(...fr, 1), min = fr.length ? Math.min(...fr) : 1;
  const base = max <= 4 ? 1 : min;
  const X = i => 18 + (settings.left ? 5 - i : i) * 14, Y = f => 22 + f * 20;
  for (let i = 0; i < 6; i++) svg.append(s('line', { x1: X(i), x2: X(i), y1: Y(0), y2: Y(4), class: 'st' }));
  for (let f = 0; f <= 4; f++) svg.append(s('line', { x1: 18, x2: 88, y1: Y(f), y2: Y(f), class: f === 0 && base === 1 ? 'nut' : 'st' }));
  if (base > 1) svg.append(s('text', { x: 8, y: Y(0) + 14, class: 'fn', 'text-anchor': 'middle' }, base));
  v.forEach((f, i) => { if (f <= 0) svg.append(s('text', { x: X(i), y: 15, class: 'ox', 'text-anchor': 'middle' }, f < 0 ? '×' : '○')); });
  const { dots, barre } = fingering(v);
  if (barre) {
    const a = X(barre.from), b = X(barre.to), y = Y(barre.fret - base) + 10;
    svg.append(s('rect', { x: Math.min(a, b) - 6, width: Math.abs(b - a) + 12, y: y - 6, height: 12, rx: 6, class: 'dot' }));
  }
  for (const d of dots) {
    const x = X(d.string), y = Y(d.fret - base) + 10;
    if (!(barre && d.fret === barre.fret)) svg.append(s('circle', { cx: x, cy: y, r: 6.2, class: 'dot' }));
    if (!(barre && d.fret === barre.fret && d.string !== barre.from)) svg.append(s('text', { x, y: y + 3.4, class: 'fi', 'text-anchor': 'middle' }, d.finger));
  }
  return svg;
}

export function chordPopup(ch, anchor) {
  const list = voicings(ch);
  const german = settings.german;
  const root = notePc(ch.root);
  const tones = chordInfo(ch.qual).intervals.map(i => noteLabel(i ? spellRoot(mod12(root + i), { pc: root, name: ch.root, minor: chordInfo(ch.qual).type === 'min' || chordInfo(ch.qual).type === 'dim' }) : ch.root, german));
  popup({
    title: chordText(ch, { german }), anchor,
    body: [
      h('p.mut', {}, 'Töne: ' + tones.join(' · ') + (ch.bass ? ` · Bass ${noteLabel(ch.bass, german)}` : '')),
      h('div.voic', {}, list.map(v => h('button', { type: 'button', 'aria-label': 'Griff anhören', onclick: () => strum(voicingPitches(v)) }, diagram(v)))),
      list.length ? h('p.mut.sm', {}, 'Griff antippen zum Anhören') : h('p.mut', {}, 'Für diesen Akkord gibt es keinen bequemen Griff.'),
    ],
  });
}

export function diagramRow(chords) {
  return h('div.diarow', {}, chords.slice(0, 16).map(({ ch, text }) => {
    const v = voicings(ch)[0];
    return v && h('figure', {}, h('figcaption', {}, text), diagram(v));
  }));
}
