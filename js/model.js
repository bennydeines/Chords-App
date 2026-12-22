// Lieder: anlegen, Ansicht berechnen (Tonart, Kapo, Ablauf), exportieren.
import { importText, buildSong, analyzeKey, songPhrases, classify } from './core/parser.js';
import { mod12, transposeKey, transposeChord, simplifyChord, chordText, keyLabel } from './core/theory.js';
import { transposeTab, tabToText } from './core/tab.js';
import { chordEffort } from './core/voicings.js';
import { settings } from './store.js';

const builtCache = new WeakMap();
export function built(song) {
  const hit = builtCache.get(song);
  if (hit && hit.text === song.text && hit.types === song.types && hit.german === song.german) return hit.b;
  const b = buildSong(song);
  builtCache.set(song, { text: song.text, types: song.types, german: song.german, b });
  return b;
}

const same = (a, b) => a && b && a.pc === b.pc && !!a.minor === !!b.minor;

/**
 * Tonart der geschriebenen Griffe. Portale geben mit Kapo mal die klingende,
 * mal die gegriffene Tonart an, deshalb wird die Angabe mit den Akkorden abgeglichen.
 */
export function chooseKey(b, meta) {
  const found = analyzeKey(b, meta.tuning);
  const said = meta.key;
  if (!found) return { key: said || null, candidates: [], confidence: 0 };
  const cand = found.candidates;
  if (said) {
    const shape = transposeKey(said, -(meta.capo || 0));
    if (same(said, found.key)) return { ...found, key: said };
    if (same(shape, found.key)) return found;
    if (cand.some(k => same(k, said))) return { ...found, key: said };
    if (cand.some(k => same(k, shape))) return { ...found, key: shape };
  }
  return found;
}

export function songFromText(raw, force) {
  const r = importText(raw, force);
  const b = buildSong(r);
  const k = chooseKey(b, r.meta);
  return {
    song: {
      title: r.meta.title || '', artist: r.meta.artist || '', text: r.text, types: r.types, german: r.german, lower: r.lower,
      key: k.key, keyAuto: true, capo: r.meta.capo || 0, tempo: r.meta.tempo || null, time: r.meta.time || '4/4', tuning: r.meta.tuning || '',
      folder: null, notes: '', cues: {}, order: null, view: { shift: 0, capo: r.meta.capo || 0 }, fav: false,
    },
    result: r, key: k,
  };
}

export { classify, buildSong };

// ---------- Ansicht ----------

/** Einstellungen eines Lieds, im Set mit eigenen Werten. */
export function viewOf(song, item) {
  const v = item?.view || song.view || {};
  const shift = v.shift || 0, capo = v.capo ?? song.capo ?? 0;
  const raw = shift + (song.capo || 0) - capo;
  // Akkorde sind oktavfrei, Tabs sollen den kürzesten Weg gehen
  const semis = raw > 6 ? raw - 12 : raw < -6 ? raw + 12 : raw;
  return {
    shift, capo, semis,
    shapeKey: song.key ? transposeKey(song.key, semis) : null,
    soundKey: song.key ? transposeKey(song.key, (song.capo || 0) + shift) : null,
  };
}

export function flowOf(song, item) {
  const b = built(song);
  const order = item?.order || song.order;
  const map = new Map(b.sections.map(s => [s.key, s]));
  const flow = (order || b.flow).filter(f => map.has(f.key));
  return (flow.length ? flow : b.flow).map(f => ({ ...f, sec: map.get(f.key) }));
}

export function display(ch, view, opts = {}) {
  let c = transposeChord(ch, view.semis, view.shapeKey);
  if (opts.simple ?? settings.simple) c = simplifyChord(c);
  return { ch: c, text: chordText(c, { german: settings.german, numbers: opts.numbers ?? settings.numbers, key: view.shapeKey }) };
}

/** Kapo-Vorschläge: welche Lage hat die leichtesten Griffe für die klingende Tonart? */
export function capoIdeas(song, view) {
  const chords = songPhrases(built(song)).flat();
  const hasTab = built(song).sections.some(s => s.blocks.some(b => b.kind === 'tab'));
  if (!chords.length || !song.key) return [];
  const count = new Map();
  for (const c of chords) { const id = chordText(c); count.set(id, { c, n: (count.get(id)?.n || 0) + 1 }); }
  const list = [];
  for (let capo = 0; capo <= 7; capo++) {
    const semis = mod12(view.shift + (song.capo || 0) - capo);
    const key = transposeKey(song.key, semis);
    let sum = 0, n = 0;
    for (const { c, n: k } of count.values()) { const w = Math.sqrt(k); sum += chordEffort(transposeChord(c, semis, key)) * w; n += w; }
    list.push({ capo, key, effort: sum / n + capo * 0.05 + (hasTab && semis ? 0.6 : 0), original: semis === 0 });
  }
  return list.sort((a, b) => a.effort - b.effort).slice(0, 3);
}

export function tabInfo(song, view) {
  const info = { tabs: 0, up: 0, down: 0, folded: 0, dropped: 0, harmonics: 0, hard: false };
  if (!view.semis) return info;
  for (const s of built(song).sections) for (const b of s.blocks) if (b.kind === 'tab') {
    const r = transposeTab(b.rows.map(x => x.text), view.semis, song.tuning);
    info.tabs++;
    if (r.octave > 0) info.up++;
    if (r.octave < 0) info.down++;
    info.folded += r.folded; info.dropped += r.dropped; info.harmonics += r.harmonics;
    if (r.effort > 0.7) info.hard = true;
  }
  return info;
}

/** Alle verschiedenen Akkorde in Reihenfolge des Auftretens. */
export function chordSet(song, view) {
  const seen = new Map();
  for (const c of songPhrases(built(song)).flat()) { const d = display(c, view); if (!seen.has(d.text)) seen.set(d.text, d); }
  return [...seen.values()];
}

// ---------- Export ----------

export function asText(song, item, chordpro = false) {
  const view = viewOf(song, item);
  const out = [];
  const say = c => display(c, view, { numbers: false }).text;
  if (chordpro) {
    out.push(`{title: ${song.title}}`);
    if (song.artist) out.push(`{artist: ${song.artist}}`);
    if (view.shapeKey) out.push(`{key: ${keyLabel(view.shapeKey)}}`);
    if (view.capo) out.push(`{capo: ${view.capo}}`);
    if (song.tempo) out.push(`{tempo: ${song.tempo}}`);
  } else {
    out.push(song.title + (song.artist ? ` – ${song.artist}` : ''));
    const info = [view.shapeKey && `Tonart: ${keyLabel(view.shapeKey, settings.german)}`, view.capo && `Kapo: ${view.capo}`, song.tempo && `Tempo: ${song.tempo} bpm`].filter(Boolean);
    if (info.length) out.push(info.join('\n'));
  }
  out.push('');
  for (const { sec, repeat } of flowOf(song, item)) {
    out.push(chordpro ? `{comment: ${sec.name}${repeat > 1 ? ` x${repeat}` : ''}}` : `[${sec.name}${repeat > 1 ? ` x${repeat}` : ''}]`);
    for (const b of sec.blocks) {
      if (b.kind === 'pair') {
        const cs = b.chords.map(c => ({ at: c.at, text: c.ch ? (c.pre || '') + say(c.ch) + (c.post || '') : c.text }));
        if (chordpro) {
          let s = '', p = 0;
          const l = b.lyric.padEnd(Math.max(0, ...cs.map(c => c.at)));
          for (const c of cs) { s += l.slice(p, c.at) + `[${c.text}]`; p = c.at; }
          out.push(s + l.slice(p));
        } else {
          let line = '';
          for (const c of cs) line = line.padEnd(line.length ? Math.max(line.length + 1, c.at) : c.at) + c.text;
          out.push(line, b.lyric);
        }
      } else if (b.kind === 'chords') out.push(b.tokens.map(t => (t.ch ? (chordpro ? `[${say(t.ch)}]` : say(t.ch)) : t.text)).join(chordpro ? ' ' : '  '));
      else if (b.kind === 'tab') {
        const r = transposeTab(b.rows.map(x => x.text), view.semis, song.tuning);
        if (chordpro) out.push('{start_of_tab}');
        out.push(tabToText(r));
        if (chordpro) out.push('{end_of_tab}');
      } else if (b.kind === 'gap') out.push('');
      else out.push(b.text);
    }
    out.push('');
  }
  return out.join('\n').trim() + '\n';
}
