// Einfügen und Korrigieren. Links der Text mit Zeilentyp, rechts das fertige Blatt.
// Alles in der Vorschau ist antippbar: Akkorde ändern, verschieben, neu setzen.
import { h, btn, textBtn, icon, popup, menu, toast, segmented, askText, ask } from './dom.js';
import { put, get, settings } from '../store.js';
import { songFromText, buildSong, classify, chooseKey } from '../model.js';
import { readability, writePair } from '../core/parser.js';
import { parseChord, keyLabel, spellRoot, noteLabel, mod12 } from '../core/theory.js';
import { renderFlow } from './sheet.js';
import { keySelect } from './keypanel.js';
import { diagram } from './chords.js';
import { voicings } from '../core/voicings.js';
import { go } from '../nav.js';

const TYPES = {
  section: ['Teil', 'Überschrift eines Abschnitts'], chords: ['Akkorde', 'Akkorde über der nächsten Textzeile'], lyrics: ['Text', 'Liedtext'],
  inline: ['Inline', 'Akkorde in [Klammern] im Text'], tab: ['Tab', 'Saitenzeile'], note: ['Notiz', 'Hinweis oder Zählzeile'], skip: ['Weg', 'Wird nicht angezeigt'], blank: ['', 'Leerzeile'],
};
const LH = 30;

export function editor(root, { id, folder }) {
  const old = id && get('songs', id);
  if (id && !old) { go('/'); return () => {}; }
  const song = old
    ? structuredClone(old)
    : { ...songFromText('').song, folder: folder || null };
  let rows = old ? song.text.split('\n').map((t, i) => ({ t, type: song.types[i] || null })) : [];
  let issues = new Map(), issueAt = -1, undo = [], started = !!old, dirty = false, guessed = false, cand = [];

  const val = () => rows.map(r => r.t).join('\n');
  const opts = () => ({ german: song.german, lower: song.lower });

  // ---------- Gerüst ----------
  const fld = (key, label, attrs = {}) => h('label.fld', { for: 'm-' + key }, label, h('input', { id: 'm-' + key, type: 'text', autocomplete: 'off', ...attrs, value: song[key] ?? '', oninput: e => { song[key] = attrs.type === 'number' ? +e.target.value || null : e.target.value; dirty = true; } }));
  const metaRow = h('div.meta');
  const area = h('textarea.code', { spellcheck: false, autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off', wrap: 'off', 'aria-label': 'Liedtext mit Akkorden' });
  const gutter = h('div.gut'), tint = h('div.tint', { 'aria-hidden': 'true' }), veil = h('div.veil', { 'aria-hidden': 'true' });
  const code = h('div.codebox.scroll', {}, h('div.codein', {}, gutter, h('div.codewrap', {}, tint, area, veil)));
  const prev = h('div.prev.scroll');
  const sum = h('div.sum', { role: 'status' });
  const panes = h('div.panes', {}, code, prev);
  const undoBtn = btn('undo-2', 'Rückgängig', () => { const u = undo.pop(); if (u) { rows = u.rows; song.german = u.german; refresh(); } });
  const bar = h('header.pbar', {},
    btn('chevron-left', 'Zurück', leave),
    h('div.ttl', {}, h('h1', {}, old ? 'Bearbeiten' : 'Neues Lied')),
    undoBtn,
    btn('ellipsis', 'Mehr', e => menu(e.currentTarget, 'Text', [
      ['repeat', 'Alles neu erkennen', () => { snap(); load(val()); }],
      ['clipboard-paste', 'Durch Zwischenablage ersetzen', () => { snap(); pasteClip(); }],
      ['trash-2', 'Ignorierte Zeilen löschen', () => { snap(); rows = rows.filter(r => r.type !== 'skip'); refresh(); }],
    ])),
    textBtn('Speichern', save, { class: 'main' }),
  );
  root.className = 'editor';
  const switcher = segmented([['code', 'Text'], ['prev', 'Vorschau']], 'prev', v => { panes.dataset.show = v; }, 'Ansicht');
  switcher.classList.add('switch');
  panes.dataset.show = 'prev';

  const drop = h('textarea.drop', { 'aria-label': 'Lied hier einfügen', placeholder: 'Oder hier lange drücken und „Einfügen“ wählen', id: 'drop' });
  const file = h('input', { type: 'file', hidden: true, accept: '.txt,.cho,.crd,.chopro,.chordpro,.pro,.tab,text/plain', onchange: async () => { if (file.files[0]) load(await file.files[0].text()); } });
  const start = h('div.start', {},
    h('h2', {}, 'Lied einfügen'),
    h('p', {}, 'Kopiere Akkorde und Text oder einen Tab im Browser und füge alles hier ein. Titel, Abschnitte, Akkorde, Tabs, Kapo und Tonart werden erkannt.'),
    h('div.two', {}, textBtn('Aus Zwischenablage einfügen', () => pasteClip(), { class: 'main big' }, 'clipboard-paste'), textBtn('Datei wählen', () => file.click(), { class: 'big' }, 'file-up'), file),
    drop,
    h('button.link', { type: 'button', onclick: () => { started = true; rows = [{ t: '[Strophe 1]', type: 'section' }, { t: '', type: null }]; refresh(); area.focus(); } }, 'Lieber selbst schreiben'));

  const onPaste = e => {
    const plain = e.clipboardData.getData('text/plain'), html = e.clipboardData.getData('text/html');
    const whole = e.target === drop || !area.value.trim() || (area.selectionStart === 0 && area.selectionEnd === area.value.length);
    if (!whole) return;
    e.preventDefault();
    snap();
    load(best(plain, html));
  };
  drop.addEventListener('paste', onPaste);
  drop.addEventListener('input', () => { if (drop.value.includes('\n')) load(drop.value); });
  area.addEventListener('paste', onPaste);

  async function pasteClip() {
    try {
      let plain = '', html = '';
      if (navigator.clipboard.read) {
        for (const it of await navigator.clipboard.read()) {
          if (it.types.includes('text/plain')) plain = await (await it.getType('text/plain')).text();
          if (it.types.includes('text/html')) html = await (await it.getType('text/html')).text();
        }
      } else plain = await navigator.clipboard.readText();
      if (!plain && !html) return toast('Die Zwischenablage enthält keinen Text.');
      load(best(plain, html));
    } catch {
      toast('Kein Zugriff auf die Zwischenablage. Drücke lange ins Feld und wähle „Einfügen“.');
      drop.focus();
    }
  }

  function load(raw, force) {
    if (!raw.trim()) return toast('Da ist kein Text drin.');
    const { song: s, result, key } = songFromText(raw, force);
    started = dirty = true;
    rows = s.text.split('\n').map((t, i) => ({ t, type: s.types[i] }));
    Object.assign(song, { german: s.german, lower: s.lower, tuning: s.tuning || song.tuning });
    if (!song.title) song.title = s.title;
    if (!song.artist) song.artist = s.artist;
    if (s.capo && !old) { song.capo = s.capo; song.view = { shift: 0, capo: s.capo }; }
    song.tempo ??= s.tempo;
    if (s.time !== '4/4') song.time = s.time;
    song.meta = result.meta;
    if (song.keyAuto !== false) song.key = key.key;
    cand = key.candidates;
    guessed = result.germanGuessed;
    issues = new Map(result.issues.map(i => [rows[i.line], i.msg]));
    if (result.meta.titleUnsure) guessed = guessed || false;
    refresh();
    prev.scrollTop = 0;
    code.scrollTop = Math.max(0, rows.findIndex(r => r.type !== 'skip' && r.type !== 'blank')) * LH;
  }

  // ---------- Zustand ----------
  function snap() { undo.push({ rows: rows.map(r => ({ ...r })), german: song.german }); if (undo.length > 60) undo.shift(); }

  function reclass() {
    const types = classify(rows.map(r => r.t), opts(), rows.map(r => r.type || undefined));
    rows.forEach((r, i) => (r.type = types[i]));
  }

  area.addEventListener('input', () => {
    if (!undo.length || Date.now() - (undo.at || 0) > 1200) snap();
    undo.at = Date.now();
    const next = area.value.split('\n');
    let a = 0, z = 0;
    while (a < rows.length && a < next.length && rows[a].t === next[a]) a++;
    while (z < rows.length - a && z < next.length - a && rows[rows.length - 1 - z].t === next[next.length - 1 - z]) z++;
    const mid = next.slice(a, next.length - z).map((t, i, arr) => {
      const was = rows[a + i];
      // selbst gesetzte Typen bleiben beim Tippen erhalten
      return { t, type: was?.fixed && t.trim() && arr.length === rows.length - a - z ? was.type : null, fixed: was?.fixed };
    });
    rows = [...rows.slice(0, a), ...mid, ...rows.slice(rows.length - z)];
    refresh(true);
  });

  function current() { return { ...song, text: val(), types: rows.map(r => r.type) }; }

  function refresh(typing) {
    dirty = true;
    bar.classList.toggle('empty', !started);
    if (!started) { root.replaceChildren(bar, start); undoBtn.hidden = true; return; }
    if (!panes.isConnected) root.replaceChildren(bar, metaRow, sum, switcher, panes);
    undoBtn.hidden = !undo.length;
    reclass();
    if (!typing) area.value = val();
    const n = rows.length;
    area.style.height = tint.style.height = n * LH + 24 + 'px';
    gutter.replaceChildren(...rows.map((r, i) => h('button', {
      type: 'button', class: `g-${r.type}${issues.has(r) ? ' warn' : ''}`, tabindex: r.type === 'blank' ? -1 : 0,
      'aria-label': `Zeile ${i + 1}: ${TYPES[r.type][0] || 'leer'}. Typ ändern`, onclick: e => pickType(i, e.currentTarget),
    }, TYPES[r.type][0])));
    tint.replaceChildren(...rows.map(r => h('i', { class: `g-${r.type}${issues.has(r) ? ' warn' : ''}` })));
    veil.replaceChildren(...rows.map(r => h('i', { class: `g-${r.type}` })));
    paint();
  }

  let b;
  function paint() {
    const cur = current();
    b = buildSong(cur);
    if (song.keyAuto !== false) {
      const k = chooseKey(b, { ...(song.meta || {}), capo: song.capo, tuning: song.tuning });
      song.key = k.key;
      cand = k.candidates;
    }
    drawMeta();
    drawSum();
    const view = { semis: 0, shapeKey: song.key };
    const o = { tap: true, tabCols: Math.max(40, Math.floor((prev.clientWidth - 48) / 8.6)), numbers: false, simple: false, onhead: sectionPanel };
    const top = prev.scrollTop;
    // In der Vorschau steht jeder Teil einmal, in der Reihenfolge des Textes
    prev.replaceChildren(h('div.flow.edit', {}, renderFlow(cur, b.sections.map(sec => ({ key: sec.key, sec, repeat: sec.repeat })), view, o)));
    prev.scrollTop = top;
  }

  function drawMeta() {
    if (document.activeElement && metaRow.contains(document.activeElement) && metaRow.childElementCount) {
      const k = metaRow.querySelector('#m-key');
      if (k && k !== document.activeElement) k.value = song.key ? `${song.key.pc},${song.key.minor ? 1 : 0}` : '';
      return;
    }
    metaRow.replaceChildren(
      fld('title', 'Titel', { placeholder: 'Titel' }),
      btn('arrow-left-right', 'Titel und Interpret tauschen', () => { [song.title, song.artist] = [song.artist, song.title]; drawMeta(); }),
      fld('artist', 'Interpret', { placeholder: 'Interpret' }),
      h('label.fld.nar', { for: 'm-key' }, 'Tonart', keySelect(song.key, k => { song.key = k; song.keyAuto = !k; dirty = true; paint(); }, 'm-key')),
      h('label.fld.nar', { for: 'm-capo' }, 'Kapo', (() => {
        const s = h('select', { id: 'm-capo', onchange: () => { const d = +s.value; if (!old || (song.view?.shift === 0 && song.view?.capo === song.capo)) song.view = { shift: 0, capo: d }; song.capo = d; dirty = true; paint(); } });
        for (let i = 0; i < 12; i++) s.append(h('option', { value: String(i) }, i ? String(i) : 'ohne'));
        s.value = String(song.capo || 0);
        return s;
      })()),
      (() => { const f = fld('tempo', 'Tempo', { type: 'number', inputMode: 'numeric', placeholder: 'bpm' }); f.classList.add('nar'); return f; })(),
      h('label.fld.nar', { for: 'm-time' }, 'Takt', (() => {
        const s = h('select', { id: 'm-time', onchange: () => { song.time = s.value; dirty = true; } });
        for (const t of new Set(['4/4', '3/4', '6/8', '2/4', '12/8', '5/4', song.time || '4/4'])) s.append(h('option', { value: t }, t));
        s.value = song.time || '4/4';
        return s;
      })()),
      h('label.fld.nar', { for: 'm-b' }, 'B bedeutet', (() => {
        const s = h('select', { id: 'm-b', onchange: () => { snap(); song.german = s.value === 'de'; rows.forEach(r => { if (!r.fixed && ['chords', 'lyrics'].includes(r.type)) r.type = null; }); refresh(); } });
        s.append(h('option', { value: 'int' }, 'H'), h('option', { value: 'de' }, 'B♭'));
        s.value = song.german ? 'de' : 'int';
        return s;
      })()),
    );
  }

  function drawSum() {
    const count = t => rows.filter(r => r.type === t).length;
    const chords = b.sections.flatMap(s => s.blocks.flatMap(x => (x.chords || x.tokens || []).filter(c => c.ch))).length;
    const tabs = b.sections.flatMap(s => s.blocks.filter(x => x.kind === 'tab')).length;
    const pl = (n, a, z) => `${n} ${n === 1 ? a : z}`;
    const list = rows.map((r, i) => (issues.has(r) ? i : -1)).filter(i => i >= 0);
    const bare = missing();
    sum.replaceChildren(...[
      h('span', {}, [pl(b.sections.length, 'Teil', 'Teile'), pl(chords, 'Akkord', 'Akkorde'), tabs && pl(tabs, 'Tab', 'Tabs'), song.key && `Tonart ${keyLabel(song.key, settings.german)}`, count('skip') && pl(count('skip'), 'Zeile ignoriert', 'Zeilen ignoriert')].filter(Boolean).join(' · ')),
      list.length ? h('button.chk', { type: 'button', onclick: () => { issueAt = (issueAt + 1) % list.length; showLine(list[issueAt]); toast(issues.get(rows[list[issueAt]])); } }, icon('circle-alert'), pl(list.length, 'Stelle prüfen', 'Stellen prüfen')) : null,
      guessed ? h('span.mut', {}, 'B ist hier als B♭ gelesen') : null,
      bare ? h('button.chk.soft', { type: 'button', onclick: () => { snap(); copyChords(bare.from, bare.to); } }, icon('copy'), `Akkorde aus ${bare.from.name} für ${bare.to.name} übernehmen`) : null,
    ].filter(Boolean));
  }

  function showLine(i) {
    panes.dataset.show = 'code';
    [...switcher.children].forEach((c, k) => c.setAttribute('aria-pressed', String(k === 0)));
    code.scrollTo({ top: i * LH - code.clientHeight / 3, behavior: 'smooth' });
  }

  function pickType(i, anchor) {
    const set = type => { snap(); rows[i].type = type; rows[i].fixed = true; issues.delete(rows[i]); refresh(); };
    const items = Object.entries(TYPES).filter(([k]) => k !== 'blank').map(([k, [name, hint]]) =>
      h('button', { type: 'button', 'aria-pressed': String(rows[i].type === k), class: `g-${k}`, onclick: () => { d.closeUp(); if (k === 'section' && !/^\s*\[/.test(rows[i].t)) rows[i].t = `[${rows[i].t.trim().replace(/:$/, '') || 'Strophe'}]`; set(k); } }, h('b', {}, name), h('small', {}, hint)));
    const d = popup({
      title: `Zeile ${i + 1}`, anchor,
      body: [issues.has(rows[i]) && h('div.hint', {}, h('p', {}, issues.get(rows[i]))), h('div.types', {}, items),
        h('div.two', {}, issues.has(rows[i]) && textBtn('Passt so', () => { issues.delete(rows[i]); d.closeUp(); refresh(); }, {}, 'check'), textBtn('Teil davor beginnen', () => { d.closeUp(); snap(); rows.splice(i, 0, { t: '[Strophe]', type: 'section', fixed: true }); refresh(); }, {}, 'plus'))],
    });
  }

  // ---------- Abschnitte ----------
  const lineCount = s => s.blocks.filter(x => ['pair', 'lyrics'].includes(x.kind)).length;
  const hasChords = s => s.blocks.some(x => x.kind === 'pair' || x.kind === 'chords');
  function missing() {
    for (const to of b.sections) {
      if (hasChords(to) || !lineCount(to) || to.blocks.some(x => x.kind === 'tab')) continue;
      const from = b.sections.find(s => s !== to && s.type === to.type && s.blocks.some(x => x.kind === 'pair'));
      if (from) return { from, to };
    }
    return null;
  }

  /** Überträgt die Akkorde Zeile für Zeile, ausgerichtet an den Wortanfängen. */
  function copyChords(from, to) {
    const src = from.blocks.filter(x => ['pair', 'lyrics'].includes(x.kind)), dst = to.blocks.filter(x => x.kind === 'lyrics');
    const words = s => [...s.matchAll(/\S+/g)].map(m => m.index);
    [...dst].reverse().forEach((d, r) => {
      const s = src[(dst.length - 1 - r) % src.length];
      if (s?.kind !== 'pair') return;
      const a = words(s.lyric), z = words(d.text);
      if (!z.length) return;
      const chords = s.chords.map(c => {
        let w = a.findLastIndex(x => x <= c.at);
        if (w < 0) w = 0;
        const off = Math.max(0, c.at - (a[w] ?? 0));
        const k = a.length > 1 ? Math.round((w * (z.length - 1)) / (a.length - 1)) : 0;
        return { at: c.at >= s.lyric.length ? d.text.length + 1 : z[k] + (a.length === z.length ? off : 0), text: c.text };
      });
      chords.sort((x, y) => x.at - y.at).forEach((c, i, l) => { if (i && c.at <= l[i - 1].at) c.at = l[i - 1].at + 1; });
      const w = writePair(chords, d.text);
      rows.splice(d.line, 1, ...w.lines.map((t, i) => ({ t, type: w.types[i] })));
    });
    refresh();
    toast(`Akkorde übernommen. Bitte die Positionen in ${to.name} kurz prüfen.`);
  }

  function sectionPanel(sec, anchor) {
    const i = sec.line;
    if (i < 0) { snap(); rows.unshift({ t: '[Strophe 1]', type: 'section', fixed: true }); return refresh(); }
    const rename = name => { d.closeUp(); snap(); rows[i] = { t: `[${name}]`, type: 'section', fixed: true }; refresh(); };
    const num = b.sections.filter(s => s.type === 'verse').length + 1;
    const from = b.sections.filter(s => s !== sec && s.blocks.some(x => x.kind === 'pair'));
    const d = popup({
      title: sec.name, anchor,
      body: [
        h('div.chips', {}, ['Intro', 'Strophe 1', 'Strophe 2', num > 2 && `Strophe ${num}`, 'Pre-Chorus', 'Refrain', 'Bridge', 'Solo', 'Zwischenspiel', 'Riff', 'Outro'].filter(Boolean).map(n => h('button', { type: 'button', onclick: () => rename(n) }, n))),
        h('div.menu', {},
          h('button', { type: 'button', onclick: async () => { d.closeUp(); const n = await askText({ title: 'Name des Teils', value: sec.name }); if (n) rename(n); } }, icon('pencil'), 'Eigener Name'),
          !hasChords(sec) && lineCount(sec) ? from.slice(0, 4).map(s => h('button', { type: 'button', onclick: () => { d.closeUp(); snap(); copyChords(s, sec); } }, icon('copy'), `Akkorde aus ${s.name} übernehmen`)) : null,
          h('button', { type: 'button', onclick: () => { d.closeUp(); snap(); rows.splice(i, 1); refresh(); } }, icon('x'), 'Überschrift entfernen')),
      ],
    });
  }

  // ---------- Akkorde in der Vorschau ----------
  function rewrite(block, chords) {
    snap();
    if (block.kind === 'pair') {
      const w = writePair(chords, block.lyric, block.inline);
      rows.splice(block.line, block.inline ? 1 : 2, ...w.lines.map((t, i) => ({ t, type: w.types[i] })));
    } else if (block.kind === 'lyrics') {
      const w = writePair(chords, block.text);
      rows.splice(block.line, 1, ...w.lines.map((t, i) => ({ t, type: w.types[i] })));
    } else if (block.kind === 'chords') {
      const t = block.inline ? chords.map(c => `[${c.text}]`).join(' ') : chords.reduce((s, c) => s.padEnd(s.length ? Math.max(s.length + 1, c.at) : c.at) + c.text, '');
      rows[block.line] = { t, type: t.trim() ? rows[block.line].type : 'blank' };
    }
    refresh();
  }
  const listOf = block => (block.chords || block.tokens || []).map(c => ({ at: c.at ?? c.col, text: c.text, ch: c.ch }));

  function chordEditor(line, idx, fresh) {
    const find = () => b.sections.flatMap(s => s.blocks).find(x => x.line === line && (x.chords || x.tokens));
    let block = find();
    if (!block) return;
    const used = [...new Set(b.sections.flatMap(s => s.blocks.flatMap(x => (x.chords || x.tokens || []).filter(c => c.ch).map(c => c.text.replace(/[()*,]/g, '')))))];
    const key = song.key, diat = [];
    if (key) {
      const deg = key.minor ? [[0, 'm'], [3, ''], [5, 'm'], [7, 'm'], [7, '7'], [8, ''], [10, '']] : [[0, ''], [2, 'm'], [4, 'm'], [5, ''], [7, ''], [9, 'm'], [10, '']];
      for (const [iv, q] of deg) diat.push(noteLabel(spellRoot(mod12(key.pc + iv), key), song.german) + q);
    }
    const input = h('input', { type: 'text', id: 'ch-in', value: fresh ? '' : listOf(block)[idx]?.text || '', autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off', spellcheck: false, placeholder: 'z. B. F#m7' });
    const pic = h('div.voic');
    const show = () => { const c = parseChord(input.value.trim(), opts()); const v = c && voicings(c)[0]; pic.replaceChildren(v ? diagram(v) : ''); input.setAttribute('aria-invalid', String(!!input.value.trim() && !c)); };
    const setText = t => { const l = listOf(block); if (!t.trim() || !l[idx] || l[idx].text === t.trim()) return; const raw = l[idx].text === '?'; l[idx].text = t.trim(); rewrite(block, l); if (raw) undo.pop(); block = find(); input.value = t.trim(); show(); mark(); };
    const shift = d => {
      const l = listOf(block), c = l[idx];
      if (!c) return;
      const at = c.at + d;
      if (at < 0 || l.some((x, i) => i !== idx && x.at === at)) return;
      c.at = at;
      l.sort((x, y) => x.at - y.at);
      idx = l.indexOf(c);
      rewrite(block, l);
      block = find();
      mark();
    };
    const mark = () => prev.querySelectorAll('.c').forEach(el => el.classList.toggle('cur', !!block && (block.chords || block.tokens)?.[idx] === el._tok));
    const pick = list => h('div.chips', {}, list.map(t => h('button', { type: 'button', onclick: () => { setText(t); if (fresh) d.closeUp(); } }, t)));
    input.addEventListener('input', show);
    input.addEventListener('change', () => { if (input.value.trim()) setText(input.value); });
    input.addEventListener('keydown', e => { if (e.key === 'Enter') { setText(input.value); d.closeUp(); } });
    const d = popup({
      title: fresh ? 'Akkord setzen' : 'Akkord ändern', side: true,
      body: h('div.vp', {},
        h('div.two.top', {}, h('label.fld', { for: 'ch-in' }, 'Akkord', input), pic),
        used.length ? [h('h3', {}, 'In diesem Lied'), pick(used.slice(0, 14))] : null,
        diat.length ? [h('h3', {}, `Passend zu ${keyLabel(key, song.german)}`), pick(diat)] : null,
        block.kind === 'pair' ? h('div.move', {}, btn('chevron-left', 'Ein Zeichen nach links', () => shift(-1)), h('span', {}, 'Position'), btn('chevron-right', 'Ein Zeichen nach rechts', () => shift(1))) : null),
      actions: [textBtn('Akkord löschen', () => { rewrite(block, listOf(block).filter((_, i) => i !== idx)); d.closeUp(); }, { class: 'danger' }, 'trash-2'), textBtn('Fertig', () => d.closeUp(), { class: 'main' })],
      onclose: () => {
        // leer gelassener neuer Akkord verschwindet wieder
        prev.querySelector('.c.cur')?.classList.remove('cur');
        const bl = find(), l = bl && listOf(bl);
        if (l?.[idx]?.text === '?') { rewrite(bl, l.filter((_, i) => i !== idx)); undo.splice(-2); }
      },
    });
    show();
    mark();
    if (fresh) input.focus();
  }

  prev.addEventListener('click', e => {
    const c = e.target.closest('.c');
    const lineEl = e.target.closest('.ln');
    const block = lineEl?._block;
    if (c && block) {
      const list = block.chords || block.tokens;
      const idx = list.indexOf(c._tok);
      if (idx >= 0) return chordEditor(block.line, idx);
    }
    if (!block || !['pair', 'lyrics'].includes(block.kind)) return;
    const pos = document.caretRangeFromPoint?.(e.clientX, e.clientY) || (() => { const p = document.caretPositionFromPoint?.(e.clientX, e.clientY); return p && { startContainer: p.offsetNode, startOffset: p.offset }; })();
    if (!pos || !lineEl.contains(pos.startContainer)) return;
    const s = pos.startContainer.parentElement.closest('[data-at]');
    if (!s) return;
    const text = block.lyric ?? block.text;
    let at = +s.dataset.at + (pos.startContainer.nodeType === 3 ? pos.startOffset : 0);
    // auf den Wortanfang springen, wenn nah dran getippt wurde
    const ws = text.lastIndexOf(' ', Math.max(0, at - 1)) + 1;
    if (at - ws <= 2) at = ws;
    const list = block.kind === 'pair' ? listOf(block) : [];
    if (list.some(x => x.at === at)) return;
    const neu = { at, text: '?' };
    list.push(neu);
    list.sort((x, y) => x.at - y.at);
    const line = block.line;
    rewrite(block, list);
    chordEditor(line, list.indexOf(neu), true);
  });

  // ---------- Speichern ----------
  async function save() {
    if (!val().trim()) return toast('Füge zuerst ein Lied ein.');
    const next = { ...song, text: val(), types: rows.map(r => r.type), title: song.title?.trim() || 'Ohne Titel', artist: (song.artist || '').trim(), check: rows.filter(r => issues.has(r)).length };
    delete next.meta;
    if (old) {
      // Ablauf mitnehmen, wenn Teile umbenannt wurden
      const was = buildSong(old).sections, now = buildSong(next).sections;
      const map = new Map(was.map((s, i) => [s.key, now.some(n => n.key === s.key) ? s.key : was.length === now.length ? now[i].key : null]));
      const fix = order => order && order.map(o => ({ ...o, key: map.get(o.key) })).filter(o => o.key);
      next.order = fix(next.order);
      next.cues = Object.fromEntries(Object.entries(next.cues || {}).map(([k, v]) => [map.get(k), v]).filter(([k]) => k));
    }
    await put('songs', next);
    dirty = false;
    toast('Gespeichert');
    const from = history.state?.from;
    go(from && from !== '/new' && old ? from : `/song/${next.id}`, { replace: true, from: next.folder ? `/f/${next.folder}` : '/' });
  }
  async function leave() {
    if (dirty && val().trim() && !(await ask({ title: 'Änderungen verwerfen?', text: 'Dieses Lied ist noch nicht gespeichert.', ok: 'Verwerfen', danger: true }))) return;
    go(history.state?.from || (old ? `/song/${id}` : '/'), { replace: true });
  }

  refresh();
  dirty = false;
  const ro = new ResizeObserver(() => { if (started && panes.isConnected) paint(); });
  ro.observe(root);
  return () => ro.disconnect();
}

// ---------- Zwischenablage ----------

/** Formatierte Zwischenablage in Text umwandeln, Abstände und Zeilen bleiben erhalten. */
export function htmlToText(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script,style,head').forEach(x => x.remove());
  let out = '';
  const walk = (n, pre) => {
    if (n.nodeType === 3) { out += pre ? n.data : n.data.replace(/[\r\n\t ]+/g, ' '); return; }
    if (n.nodeType !== 1) return;
    if (n.tagName === 'BR') { out += '\n'; return; }
    const p = pre || n.tagName === 'PRE' || /white-space:\s*(?:pre|break-spaces)/i.test(n.getAttribute('style') || '');
    const block = /^(?:DIV|P|LI|TR|H\d|PRE|SECTION|ARTICLE|UL|OL|TABLE|BLOCKQUOTE)$/.test(n.tagName);
    if (block && out && !out.endsWith('\n')) out += '\n';
    n.childNodes.forEach(c => walk(c, p));
    if (block && !out.endsWith('\n')) out += '\n';
    if (n.tagName === 'P') out += '\n';
  };
  walk(doc.body, false);
  return out;
}

export function best(plain, html) {
  if (!html) return plain;
  const alt = htmlToText(html);
  if (!plain) return alt;
  return readability(alt) > readability(plain) ? alt : plain;
}
