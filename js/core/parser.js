// Erkennung: macht aus kopiertem Text ein strukturiertes Chordsheet.
// Ablauf: normalize -> importText (Kopfdaten, Abschnitte, Zeilentypen) -> buildSong.
// Ein Song wird als Text plus Zeilentyp je Zeile gespeichert. So kann jede
// falsch erkannte Zeile im Editor mit einem Tipp korrigiert werden.

import { parseChord, parseKey, detectKey } from './theory.js';
import { tabPitches } from './tab.js';

export const LINE_TYPES = ['section', 'chords', 'lyrics', 'inline', 'tab', 'note', 'skip', 'blank'];

// ---------- Vorbereitung ----------

const CYR = { А: 'A', В: 'B', С: 'C', Е: 'E', Н: 'H', м: 'm', Д: 'D' };

export function normalize(raw) {
  const lines = String(raw)
    .replace(/\r\n?/g, '\n')
    .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '')
    .replace(/[\u00A0\u2000-\u200A\u202F\u3000]/g, ' ')
    .replace(/[\u2028\u2029]/g, '\n')
    .split('\n')
    .map(l => {
      let out = '';
      for (const c of l) out += c === '\t' ? ' '.repeat(8 - (out.length % 8)) : c;
      return out.replace(/\s+$/, '');
    });
  while (lines.length && !lines[0]) lines.shift();
  while (lines.length && !lines[lines.length - 1]) lines.pop();
  return lines;
}

// ---------- Abschnittsnamen ----------

const SECTION_WORDS = [
  ['prechorus', 'pre[- ]?chorus|pre[- ]?refrain|pre[- ]?hook|vor[- ]?refrain|bridge zum refrain|build(?:[- ]?up)?'],
  ['chorus', 'post[- ]?chorus|chorus|refrain|refr\\.?|ref\\.?|hook(?:line)?|kehrvers|coro|estribillo|припев'],
  ['verse', 'verse|vers|strophe|str\\.|stanza|verso|couplet|estrofa|куплет'],
  ['bridge', 'bridge|middle[- ]?(?:8|eight)|c[- ]?teil|mittelteil|puente|ponte|бридж|мост'],
  ['intro', 'intro(?:duction)?|vorspiel|einleitung|вступление'],
  ['outro', 'outro|ending|ende|schluss|schluß|coda|nachspiel|end|кода'],
  ['solo', '(?:(?:guitar|gitarren?|lead|piano)[- ]?)?solo|соло'],
  ['inst', 'instrumental(?:teil)?|interlude|inter|zwischenspiel|zwischenteil|break(?:down)?|turnaround|turn|link|vamp|проигрыш'],
  ['riff', '(?:main |intro |verse |chorus )?riff|lick|fill|tab|fingerpicking|picking(?:muster)?|zupfmuster|pattern'],
  ['tag', 'tag|part|teil|ad[- ]?lib|spoken|rap'],
];
const SEC_ALL = SECTION_WORDS.map(([, r]) => r).join('|');
const SEC_NUM = '(?:\\s*(?:\\d{1,2}|[IVX]{1,4}|[A-D])(?![\\w#]))?(?:\\s*[-–/&+,]\\s*\\d{1,2})?';
const SEC_REP = '(?:\\s*[([]?\\s*(?:(?:[x×]\\s*(\\d{1,2}))|(?:(\\d{1,2})\\s*[x×]))\\s*[)\\]]?)?';
const SEC_START = new RegExp(`^(?:\\d{1,2}\\.?\\s+)?(?:${SEC_ALL})(?![\\p{L}])`, 'iu');
const SEC_PLAIN = new RegExp(`^[(*=_~\\-\\s]*((?:\\d{1,2}\\.?\\s+)?(?:${SEC_ALL})(?![\\p{L}])${SEC_NUM})${SEC_REP}\\s*[)*=_~\\-\\s]*:?[*=_~\\-\\s]*$`, 'iu');
const SEC_COLON = new RegExp(`^\\s*((?:\\d{1,2}\\.?\\s+)?(?:${SEC_ALL})(?![\\p{L}])${SEC_NUM})${SEC_REP}\\s*:\\s*(\\S.*)$`, 'iu');
const SEC_BRACKET = /^\s*\[([^\]]{1,48})\]\s*:?\s*(.*)$/;

const SEC_REF = new RegExp(`^[(*\\s]*(?:(?:repeat|play|back to|wiederhol(?:e|ung)|wdh\\.?|nochmal|zurück zum?r?)\\s+(?:the\\s+|den\\s+|die\\s+|vom\\s+|von\\s+)?((?:${SEC_ALL})(?![\\p{L}])${SEC_NUM})|((?:${SEC_ALL})(?![\\p{L}])${SEC_NUM})\\s*[-–(,]?\\s*(?:repeat(?:ed)?|again|wiederhol(?:en|ung)|wdh\\.?|nochmal)\\)?)${SEC_REP}[)*.\\s]*$`, 'iu');

export function sectionType(name) {
  const n = name.toLowerCase().replace(/^\d{1,2}\.?\s+/, '').trim();
  for (const [type, re] of SECTION_WORDS) if (new RegExp(`^(?:${re})(?![\\p{L}])`, 'iu').test(n)) return type;
  return 'other';
}

function splitRepeat(name) {
  const m = /^(.*?)\s*[([]?\s*(?:[x×]\s*(\d{1,2})|(\d{1,2})\s*[x×])\s*[)\]]?$/i.exec(name.trim());
  if (m && m[1].trim()) return { name: m[1].trim().replace(/[-–:,]$/, '').trim(), repeat: +(m[2] || m[3]) };
  return { name: name.trim(), repeat: 1 };
}

function tidyName(name) {
  let n = name.trim().replace(/\s+/g, ' ').replace(/:$/, '');
  if (/^ref(?:r)?\.?$/i.test(n)) return 'Refrain';
  const m = /^(\d{1,2})\.?\s+(\D+)$/.exec(n);
  if (m) n = `${m[2]} ${m[1]}`;
  if (n === n.toUpperCase() || n === n.toLowerCase()) n = n.toLowerCase().replace(/(^|[\s-])\p{L}/gu, s => s.toUpperCase());
  return n;
}

// ---------- Akkordzeilen ----------

const BAR = /^(?:\|+:?|:?\|+|\|\|?:|:\|\|?|[/\\]+|[-–—]+|%|\.+|…|→|>+|~+|\*+|&|\+)$/;
const REPEAT = /^[([]?(?:[x×]\s*\d{1,2}|\d{1,2}\s*[x×])[)\]]?[.,]?$/i;
const NC = /^[([]?(?:n\.?\s?c\.?|no chord|tacet)[)\]]?$/i;
const WORD_CHORDS = new Set(['As', 'Es', 'Des', 'Ges', 'Am', 'A', 'E', 'His', 'Dis', 'Ces', 'As4']);

/** Akkord aus einem Token lesen, auch mit Klammern, Sternchen, Komma drumherum. */
export function readChordToken(token, opts) {
  let t = token.replace(/[АВСЕНДм]/g, c => CYR[c]);
  t = t.replace(/^(\S*[79])\/(9|11|13)$/, '$1($2)');
  let ch = parseChord(t, opts);
  if (ch) return { ch, pre: '', post: '' };
  const m = /^([([{*'"<]*)(.*?)([)\]}*'",;:.!?~>…]*)$/.exec(t);
  if (m && (m[1] || m[3]) && (ch = parseChord(m[2], opts))) return { ch, pre: m[1], post: m[3] };
  return null;
}

/** Zerlegt eine Zeile in Tokens mit Spalte. */
export function tokenizeChords(line, opts = {}) {
  const tokens = [];
  const re = /\|+:?|:\|+|[^\s|]+/g;
  let m;
  while ((m = re.exec(line))) {
    const text = m[0], col = m.index;
    if (NC.test(text)) { tokens.push({ kind: 'nc', text, col }); continue; }
    if (REPEAT.test(text)) { tokens.push({ kind: 'repeat', text, col }); continue; }
    if (BAR.test(text)) { tokens.push({ kind: 'bar', text, col }); continue; }
    const hit = readChordToken(text, opts);
    if (hit) { tokens.push({ kind: 'chord', text, col, ...hit }); continue; }
    // zusammengeschriebene Folgen: G-D-Em-C, G,D,Em, G..D
    const parts = [...text.matchAll(/[^-–,;.→>]+/g)];
    if (parts.length > 1) {
      const hits = parts.map(p => readChordToken(p[0], opts));
      if (hits.every(Boolean)) {
        parts.forEach((p, i) => tokens.push({ kind: 'chord', text: p[0], col: col + p.index, ...hits[i] }));
        continue;
      }
    }
    const slashes = text.split('/');
    if (slashes.length > 2) {
      const hits = slashes.map(p => readChordToken(p, opts));
      if (hits.every(Boolean)) {
        let c = col;
        slashes.forEach((p, i) => { tokens.push({ kind: 'chord', text: p, col: c, ...hits[i] }); c += p.length + 1; });
        continue;
      }
    }
    const suspect = /^[(]?[A-H](?:#|b|♯|♭)?(?:m|maj|min|dim|sus|add|aug)?[\d()#b+/-]+[A-Za-z\d()#b+/-]*$/.test(text) && /\d|\//.test(text);
    tokens.push({ kind: suspect ? 'suspect' : 'text', text, col });
  }
  return tokens;
}

/** 0 = keine Akkordzeile, 1 = unsicher, 2 = sicher */
function chordLineScore(line, opts) {
  if (!line.trim()) return { score: 0 };
  // "Hm hm hm" ist gesummt, nicht h-Moll
  if (/^\W*(?:hm+\W+)+hm+\W*$/i.test(line) && /\bhm|,/.test(line)) return { score: 0, tokens: [] };
  const tokens = tokenizeChords(line, opts);
  const chords = tokens.filter(t => t.kind === 'chord' || t.kind === 'nc');
  const suspects = tokens.filter(t => t.kind === 'suspect');
  // Text in Klammern hinter den Akkorden zählt nicht als Liedtext
  let depth = 0;
  const texts = tokens.filter(t => {
    if (t.kind !== 'text') return false;
    const inside = depth > 0 || /^[("*]/.test(t.text);
    depth += (t.text.match(/\(/g) || []).length - (t.text.match(/\)/g) || []).length;
    return !inside;
  });
  const n = chords.length;
  if (!n) return { score: 0, tokens };
  if (texts.length === 0) {
    const lower = chords.filter(t => t.ch && /^[a-h]/.test(t.text));
    if (lower.length === n) return { score: n >= 2 && /\s{2,}/.test(line.trim()) ? 1 : 0, tokens };
    const onlyWords = n === 1 && !suspects.length && WORD_CHORDS.has(chords[0].text) && ['As', 'Es', 'Des', 'Ges'].includes(chords[0].text);
    return { score: onlyWords ? 1 : suspects.length ? 1.5 : 2, tokens, suspects };
  }
  const firstText = texts[0].col, lastChord = chords[n - 1].col;
  if (n >= 3 && firstText > lastChord && texts.length <= Math.max(2, n * 0.6)) return { score: 1.5, tokens };
  if (n >= 4 && texts.length <= n * 0.25) return { score: 1.5, tokens };
  if (n >= 2 && firstText > lastChord && texts.length <= 2 && /\s{3,}/.test(line.trim())) return { score: 1, tokens };
  return { score: 0, tokens };
}

// ---------- Tabs ----------

const TAB_LABEL = '(?:[A-Ha-h](?:#|b|♯|♭|is|es|s)?\\d?)';
const TAB_ROW = new RegExp(`^\\s*(${TAB_LABEL})?\\s*([|:\\]\\[)]{0,3})\\s*([-–—=\\d|hHpPbBrRsStTxXoO~/\\\\().,<>*^v:+\\s½¼°%«»≈&gGfuln']*)$`);

function tabRow(line) {
  if (!/[-–—=_]{2,}|[-–—]\d|\d[-–—]/.test(line)) return null;
  if (/^\s*(?:P\.?M|let ring|N\.?H)/i.test(line)) return null;
  const core = line.replace(/\s+[([]?(?:[x×]\s?\d+|\d+\s?[x×])[)\]]?\s*$/i, '').replace(/(\|)\s*[^-|–—]{1,30}$/, '$1');
  const m = TAB_ROW.exec(core);
  if (!m) return null;
  const body = m[3];
  const dashes = (body.match(/[-–—=]/g) || []).length;
  const letters = (body.match(/[A-Za-z]/g) || []).length;
  if (dashes < (m[1] && m[2] ? 1 : 3) || dashes < body.replace(/\s/g, '').length * 0.25 || letters > dashes) return null;
  return { label: m[1] || '', sep: m[2], digits: /\d/.test(body), strong: !!m[1] && !!m[2] };
}

function findTabs(lines) {
  const tab = new Array(lines.length).fill(false);
  const rows = lines.map(tabRow);
  for (let i = 0; i < lines.length; ) {
    if (!rows[i]) { i++; continue; }
    let j = i;
    while (j < lines.length && rows[j]) j++;
    const run = rows.slice(i, j);
    const strong = run.some(r => r.strong);
    if (run.length >= 4 ? run.some(r => r.digits || r.strong) : strong || (run.length >= 3 && run.some(r => r.digits))) tab.fill(true, i, j);
    i = j;
  }
  return tab;
}

const TAB_NOTE = /^(?=.*\S)(?:\s*(?:P\.?M\.?|let ring|N\.?H\.?|A\.?H\.?|w\/ ?\w+|[1-4]|[&+uneaiUDdu]|[hpbrstHP]|\/|\\|[-–.|~]+|[↓↑VvΛ^>]|full|½|\d?x|T|trem\.?))+\s*$/i;

// ---------- Kopfdaten und Portal-Beiwerk ----------

const JUNK = [
  /^(?:add to|save|print|favou?rite|share|rate|rating|report bad tab|download pdf|download|autoscroll|transpose|font(?: size)?|simplify|view(?:s)?|comments?|related tabs|create correction|edit|login|log in|sign up|play(?: along)?|pro|official|strumming(?: pattern.*)?|is this strumming pattern correct\??|there is no strumming pattern.*|chords used.*|text size.*|zurück|drucken|merken|speichern|kommentare?|anmelden|registrieren|teilen)\s*:?\s*[\d.,+-]*$/i,
  /^[\d.,]+[km]?\s+(?:views?|saves?|comments?|aufrufe|added to favorites|ratings?)\b/i,
  /^(?:last (?:update|edit)|author|difficulty|tabbed by|transcribed by|submitted by|contributor|schwierigkeit|autor|uploaded|published|added on|posted)\b.*$/i,
  /^(?:https?:\/\/|www\.)\S+$/i,
  /^page\s+\d+\s*(?:\/|of)\s*\d+$/i,
  /^[©®]/, /^(?:copyright|all rights reserved)\b/i,
  /^ultimate-guitar\.com/i, /^\s*x\s*$/i, /^chords$/i, /^akkorde$/i, /^[-=_*~#]{3,}$/, /^#[-=].*[-=]#$/,
];
const DEFS = new RegExp('^\\s*(?:[A-H][^\\s:=]{0,10}\\s*[:=-]?\\s*\\(?(?:[xX\\d]{6}|[xX\\d]{1,2}(?:[- ,][xX\\d]{1,2}){5})\\)?[\\s,;]*)+$');

const ROMAN = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10 };

function readMeta(line, meta) {
  const l = line.trim();
  let m;
  if (l.length > 90) return false;
  // "Key - Bb | Tempo - 90 | Time - 3/4"
  const cells = l.split(/\s*[|•·]\s*/).filter(Boolean);
  if (cells.length > 1 && cells.every(c => /^[\p{L} ]{3,16}\s*[-–:=]/u.test(c)) && cells.map(c => readMeta(c, meta)).some(Boolean)) return true;
  if ((m = /^(?:title|titel|song|songtitel)\s*[:=]\s*(.+)$/i.exec(l))) { meta.title ??= m[1].trim(); return true; }
  if ((m = /^(?:artist|interpret|band|künstler|by|von|(?:words|lyrics)(?: (?:and|&) music)?(?: by)?|written by|text(?: (?:und|&|u\.) (?:musik|melodie))?|musik|music(?: by)?|melodie|komponist|composer|t(?:ext)?\s*[&+/u]\s*m(?:elodie|usik)?)\s*[:=]\s*(.+)$/i.exec(l))) { meta.artist ??= m[1].trim(); return true; }
  if ((m = /^(?:words (?:and|&) music|written|words|music) by\s+(.+)$/i.exec(l))) { meta.artist ??= m[1].trim(); return true; }
  if (/^(?:album|jahr|year|genre|ccli)\b.{0,3}[:#]/i.test(l) || /^ccli/i.test(l)) return true;
  if (/^(?:no capo|ohne (?:capo|kapo)|(?:capo|kapo(?:daster)?)\s*[:=]?\s*(?:no|none|keine?n?|ohne|0))\b/i.test(l)) { meta.capo ??= 0; return true; }
  if ((m = /^\W*(?:capo|kapo(?:daster)?)\b[^\dIVX]{0,24}(?:(\d{1,2})|([IVX]{1,4})\b)/i.exec(l)) || (m = /^\W*(\d{1,2})\.?(?:st|nd|rd|th)?\s*(?:fret\s*)?(?:capo|kapo)/i.exec(l))) {
    const n = m[1] ? +m[1] : ROMAN[(m[2] || '').toUpperCase()];
    if (n >= 0 && n <= 12) { meta.capo ??= n; pickInline(l, meta); return true; }
  }
  if ((m = /^(?:original\s+)?(?:key|tonart|tonality|tonalität)\s*(?:of|[-–:=])?\s*(.+)$/i.exec(l))) {
    const g = /^\s*(?:H|[A-G]is|Es|As)/.test(m[1]);
    const k = parseKey(m[1], g);
    if (k) { meta.key ??= k; pickInline(l, meta); return true; }
  }
  if ((m = /^((?:standard|drop[- ]?[a-g][#b]?|open [a-g][#b]?m?|half[- ]step down|[a-g][#b]?(?: standard)?))[- ](?:tuning|stimmung)$/i.exec(l)) || (m = /^(?:tuning|stimmung)\s*[-–:=]?\s*(.+)$/i.exec(l))) { meta.tuning ??= m[1].trim(); return true; }
  if ((m = /^(?:tempo|bpm)\s*[:=]?\s*[^\d]{0,12}(\d{2,3})\b/i.exec(l)) || (m = /^\W*(\d{2,3})\s*bpm\W*$/i.exec(l))) { meta.tempo ??= +m[1]; pickInline(l, meta); return true; }
  if ((m = /^(?:time(?: signature)?|takt(?:art)?)\s*[-–:=]?\s*(\d{1,2}\/\d{1,2})/i.exec(l)) || (m = /^(\d\/[48])(?:[- ]?takt)?$/i.exec(l))) { meta.time ??= m[1]; return true; }
  return false;
}

function pickInline(l, meta) {
  let m;
  if ((m = /\b(?:capo|kapo)\D{0,8}(\d{1,2})/i.exec(l))) meta.capo ??= +m[1];
  if ((m = /\b(\d{2,3})\s*bpm\b/i.exec(l))) meta.tempo ??= +m[1];
  if ((m = /\b(?:key|tonart)\s*[:=]\s*(\S+(?:\s(?:moll|dur|minor|major))?)/i.exec(l))) { const k = parseKey(m[1]); if (k) meta.key ??= k; }
}

const TITLE_BY = /^\s*(.+?)\s+(?:guitar\s+|ukulele\s+|bass\s+)?(?:chords?|tabs?|akkorde|songtext|lyrics)(?:\s*\((?:ver|version)\.?\s*\d+\))?(?:\s+(?:by|von)\s+(.+?))?(?:\s*[@|•].*)?\s*$/i;

// ---------- Sprache der Akkordnamen ----------

function guessNotation(lines, tab) {
  let h = 0, bb = 0, is = 0, plainB = 0, lower = 0;
  const collect = [];
  lines.forEach((l, i) => {
    if (tab[i]) return;
    const inl = [...l.matchAll(/\[([^\]\s]{1,12})\]/g)].map(m => m[1]);
    let toks;
    if (inl.length && inl.every(t => parseChord(t, { german: true, lower: true }))) toks = inl;
    else {
      const rest = l.replace(SEC_COLON, (...a) => a[4]);
      const r = chordLineScore(rest, { german: true, lower: true });
      if (r.score < 1) return;
      toks = r.tokens.filter(t => t.kind === 'chord').map(t => t.text);
    }
    if (toks.some(t => /^[a-h]/.test(t))) lower++;
    for (const t of toks) {
      if (/^\(?H/.test(t) || /\/H/.test(t)) h++;
      else if (/^\(?[A-Ha-h](?:is|es)|^\(?(?:As|Es)(?!u)/.test(t)) is++;
      else if (/^\(?[A-G]b/.test(t) || /\/[A-G]b/.test(t)) bb += /B(?:b|♭)/.test(t) ? 1 : 0;
      else if (/^\(?B(?!b)/.test(t) || /\/B(?!b)/.test(t)) plainB++;
      collect.push(t);
    }
  });
  const res = { german: false, lower: lower >= 2 || (lower >= 1 && (h || is) > 0), guessed: false };
  if (h || is) res.german = !bb;
  else if (plainB && !bb && !collect.some(t => /#/.test(t))) {
    // F B C Dm: gemeint ist fast sicher das deutsche B
    const read = german => detectKey([collect.map(t => readChordToken(t, { german, lower: res.lower })?.ch).filter(Boolean)]);
    const g = read(true), i = read(false);
    if (g && i && g.score > i.score + 0.12) { res.german = true; res.guessed = true; }
  }
  return res;
}

// ---------- Zeilen einordnen ----------

function isInline(line, opts) {
  const hits = [...line.matchAll(/\[([^\]\s]{1,14})\]/g)];
  return hits.length > 0 && hits.every(m => readChordToken(m[1], opts) || NC.test(m[1]) || BAR.test(m[1]));
}

/** Bestimmt den Typ jeder Zeile. `known` enthält bereits feststehende Typen. */
export function classify(lines, opts = {}, known = []) {
  const tab = findTabs(lines);
  const inlineDoc = lines.filter(l => isInline(l, opts) && l.replace(/\[[^\]]*\]/g, '').trim()).length > 0;
  const types = lines.map((line, i) => {
    if (known[i]) return known[i];
    const l = line.trim();
    if (!l) return 'blank';
    if (tab[i]) return 'tab';
    if (isInline(line, opts) && (inlineDoc || l.replace(/\[[^\]]*\]/g, '').trim() || (l.match(/\[/g) || []).length > 1)) return 'inline';
    const b = SEC_BRACKET.exec(line);
    if (b && (!b[2] || splitRepeat('x ' + b[2]).repeat > 1)) return 'section';
    if (SEC_PLAIN.test(l) && !(l.length <= 2)) return 'section';
    if (chordLineScore(line, opts).score >= 1) return 'chords';
    return 'lyrics';
  });
  // Zeilen direkt an einem Tab: Zählzeiten, PM, h/p
  types.forEach((t, i) => {
    if (known[i] || !['lyrics', 'chords'].includes(t)) return;
    const near = types[i + 1] === 'tab' || types[i - 1] === 'tab';
    if (near && t === 'lyrics' && TAB_NOTE.test(lines[i])) types[i] = 'note';
  });
  // "Des", "Es" allein über Text ist nur mit deutscher Notation ein Akkord
  types.forEach((t, i) => {
    if (known[i] || t !== 'chords' || opts.german) return;
    const r = chordLineScore(lines[i], opts);
    if (r.score === 1 && r.tokens.length === 1 && types[i + 1] !== 'lyrics') types[i] = 'lyrics';
  });
  return types;
}

// ---------- Import ----------

function convertChordPro(lines, meta) {
  if (!lines.some(l => /^\s*\{\s*[\w-]+\s*(?::[^}]*)?\}\s*$/.test(l))) return null;
  const out = [];
  const names = { chorus: 'Chorus', verse: 'Verse', bridge: 'Bridge', tab: '', grid: '' };
  const short = { c: 'chorus', v: 'verse', b: 'bridge', t: 'tab', g: 'grid' };
  for (const line of lines) {
    if (/^\s*#/.test(line)) continue;
    const m = /^\s*\{\s*([\w-]+)\s*(?:[:\s]\s*([^}]*))?\}\s*$/.exec(line);
    if (!m) { out.push({ line }); continue; }
    const d = m[1].toLowerCase(), v = (m[2] || '').trim().replace(/^label="(.*)"$/, '$1');
    let s;
    if (d === 'title' || d === 't') meta.title ??= v;
    else if (['artist', 'subtitle', 'st', 'composer'].includes(d)) meta.artist ??= v;
    else if (d === 'key') meta.key ??= parseKey(v) || undefined;
    else if (d === 'capo') meta.capo ??= parseInt(v) || 0;
    else if (d === 'tempo') meta.tempo ??= parseInt(v) || undefined;
    else if (d === 'time') meta.time ??= v;
    else if (d === 'chorus') out.push({ line: '' }, { line: '[Chorus]', type: 'section' }, { line: '' });
    else if (['comment', 'c', 'ci', 'cb', 'comment_italic', 'comment_box', 'highlight'].includes(d)) {
      const sec = SEC_PLAIN.exec(v);
      out.push(sec ? { line: `[${v}]`, type: 'section' } : { line: v, type: 'note' });
    } else if ((s = /^start_of_(\w+)$/.exec(d) || (/^so([cvbtg])$/.exec(d) || []).slice(1).map(x => ['', short[x]])[0])) {
      const label = v || names[s[1]] || (s[1] in names ? '' : s[1]);
      if (label) out.push({ line: `[${label}]`, type: 'section' });
    } else if (/^(?:end_of_|eo)/.test(d)) out.push({ line: '' });
  }
  return out;
}

const cleanTitle = t => t.replace(/^["„“]|["“”]$/g, '').trim();

/**
 * Hauptfunktion: kopierten Text einlesen.
 * @returns {{text:string, types:string[], meta:object, german:boolean, lower:boolean, issues:Array<{line:number,msg:string}>}}
 */
export function importText(raw, force = {}) {
  const meta = {};
  const src = normalize(raw);
  let rows = (convertChordPro(src, meta) || src.map(line => ({ line })));

  // Leerzeilen zwischen Akkord- und Textzeile entfernen (manche Portale)
  rows = closeGaps(rows);

  const tab0 = findTabs(rows.map(r => r.line));
  const notation = guessNotation(rows.map(r => r.line), tab0);
  const opts = { german: force.german ?? notation.german, lower: notation.lower };
  const issues = [];
  rows = parenChords(rows, opts);

  // Kopfdaten, Beiwerk, Abschnittsköpfe
  let out = [];
  const push = (line, type, issue) => out.push({ line, type, issue });
  let body = false;
  rows.forEach((r, i) => {
    const { line } = r;
    if (r.type) { push(line, r.type); if (r.type === 'section') body = true; return; }
    const l = line.trim();
    if (!l) return push('', 'blank');
    if (tab0[i]) { body = true; return push(line.replace(/[–—]/g, '-'), 'tab'); }
    const m = TITLE_BY.exec(l);
    if (!body && m && !meta.title && !/^\p{Ll}/u.test(m[1]) && l.length < 100 && m[1].split(' ').length < 12) {
      meta.title = cleanTitle(m[1]);
      if (m[2]) meta.artist ??= m[2].trim();
      return push(line, 'skip');
    }
    if (!body && meta.title === undefined && i > 0 && /^(?:by|von)\s+\p{Lu}/u.test(l) && l.length < 60) { meta.artist ??= l.replace(/^\S+\s+/, ''); return push(line, 'skip'); }
    if (JUNK.some(re => re.test(l)) || DEFS.test(l)) return push(line, 'skip');
    if (readMeta(line, meta)) return push(line, 'skip');
    let s = SEC_COLON.exec(line);
    if (s) {
      const name = tidyName(s[1]), rep = s[2] || s[3], rest = s[4];
      const head = `[${name}${rep ? ' x' + rep : ''}]`;
      body = true;
      if (chordLineScore(rest, opts).score >= 1 || isInline(rest, opts) || REPEAT.test(rest)) {
        push(head, 'section');
        if (!REPEAT.test(rest)) push(rest, undefined);
        return;
      }
      // "Refrain: Text" mit Akkorden darüber: beide Zeilen gemeinsam einrücken
      const cut = line.length - rest.length;
      const prev = out[out.length - 1];
      if (prev && prev.line.trim() && prev.type === undefined && chordLineScore(prev.line, opts).score >= 1) {
        out.pop();
        push(head, 'section');
        push(shiftLeft(prev.line, cut), 'chords');
      } else push(head, 'section');
      return push(rest, 'lyrics');
    }
    const br = SEC_BRACKET.exec(line);
    if (br && !readChordToken(br[1].trim(), opts)) {
      const inner = splitRepeat(br[1]);
      const tail = br[2].trim();
      const rep = inner.repeat > 1 ? inner.repeat : REPEAT.test(tail) ? +tail.replace(/\D/g, '') : 1;
      const known = SEC_START.test(inner.name);
      if (known || !tail) {
        body = true;
        push(`[${known ? tidyName(inner.name) : inner.name}${rep > 1 ? ' x' + rep : ''}]`, 'section');
        if (tail && !REPEAT.test(tail)) push(tail, undefined);
        return;
      }
    }
    const ref = SEC_REF.exec(l);
    if (ref) {
      body = true;
      const rep = ref[3] || ref[4];
      return push(`[${tidyName(ref[1] || ref[2])}${rep ? ' x' + rep : ''}]`, 'section');
    }
    const pl = SEC_PLAIN.exec(l);
    if (pl && l.length > 2) {
      body = true;
      const rep = pl[2] || pl[3];
      return push(`[${tidyName(pl[1])}${rep ? ' x' + rep : ''}]`, 'section');
    }
    if (chordLineScore(line, opts).score >= 1 || isInline(line, opts)) body = true;
    push(line, undefined);
  });

  // Akkordübersicht unter "Akkorde" und Schlagmuster gehören nicht zum Lied
  const next = i => out.slice(i + 1).find(o => o.type !== 'blank');
  out.forEach((o, i) => {
    if (o.type !== 'skip' || !/^(?:chords|akkorde)\s*:?$/i.test(o.line.trim())) return;
    for (let k = i + 1; out[k] && !out[k].type && tokenizeChords(out[k].line, opts).every(t => t.kind === 'chord') && out[k + 1]?.type; k++) out[k].type = 'skip';
  });
  out.forEach((o, i) => {
    if (!o.type && /^(?:\s*(?:[1-8]|[&+uea]|und))+\s*$/.test(o.line) && /\d.*\d/.test(o.line) && next(i)?.type !== 'tab' && out[i - 1]?.type !== 'tab') o.type = 'skip';
  });

  let types = classify(out.map(o => o.line), opts, out.map(o => o.type));
  out.forEach((o, i) => (o.type = types[i]));

  dropChordList(out, opts);
  guessTitle(out, meta);
  numberedVerses(out, opts);
  respace(out, opts);
  autoSections(out, opts);
  // leere Überschrift direkt vor derselben Überschrift
  out = out.filter((o, i) => !(o.type === 'section' && next(i)?.type === 'section' && next(i).line === o.line && out.slice(i + 1).find(x => !['blank', 'skip', 'section'].includes(x.type)) && filled(out, i)));
  foldRepeats(out);
  trimIndent(out);

  // Leerraum am Rand entfernen, Leerzeilen zusammenfassen
  const clean = out.filter((o, i) => !(o.type === 'blank' && (i === 0 || ['blank', 'section'].includes(out[i - 1].type))));
  while (clean.length && clean[clean.length - 1].type === 'blank') clean.pop();
  while (clean.length && clean[0].type === 'blank') clean.shift();

  clean.forEach((o, i) => {
    if (o.issue) issues.push({ line: i, msg: o.issue });
    if (o.type === 'chords') {
      const r = chordLineScore(o.line, opts);
      const bad = (r.tokens || []).filter(t => t.kind === 'suspect');
      if (bad.length) issues.push({ line: i, msg: `Unbekannter Akkord: ${bad.map(t => t.text).join(', ')}` });
      else if (r.score < 2 && r.score > 0 && !o.issue && !opts.lower) issues.push({ line: i, msg: 'Akkordzeile oder Text?' });
    }
  });
  return {
    text: clean.map(o => o.line).join('\n'),
    types: clean.map(o => o.type),
    meta,
    german: opts.german,
    germanGuessed: notation.guessed && force.german === undefined,
    lower: opts.lower,
    issues,
  };
}

/** "(Am) Text (G) Text": Akkorde in runden Klammern wie [Am] behandeln. */
function parenChords(rows, opts) {
  const hit = rows.map(r => {
    if (r.type || /\[/.test(r.line)) return 0;
    const p = [...r.line.matchAll(/\(([^()\s]{1,12})\)/g)];
    if (!p.length || !p.every(m => readChordToken(m[1], opts)) || !/\p{L}{2}/u.test(r.line.replace(/\([^()]*\)/g, '')) || chordLineScore(r.line, opts).score) return 0;
    return p.length;
  });
  if (hit.filter(Boolean).length < 2 || hit.reduce((a, b) => a + b, 0) < 3) return rows;
  return rows.map((r, i) => (hit[i] ? { ...r, line: r.line.replace(/\(([^()\s]{1,12})\)\s?/g, '[$1]') } : r));
}

/** Akkordliste im Kopf (ein Akkord pro Zeile, z. B. neben den Griffbildern): ignorieren. */
function dropChordList(out, opts) {
  const end = out.findIndex(o => o.type === 'section');
  for (let i = 0; i < (end < 0 ? out.length : end); ) {
    let j = i;
    while (j < out.length && out[j].type === 'chords' && tokenizeChords(out[j].line, opts).length === 1) j++;
    if (j - i >= 2 && out[j]?.type !== 'lyrics') for (let k = i; k < j; k++) out[k].type = 'skip';
    i = Math.max(j, i + 1);
  }
}

/** Wörtlich wiederholte Abschnitte werden zum Verweis: einmal korrigieren, überall richtig. */
function foldRepeats(out) {
  const seen = new Map();
  for (let i = 0; i < out.length; i++) {
    if (out[i].type !== 'section') continue;
    let j = i + 1;
    while (j < out.length && out[j].type !== 'section') j++;
    const rows = out.slice(i + 1, j).filter(o => o.type !== 'blank' && o.type !== 'skip');
    if (!rows.length) continue;
    const name = splitRepeat(out[i].line.replace(/^\[|\]$/g, '')).name.toLowerCase();
    const body = rows.map(o => o.line.trim().replace(/\s+/g, ' ').toLowerCase()).join('\n');
    if (seen.get(name) === body) out.splice(i + 1, j - i - 1, { line: '', type: 'blank' });
    else if (!seen.has(name)) seen.set(name, body);
  }
}

/** Hat die zweite von zwei gleichen Überschriften Inhalt? Sonst sind es zwei Verweise. */
function filled(out, i) {
  const at = out.findIndex((o, k) => k > i && o.type === 'section');
  const after = out.slice(at + 1).find(o => o.type !== 'blank' && o.type !== 'skip');
  return !!after && after.type !== 'section';
}

function trimIndent(out) {
  const lead = l => l.length - l.trimStart().length;
  out.forEach((o, i) => {
    if (o.type === 'chords' && out[i + 1]?.type === 'lyrics') {
      const n = Math.min(lead(o.line), lead(out[i + 1].line));
      o.line = o.line.slice(n);
      out[i + 1].line = out[i + 1].line.slice(n);
    } else if (o.type === 'lyrics' && out[i - 1]?.type !== 'chords') o.line = o.line.trimStart();
  });
}

const shiftLeft = (line, n) => {
  const lead = line.length - line.trimStart().length;
  return line.slice(Math.min(lead, n));
};

function closeGaps(rows) {
  const isC = r => r && !r.type && chordLineScore(r.line, { german: true, lower: false }).score >= 1.5;
  const isT = r => r && !r.type && r.line.trim() && !isC(r) && !tabRow(r.line) && !SEC_BRACKET.test(r.line) && !SEC_PLAIN.test(r.line.trim());
  const blank = r => r && !r.type && !r.line.trim();
  let split = 0, joined = 0;
  rows.forEach((r, i) => {
    if (!isC(r)) return;
    if (isT(rows[i + 1])) joined++;
    else if (blank(rows[i + 1]) && isT(rows[i + 2])) split++;
  });
  let out = rows;
  if (split >= 2 && split > joined) out = rows.filter((r, i) => !(blank(r) && isC(rows[i - 1]) && isT(rows[i + 1])));
  // Jede Zeile durch genau eine Leerzeile getrennt, Strophen durch mehrere
  let single = 0, multi = 0, content = 0;
  for (let i = 0; i < out.length; i++) {
    if (!blank(out[i])) { content++; continue; }
    let j = i;
    while (blank(out[j])) j++;
    if (j - i === 1) single++; else multi++;
    i = j - 1;
  }
  if (multi >= 1 && single >= 2 && single > content * 0.3) out = out.filter((r, i) => !(blank(r) && !blank(out[i - 1]) && !blank(out[i + 1])));
  return out;
}

function guessTitle(out, meta) {
  const start = out.findIndex(o => ['section', 'chords', 'inline', 'tab'].includes(o.type));
  const head = out.slice(0, start < 0 ? 0 : start);
  let texts = head.filter(o => o.type === 'lyrics');
  // steht der Text direkt über den Akkorden ohne Abstand, ist nur die erste Zeile Titel
  if (!texts.length || texts.length > 3) return;
  const t = texts[0].line.trim();
  if (!meta.title && t.length < 70) {
    const m = /^(.+?)\s+[-–—]\s+(.+)$/.exec(t) || /^(.+?)\s+(?:by|von(?!\s+(?:der|dem|den|allen|oben)\b))\s+(\p{Lu}.+)$/u.exec(t);
    if (m && !texts[1]) {
      meta.title = cleanTitle(m[1]);
      meta.artist ??= m[2].trim();
      meta.titleUnsure = true;
    } else meta.title = cleanTitle(t);
    texts[0].type = 'skip';
    texts = texts.slice(1);
  }
  if (texts.length === 1 && texts[0].line.trim().length < 60) {
    const a = texts[0].line.trim();
    if (!meta.artist) { meta.artist = a.replace(/^\(|\)$/g, '').replace(/^(?:by|von)\s+/i, ''); texts[0].type = 'skip'; }
    else if (a === meta.artist || a === meta.title) texts[0].type = 'skip';
  }
}

/** "1. Text", "2. Text" ohne andere Überschriften: als Strophen anlegen. */
function numberedVerses(out, opts) {
  if (out.some(o => o.type === 'section' && sectionType(o.line.slice(1, -1)) === 'verse')) return;
  const hits = [];
  let want = 1;
  out.forEach((o, i) => {
    const m = o.type === 'lyrics' && /^(\s*)(\d{1,2})[.)]\s+(?=\S)/.exec(o.line);
    if (m && +m[2] === want) { hits.push([i, m]); want++; }
  });
  if (hits.length < 2) return;
  for (const [i, m] of hits.reverse()) {
    const cut = m[0].length;
    out[i].line = out[i].line.slice(cut);
    let at = i;
    if (out[i - 1]?.type === 'chords') { out[i - 1].line = shiftLeft(out[i - 1].line, cut); at = i - 1; }
    out.splice(at, 0, { line: `[Strophe ${m[2]}]`, type: 'section' });
  }
}

/** Verlorene Leerzeichen: Akkorde kleben links, Text ist viel länger. */
function respace(out, opts) {
  out.forEach((o, i) => {
    const next = out[i + 1];
    if (o.type !== 'chords' || next?.type !== 'lyrics') return;
    const toks = tokenizeChords(o.line, opts);
    const text = next.line;
    if (toks.length < 2 || toks.some(t => t.kind !== 'chord') || /\s{2,}/.test(o.line)) return;
    if (text.length < o.line.length * 2.2 || text.length < 14) return;
    const starts = [...text.matchAll(/\S+/g)].map(m => m.index);
    if (starts.length < toks.length) return;
    let line = '';
    toks.forEach((t, k) => {
      const at = starts[Math.round((k * starts.length) / toks.length)];
      line = line.padEnd(Math.max(at, line.length ? line.length + 1 : 0)) + t.text;
    });
    o.line = line;
    o.issue = 'Abstände fehlten beim Kopieren. Akkordpositionen sind geschätzt.';
  });
}

/** Ohne Überschriften: Strophen und Refrain aus den Absätzen ableiten. */
function autoSections(out) {
  if (out.some(o => o.type === 'section')) {
    // Inhalt vor der ersten Überschrift bekommt einen Namen
    const first = out.findIndex(o => o.type === 'section');
    const at = out.findIndex((o, i) => i < first && ['chords', 'lyrics', 'inline', 'tab'].includes(o.type));
    if (at >= 0) {
      const part = out.slice(at, first);
      const name = part.some(o => ['lyrics', 'inline'].includes(o.type)) ? 'Strophe' : 'Intro';
      out.splice(at, 0, { line: `[${name}]`, type: 'section' });
    }
    return;
  }
  const blocks = [];
  let cur = null;
  out.forEach((o, i) => {
    if (o.type === 'blank') { cur = null; return; }
    if (o.type === 'skip') return;
    if (!cur) blocks.push((cur = { at: i, rows: [] }));
    cur.rows.push(o);
  });
  if (!blocks.length) return;
  const text = b => b.rows.filter(r => ['lyrics', 'inline'].includes(r.type)).map(r => r.line.replace(/\[[^\]]*\]/g, '').toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').trim()).join('|');
  const keys = blocks.map(text);
  let v = 0;
  const heads = blocks.map((b, i) => {
    const has = t => b.rows.some(r => r.type === t);
    if (keys[i]) {
      const again = keys.filter(k => k === keys[i]).length > 1;
      return again ? 'Refrain' : `Strophe ${++v}`;
    }
    if (has('tab')) return blocks.length === 1 ? 'Tab' : i === 0 ? 'Intro' : 'Riff';
    return i === 0 ? 'Intro' : i === blocks.length - 1 ? 'Outro' : 'Zwischenspiel';
  });
  for (let i = blocks.length - 1; i >= 0; i--) {
    out.splice(blocks[i].at, 0, { line: `[${heads[i]}]`, type: 'section', issue: blocks.length > 1 && i === 0 ? 'Keine Überschriften gefunden. Abschnitte sind aus den Absätzen abgeleitet.' : undefined });
  }
}

// ---------- Aufbau ----------

export function parseInline(line, opts) {
  const chords = [];
  let lyric = '', last = 0;
  for (const m of line.matchAll(/\[([^\]]{1,14})\]/g)) {
    lyric += line.slice(last, m.index);
    last = m.index + m[0].length;
    const hit = readChordToken(m[1].trim(), opts);
    if (hit) chords.push({ kind: 'chord', col: lyric.length, text: m[1].trim(), ...hit });
    else if (NC.test(m[1])) chords.push({ kind: 'nc', col: lyric.length, text: m[1] });
    else chords.push({ kind: 'bar', col: lyric.length, text: m[1] });
  }
  return { chords, lyric: lyric + line.slice(last) };
}

/**
 * Baut aus Text und Zeilentypen die Struktur zum Anzeigen.
 * @returns {{sections:Array, flow:Array<{key:string, repeat:number}>}}
 */
export function buildSong({ text, types, german = false, lower = false }) {
  const lines = text.split('\n');
  const opts = { german, lower };
  const kinds = types && types.length === lines.length ? types : classify(lines, opts, types || []);
  const sections = [];
  let sec = null;
  const open = (name, repeat, line) => {
    sec = { name, repeat, line, type: sectionType(name), blocks: [] };
    sections.push(sec);
  };
  for (let i = 0; i < lines.length; i++) {
    const t = kinds[i], line = lines[i];
    if (t === 'skip') continue;
    if (t === 'section') {
      const b = SEC_BRACKET.exec(line);
      const { name, repeat } = splitRepeat((b ? b[1] + (b[2] ? ' ' + b[2] : '') : line).replace(/:\s*$/, ''));
      open(name || 'Teil', repeat, i);
      continue;
    }
    if (t === 'blank') { if (sec?.blocks.length) sec.blocks.push({ kind: 'gap' }); continue; }
    if (!sec) open('Teil', 1, -1);
    if (t === 'tab' || ((t === 'chords' || t === 'note') && tabAhead(kinds, i))) {
      const above = [], rows = [], below = [];
      while (kinds[i] === 'chords' || kinds[i] === 'note') above.push({ line: i, text: lines[i], type: kinds[i++] });
      while (kinds[i] === 'tab' && !(rows.length >= 4 && startsNewSystem(lines, i, rows))) rows.push({ line: i, text: lines[i++] });
      while (kinds[i] === 'note' && !tabAhead(kinds, i)) below.push({ line: i, text: lines[i], type: 'note' }), i++;
      i--;
      sec.blocks.push({ kind: 'tab', above, rows, below });
      continue;
    }
    if (t === 'chords') {
      const tokens = tokenizeChords(line, opts);
      if (kinds[i + 1] === 'lyrics') {
        const lyric = lines[i + 1];
        const chords = joinWords(tokens).filter(k => k.kind !== 'bar').map((k, n, all) => {
          // Hinweise wie "(let ring)" hinter dem letzten Akkord stehen neben dem Text
          if (['text', 'repeat'].includes(k.kind) && n && n === all.length - 1) return { ...k, at: Math.max(k.col, lyric.length + 1) };
          const snap = lyric[k.col] === ' ' && lyric[k.col + 1] && lyric[k.col + 1] !== ' ' ? 1 : 0;
          return { ...k, at: k.col + snap };
        });
        sec.blocks.push({ kind: 'pair', chords, lyric, line: i, lyricLine: i + 1 });
        i++;
      } else sec.blocks.push({ kind: 'chords', tokens, line: i });
      continue;
    }
    if (t === 'inline') {
      const p = parseInline(line, opts);
      if (!p.lyric.trim()) sec.blocks.push({ kind: 'chords', tokens: p.chords, line: i, inline: true });
      else sec.blocks.push({ kind: 'pair', chords: p.chords.map(c => ({ ...c, at: c.col })), lyric: p.lyric, line: i, inline: true });
      continue;
    }
    if (t === 'note') { sec.blocks.push({ kind: 'note', text: line.trim(), line: i }); continue; }
    sec.blocks.push({ kind: 'lyrics', text: line, line: i });
  }
  // Schlüssel und Ablauf. Leere Überschrift = Wiederholung des gleichnamigen Teils.
  const seen = new Map(), flow = [], real = [];
  for (const s of sections) {
    while (s.blocks.length && s.blocks[s.blocks.length - 1].kind === 'gap') s.blocks.pop();
    const id = s.name.toLowerCase();
    if (!s.blocks.length) {
      const src = seen.get(id) || real.find(r => r.type === s.type && s.type !== 'other' && s.type !== 'verse');
      if (src) { flow.push({ key: src.key, repeat: s.repeat }); s.ref = src.key; continue; }
    }
    let key = id, n = 1;
    while (real.some(r => r.key === key)) key = `${id}#${++n}`;
    s.key = key;
    if (!seen.has(id)) seen.set(id, s);
    real.push(s);
    flow.push({ key, repeat: s.repeat });
  }
  return { sections: real, flow, headers: sections };
}

function joinWords(tokens) {
  const out = [];
  for (const t of tokens) {
    const p = out[out.length - 1];
    if (t.kind === 'text' && p?.kind === 'text') p.text += ' ' + t.text;
    else out.push({ ...t });
  }
  return out;
}

function tabAhead(kinds, i) {
  while (kinds[i] === 'chords' || kinds[i] === 'note') i++;
  return kinds[i] === 'tab';
}

function startsNewSystem(lines, i, rows) {
  const lab = s => (/^\s*([A-Ha-h](?:#|b)?)\s*[|:]/.exec(s) || [])[1];
  const a = lab(rows[0].text), b = lab(lines[i]);
  if (a && b && rows.length >= 4 && a === b) {
    // bei EADGBE steht oben und unten E: erst nach der tiefsten Saite trennen
    return rows.length >= 6 || (rows.length === 4 && a !== a.toLowerCase());
  }
  return !a && rows.length === 6;
}

// ---------- Auswertung ----------

export function songPhrases(built) {
  return built.sections.map(s => s.blocks.flatMap(b => {
    if (b.kind === 'pair') return b.chords.filter(c => c.ch).map(c => c.ch);
    if (b.kind === 'chords') return b.tokens.filter(c => c.ch).map(c => c.ch);
    if (b.kind === 'tab') return b.above.filter(a => a.type === 'chords').flatMap(a => tokenizeChords(a.text).filter(t => t.ch).map(t => t.ch));
    return [];
  }));
}

export function analyzeKey(built, tuning) {
  const pitches = built.sections.flatMap(s => s.blocks.filter(b => b.kind === 'tab').flatMap(b => tabPitches(b.rows.map(r => r.text), tuning)));
  return detectKey(songPhrases(built), pitches);
}

/** Schreibt eine Text-/Akkordzeile zurück. Passt es nicht übereinander, wird Inline-Format benutzt. */
export function writePair(chords, lyric, forceInline = false) {
  const list = [...chords].sort((a, b) => a.at - b.at);
  if (!list.length) return { lines: [lyric], types: ['lyrics'] };
  let fits = !forceInline, line = '';
  for (const c of list) {
    if (line.length > c.at || (line && line.length === c.at)) { fits = false; break; }
    line = line.padEnd(c.at) + c.text;
  }
  if (fits) return { lines: [line, lyric], types: ['chords', 'lyrics'] };
  let out = '', pos = 0;
  const l = lyric.padEnd(Math.max(...list.map(c => c.at)));
  for (const c of list) { out += l.slice(pos, c.at) + `[${c.text}]`; pos = c.at; }
  return { lines: [out + l.slice(pos)], types: ['inline'] };
}

/** Bewertet, wie gut ein Text als Chordsheet lesbar ist (Text- gegen HTML-Zwischenablage). */
export function readability(raw) {
  const r = importText(raw);
  const n = t => r.types.filter(x => x === t).length;
  return n('chords') * 2 + n('inline') * 2 + n('tab') + n('section') - r.issues.length;
}
