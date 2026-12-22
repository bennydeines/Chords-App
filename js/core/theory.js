// Musiktheorie: Töne, Akkorde, Tonarten, Schreibweisen.
// Intern wird immer international notiert (B = H, Bb = B). Die deutsche
// Schreibweise ist nur Ein- und Ausgabe.

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const LETTER_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const MAJOR_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
export const MINOR_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];
const MAJOR_STEPS = [0, 2, 4, 5, 7, 9, 11];
const MINOR_STEPS = [0, 2, 3, 5, 7, 8, 10];

export const mod12 = n => ((n % 12) + 12) % 12;

export function notePc(name) {
  let pc = LETTER_PC[name[0]];
  for (const c of name.slice(1)) pc += c === '#' ? 1 : c === 'b' ? -1 : 0;
  return mod12(pc);
}

// ---------- Akkorde lesen ----------

const ROOT = '([A-H])(##|bb|#|b|♯|♭|is(?!\\w*us)|es(?!us)|s(?!us))?';
const DEG = '(?:13|11|10|2|4|5|6|7|9)';
const QUAL =
  '(?:maj|Maj|MAJ|min|Min|MIN|mi|ma|m|M|dim|Dim|DIM|aug|Aug|AUG|\\+|-(?=$|[\\d/(])|°|º|o(?=7)|ø|Ø|Δ|△|dom)?' +
  '(?:(?:maj|Maj|MAJ|ma|M|j|Δ)?(?:6\\/9|69|13|11|9|7|6|5|4|2))?' +
  '(?:maj7|Maj7|M7|j7)?' +
  '\\+?' +
  `(?:(?:sus|Sus|SUS)(?:2sus4|24|2|4|9)?|(?:add|Add|ADD)(?:[b#♭♯]?${DEG})|(?:omit|no)(?:3|5)|alt|[b#♭♯+-](?:5|6|9|11|13)|` +
  `\\((?:(?:sus|add|omit|no|maj|maj7|[b#♭♯+-])?${DEG}?[,/ ]?)+\\))*`;
const CHORD_RE = new RegExp(`^${ROOT}(${QUAL})(?:\\/([A-H])(##|bb|#|b|♯|♭|is|es|s)?)?$`);
const MINOR_LC_RE = /^([a-h])(is|es|s|#|b|♯|♭)?(m?(?:maj7|7|6|9|11|sus[24]?|sus)?)(?:\/([A-Ha-h])(#|b|is|es|s)?)?$/;

function readNote(letter, acc, german) {
  let L = letter.toUpperCase();
  let a = (acc || '').replace(/♯/g, '#').replace(/♭/g, 'b');
  if (a === 'is') a = '#';
  if (a === 'es' || a === 's') a = 'b';
  if (L === 'H') L = 'B';
  else if (L === 'B' && german && a === '') a = 'b';
  return L + a;
}

const chordCache = new Map();

/** Liest ein Akkordsymbol. Liefert null, wenn es keins ist. */
export function parseChord(text, { german = false, lower = false } = {}) {
  const cacheKey = (german ? 'g' : 'i') + (lower ? 'l' : 'u') + text;
  if (chordCache.has(cacheKey)) return chordCache.get(cacheKey);
  let out = null;
  let m = CHORD_RE.exec(text);
  if (m) {
    out = {
      root: readNote(m[1], m[2], german),
      qual: m[3].replace(/♯/g, '#').replace(/♭/g, 'b'),
      bass: m[4] ? readNote(m[4], m[5], german) : null,
    };
  } else if (lower && (m = MINOR_LC_RE.exec(text))) {
    // Deutsche Kleinschreibung: a = a-Moll
    out = {
      root: readNote(m[1], m[2], german),
      qual: 'm' + m[3].replace(/^m(?!aj)/, ''),
      bass: m[4] ? readNote(m[4], m[5], german) : null,
    };
  }
  if (chordCache.size > 5000) chordCache.clear();
  chordCache.set(cacheKey, out);
  return out;
}

/** Zerlegt die Akkordqualität in Intervalle ab Grundton. */
export function chordInfo(qual) {
  const q = qual.replace(/MAJ|Maj/g, 'maj').replace(/MIN|Min/g, 'min').replace(/[Δ△]/g, 'maj7').replace(/77/g, '7');
  const minor = /^(?:min|mi|m(?!a)|-)/.test(q) || /^m(?=maj)/.test(q);
  const dim = /^(?:dim|Dim|DIM|°|º|o)/.test(q);
  const half = /^[øØ]/.test(q);
  const aug = /^(?:aug|Aug|AUG|\+(?![69]|1))/.test(q) || /^\d*\+$/.test(q);
  const power = /^5$/.test(q);
  const sus = /sus|Sus|SUS|^4$/.test(q);
  const set = new Set([0]);
  if (q === '4') set.add(5);
  else if (sus) {
    if (/sus2/i.test(q)) set.add(2);
    if (/sus(?!2(?!4|sus))/i.test(q) || /sus4|sus24/i.test(q)) set.add(5);
  } else if (!power && !/(?:no|omit)3/.test(q)) set.add(minor || dim || half ? 3 : 4);
  let fifth = dim || half ? 6 : aug ? 8 : 7;
  if (/(?:b|\d-)5/.test(q)) fifth = 6;
  if (/(?:#|\d\+)5/.test(q)) fifth = 8;
  if (!/(?:no|omit)5/.test(q)) set.add(fifth);
  const body = q.replace(/\(?(?:add|Add|ADD)[b#]?\d+\)?/g, '').replace(/[b#+-](?:5|6|9|11|13)/g, '').replace(/sus(?:24|2|4)?/gi, '');
  const major7 = /(?:maj|ma|M|j)(?:7|9|11|13)/.test(q);
  if (dim && /7/.test(body)) set.add(9);
  else if (half) set.add(10);
  else if (/7|9|11|13/.test(body.replace(/6\/9|69/, ''))) set.add(major7 ? 11 : 10);
  if (/6/.test(body)) set.add(9);
  if (/^m?2$/.test(q)) set.add(2);
  if (/6\/9|69/.test(q) || (/9|11|13/.test(body) && !/[b#+-]9/.test(q))) set.add(2);
  if (/11|13/.test(body) && minor) set.add(5);
  if (/13/.test(body)) set.add(9);
  for (const [, acc, d] of q.matchAll(/(?:add|Add|ADD)([b#]?)(\d+)/g)) {
    const base = { 2: 2, 4: 5, 6: 9, 9: 2, 10: 4, 11: 5, 13: 9, 7: 10, 5: 7 }[d] ?? 0;
    set.add(mod12(base + (acc === '#' ? 1 : acc === 'b' ? -1 : 0)));
  }
  for (const [, acc, d] of q.matchAll(/([b#+-])(9|11|13|6)/g)) {
    const base = { 9: 2, 11: 5, 13: 9, 6: 9 }[d];
    set.add(mod12(base + (acc === '#' || acc === '+' ? 1 : -1)));
  }
  const type = power ? 'power' : dim || half ? 'dim' : minor ? 'min' : aug ? 'aug' : sus ? 'sus' : 'maj';
  return {
    type,
    intervals: [...set].sort((a, b) => a - b),
    fifth,
    dominant: type !== 'min' && type !== 'dim' && set.has(10),
    major7: set.has(11),
  };
}

// ---------- Schreibweise ----------

function spellFrom(tonicName, steps, pc) {
  const letter = LETTERS[(LETTERS.indexOf(tonicName[0]) + steps) % 7];
  let diff = mod12(pc - LETTER_PC[letter]);
  if (diff > 6) diff -= 12;
  return simplify(diff === 0 ? letter : diff > 0 ? letter + '#'.repeat(diff) : letter + 'b'.repeat(-diff), pc);
}

function simplify(name, pc) {
  if (name.length > 2 || ['E#', 'B#', 'Cb', 'Fb'].includes(name)) {
    const plain = LETTERS.find(l => LETTER_PC[l] === pc);
    return plain || (name.includes('#') ? ['C#', 'D#', 'F#', 'G#', 'A#'] : ['Db', 'Eb', 'Gb', 'Ab', 'Bb']).find(n => notePc(n) === pc);
  }
  return name;
}

export const keyName = key => key.name || (key.minor ? MINOR_NAMES : MAJOR_NAMES)[key.pc];
export const keyLabel = (key, german) => noteLabel(keyName(key), german) + (key.minor ? 'm' : '');

/** Schreibt einen Akkordgrundton so, wie er in der Tonart üblich ist. */
export function spellRoot(pc, key, type = 'maj') {
  const tonic = keyName(key);
  const iv = mod12(pc - key.pc);
  const steps = key.minor ? MINOR_STEPS : MAJOR_STEPS;
  let deg = steps.indexOf(iv);
  if (deg < 0) {
    const leading = type === 'dim';
    deg = key.minor
      ? { 1: 1, 4: 2, 6: 3, 9: 5, 11: 6 }[iv]
      : { 1: leading ? 0 : 1, 3: leading ? 1 : 2, 6: 3, 8: leading ? 4 : 5, 10: 6 }[iv];
  }
  return spellFrom(tonic, deg, pc);
}

function spellBass(rootName, pc) {
  const iv = mod12(pc - notePc(rootName));
  const step = [0, 1, 1, 2, 2, 3, 4, 4, 4, 5, 6, 6][iv];
  return spellFrom(rootName, step, pc);
}

export const noteLabel = (name, german) => (!german ? name : name === 'B' ? 'H' : name === 'Bb' ? 'B' : name);

export function transposeKey(key, semis) {
  if (!mod12(semis)) return key;
  return { pc: mod12(key.pc + semis), minor: key.minor };
}

/** Transponiert einen Akkord. `key` ist die Zieltonart (für die Schreibweise). */
export function transposeChord(ch, semis, key) {
  if (!mod12(semis)) return ch;
  const type = chordInfo(ch.qual).type;
  const root = spellRoot(mod12(notePc(ch.root) + semis), key || { pc: mod12(notePc(ch.root) + semis), minor: false }, type);
  const bass = ch.bass ? spellBass(root, mod12(notePc(ch.bass) + semis)) : null;
  return { ...ch, root, bass };
}

export function simplifyChord(ch) {
  const info = chordInfo(ch.qual);
  const qual = info.type === 'min' ? 'm' : info.type === 'dim' ? 'dim' : info.type === 'aug' ? '+' : info.type === 'power' ? '5' : info.dominant && /^7/.test(ch.qual) ? '7' : '';
  return { ...ch, qual, bass: null };
}

export function chordText(ch, { german = false, numbers = false, key = null } = {}) {
  if (numbers && key) {
    const num = name => {
      const iv = mod12(notePc(name) - key.pc);
      return ['1', 'b2', '2', 'b3', '3', '4', '#4', '5', 'b6', '6', 'b7', '7'][iv];
    };
    const q = ch.qual.replace(/^min|^-/, 'm');
    return num(ch.root) + (/^\d/.test(q) ? '(' + q + ')' : q) + (ch.bass ? '/' + num(ch.bass) : '');
  }
  return noteLabel(ch.root, german) + ch.qual + (ch.bass ? '/' + noteLabel(ch.bass, german) : '');
}

// ---------- Tonart erkennen ----------

const FIT_MAJOR = {
  '0maj': 1.3, '5maj': 1, '7maj': 1.1, '9min': 0.9, '2min': 0.8, '4min': 0.6, '11dim': 0.5,
  '10maj': 0.45, '5min': 0.35, '2maj': 0.35, '4maj': 0.35, '9maj': 0.3, '8maj': 0.3, '3maj': 0.25, '7min': 0.2, '6dim': 0.2, '1dim': 0.1, '8dim': 0.2,
};
const FIT_MINOR = {
  '0min': 1.3, '5min': 1, '7min': 0.75, '7maj': 1.1, '8maj': 0.95, '10maj': 0.95, '3maj': 0.9, '2dim': 0.6, '11dim': 0.4,
  '5maj': 0.45, '1maj': 0.25, '0maj': 0.1, '10min': 0.1, '2min': 0.2, '2maj': 0.1, '9dim': 0.2,
};
const KS_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KS_MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

function correlation(a, b) {
  const ma = a.reduce((x, y) => x + y) / 12, mb = b.reduce((x, y) => x + y) / 12;
  let n = 0, da = 0, db = 0;
  for (let i = 0; i < 12; i++) {
    n += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  return da && db ? n / Math.sqrt(da * db) : 0;
}

/**
 * Bestimmt die Tonart.
 * @param {Array<Array<{root,qual,bass}>>} phrases Akkorde je Abschnitt in Spielreihenfolge
 * @param {number[]} [pitches] Tonhöhen aus Tabs (MIDI), falls vorhanden
 * @returns {{key, confidence:number, candidates:Array}|null}
 */
export function detectKey(phrases, pitches = []) {
  const all = phrases.flat();
  if (!all.length && pitches.length < 4) return null;
  const seq = all.map(c => {
    const info = chordInfo(c.qual);
    const type = info.type === 'sus' || info.type === 'power' || info.type === 'aug' ? 'maj' : info.type;
    return { pc: notePc(c.root), type, vague: info.type === 'power' || info.type === 'sus', dom: info.dominant, maj7: info.major7 };
  });
  const counts = new Map();
  for (const c of seq) {
    const id = `${c.pc}|${c.type}|${c.vague}|${c.dom}|${c.maj7}`;
    counts.set(id, { ...c, n: (counts.get(id)?.n || 0) + 1 });
  }
  const hist = new Array(12).fill(0);
  for (const p of pitches) hist[mod12(p)]++;
  const results = [];
  for (let pc = 0; pc < 12; pc++) {
    for (const minor of [false, true]) {
      const fit = minor ? FIT_MINOR : FIT_MAJOR;
      let score = 0;
      if (seq.length) {
        let total = 0;
        for (const c of counts.values()) {
          const w = Math.pow(c.n, 0.7);
          const iv = mod12(c.pc - pc);
          let f = fit[iv + c.type] ?? -0.5;
          if (c.vague) f = Math.max(f, fit[iv + 'min'] ?? -0.5);
          if (c.dom && iv === 7) f += 0.4;
          if (c.dom && iv === 0) f -= 0.25;
          if (c.maj7 && (iv === 0 || iv === 5) && !minor) f += 0.1;
          if (c.maj7 && iv === 7) f -= 0.5;
          score += w * f;
          total += w;
        }
        score /= total;
        const tonic = c => c && c.pc === pc && (c.vague || (c.type === 'min') === minor);
        if (tonic(seq[0])) score += 0.16;
        if (tonic(seq[seq.length - 1])) score += 0.22;
        const starts = phrases.filter(p => p.length);
        const lead = starts.filter(p => tonic({ pc: notePc(p[0].root), type: chordInfo(p[0].qual).type === 'min' ? 'min' : 'maj' })).length;
        score += 0.12 * (lead / starts.length);
        let cad = 0;
        for (let i = 1; i < seq.length; i++) if (tonic(seq[i]) && seq[i - 1].type === 'maj' && mod12(seq[i - 1].pc - pc) === 7) cad++;
        score += Math.min(0.15, (cad / seq.length) * 0.6);
      }
      if (pitches.length >= 4) {
        const ks = minor ? KS_MINOR : KS_MAJOR;
        let c = correlation(hist, ks.map((_, i) => ks[mod12(i - pc)]));
        if (mod12(pitches[0]) === pc) c += 0.06;
        if (mod12(pitches[pitches.length - 1]) === pc) c += 0.06;
        score += seq.length ? c * 0.15 : c;
      }
      results.push({ key: { pc, minor }, score });
    }
  }
  results.sort((a, b) => b.score - a.score);
  const gap = results[0].score - results[1].score;
  const key = { ...results[0].key };
  // F#/Gb und Eb-/D#-Moll so schreiben wie im Original
  const own = all.find(c => notePc(c.root) === key.pc);
  if (own && own.root !== keyName(key) && own.root.length === 2 && ['Gb', 'D#', 'Ab', 'C#'].includes(own.root)) {
    if ((own.root === 'Gb' && !key.minor) || (own.root === 'D#' && key.minor)) key.name = own.root;
  }
  return { key, score: results[0].score, confidence: Math.max(0, Math.min(1, gap / 0.2)), candidates: results.slice(0, 4).map(r => r.key) };
}

export function parseKey(text, german = false) {
  const m = /^\s*([A-Ha-h])(#|b|♯|♭|is|es|s)?\s*[- ]?\s*(m(?!aj)|min(?:or)?|moll|Moll|major|maj|dur|Dur)?\b/.exec(text);
  if (!m) return null;
  const minor = /^(?:m(?!aj)|min|moll)/i.test(m[3] || '') || (!m[3] && m[1] === m[1].toLowerCase());
  const name = readNote(m[1], m[2], german);
  const pc = notePc(name);
  const key = { pc, minor };
  if (keyName(key) !== name && !['E#', 'B#', 'Cb', 'Fb'].includes(name)) key.name = name;
  return key;
}
