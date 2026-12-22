// Bibliothek: Seitenleiste, Lieder, Ordner, Setlists.
import { h, btn, textBtn, icon, popup, menu, toast, ask, askText, sortable, grip, moveItem, stepper } from './dom.js';
import { all, get, put, putMany, remove, settings, saveSettings, backup, uid, restore } from '../store.js';
import { songFromText, viewOf, built, asText } from '../model.js';
import { keyLabel } from '../core/theory.js';
import { keyPanel } from './keypanel.js';
import { tunerPopup, metronomePopup } from './tools.js';
import { shareText, printSet, printSong } from './share.js';
import { settingsPage } from './settings.js';
import { go } from '../nav.js';

const byName = (a, b) => (a.name || a.title).localeCompare(b.name || b.title, 'de', { numeric: true, sensitivity: 'base' });
const folders = (kind, parent = null) => all('folders').filter(f => f.kind === kind && (f.parent || null) === parent).sort(byName);
const inside = id => { const ids = new Set([id]); let grew = true; while (grew) { grew = false; for (const f of all('folders')) if (ids.has(f.parent) && !ids.has(f.id)) { ids.add(f.id); grew = true; } } return ids; };
const pl = (n, a, z) => `${n} ${n === 1 ? a : z}`;
const date = d => (d ? new Date(d + 'T12:00').toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : '');
let query = '', sort = 'title', open = new Set();

export async function importFiles(files, folder) {
  let n = 0, check = 0;
  const list = [];
  for (const f of files) {
    const text = await f.text();
    if (/\.json$/i.test(f.name) || /^\s*\{\s*"app"\s*:/.test(text)) {
      try { const r = await restore(text); toast(`${pl(r.songs, 'Lied', 'Lieder')} und ${pl(r.sets, 'Set', 'Sets')} übernommen`); } catch (e) { toast(e.message.includes('JSON') ? 'Diese Datei ist beschädigt oder keine Sicherung.' : e.message); }
      continue;
    }
    if (!text.trim()) continue;
    const { song, result } = songFromText(text);
    song.title ||= f.name.replace(/\.[^.]+$/, '');
    song.folder = folder || null;
    song.check = result.issues.length;
    song.id = uid();
    song.created = song.updated = Date.now();
    list.push(song);
    n++;
    if (song.check) check++;
  }
  if (list.length) await putMany('songs', list);
  if (n) toast(`${pl(n, 'Lied', 'Lieder')} importiert${check ? `, ${check} davon bitte prüfen` : ''}`);
  return list;
}

export function pickFolder(kind, title, anchor, exclude) {
  return new Promise(res => {
    let out;
    const pick = id => { out = id; d.closeUp(); };
    const list = (parent, depth) => folders(kind, parent).filter(f => !exclude?.has(f.id)).flatMap(f => [
      h('button', { type: 'button', style: `padding-left:${16 + depth * 22}px`, onclick: () => pick(f.id) }, icon('folder'), f.name), ...list(f.id, depth + 1)]);
    const d = popup({
      title, anchor,
      body: h('div.menu', {}, h('button', { type: 'button', onclick: () => pick(null) }, icon('x'), 'Kein Ordner'), list(null, 0),
        h('button', { type: 'button', onclick: async () => { const n = await askText({ title: 'Neuer Ordner', label: 'Name' }); if (n) { const f = await put('folders', { name: n, kind, parent: null }); pick(f.id); } } }, icon('folder-plus'), 'Neuer Ordner')),
      onclose: () => res(out),
    });
  });
}

export function pickSet(anchor, songs) {
  const add = async set => {
    set.items.push(...songs.map(s => ({ song: s.id })));
    await put('sets', set);
    d.closeUp();
    toast(`${songs.length === 1 ? `„${songs[0].title}“` : pl(songs.length, 'Lied', 'Lieder')} zu „${set.name}“ hinzugefügt`, 'Öffnen', () => go(`/set/${set.id}`));
  };
  const list = all('sets').sort((a, b) => (b.updated || 0) - (a.updated || 0));
  const d = popup({
    title: 'Zu Setlist hinzufügen', anchor,
    body: h('div.menu', {}, list.map(s => h('button', { type: 'button', onclick: () => add(s) }, icon('list-music'), h('span', {}, s.name, h('small', {}, [date(s.date), pl(s.items.length, 'Eintrag', 'Einträge')].filter(Boolean).join(' · '))))),
      h('button', { type: 'button', onclick: async () => { const n = await askText({ title: 'Neue Setlist', label: 'Name' }); if (n) add({ id: uid(), name: n, items: [], folder: null, date: '' }); } }, icon('plus'), 'Neue Setlist')),
  });
}

function songMenu(song, anchor) {
  menu(anchor, song.title, [
    ['pencil', 'Bearbeiten', () => go(`/edit/${song.id}`, { from: location.hash.slice(1) })],
    ['list-music', 'Zu Setlist hinzufügen', () => pickSet(anchor, [song])],
    ['folder', 'In Ordner verschieben', async () => { const f = await pickFolder('songs', 'Verschieben nach', anchor); if (f !== undefined) { song.folder = f; put('songs', song); } }],
    ['star', song.fav ? 'Aus Favoriten entfernen' : 'Zu Favoriten', () => { song.fav = !song.fav; put('songs', song); }],
    ['copy', 'Duplizieren', () => put('songs', { ...structuredClone(song), id: uid(), title: song.title + ' (Kopie)', created: Date.now() })],
    ['share', 'Als Text teilen', () => shareText(song.title, asText(song), 'txt')],
    ['printer', 'Drucken oder PDF', () => printSong(song)],
    ['trash-2', 'Löschen', () => deleteSongs([song]), 'danger'],
  ]);
}

async function deleteSongs(songs) {
  const used = all('sets').filter(s => s.items.some(i => songs.some(x => x.id === i.song)));
  if ((songs.length > 1 || used.length) && !(await ask({
    title: songs.length === 1 ? 'Lied löschen?' : `${songs.length} Lieder löschen?`,
    text: used.length ? `Es wird auch aus ${used.length === 1 ? `der Setlist „${used[0].name}“` : used.length + ' Setlists'} entfernt.` : 'Du kannst das direkt danach rückgängig machen.', ok: 'Löschen', danger: true,
  }))) return;
  const before = used.map(s => ({ s, items: s.items.slice() }));
  for (const s of used) { s.items = s.items.filter(i => !songs.some(x => x.id === i.song)); await put('sets', s); }
  for (const s of songs) await remove('songs', s.id);
  toast(songs.length === 1 ? `„${songs[0].title}“ gelöscht` : `${songs.length} Lieder gelöscht`, 'Rückgängig', async () => {
    await putMany('songs', songs);
    for (const { s, items } of before) { s.items = items; await put('sets', s); }
  });
}

const keyChip = (song, item) => {
  const v = viewOf(song, item);
  return h('span.keychip', {}, h('b', {}, v.soundKey ? keyLabel(v.soundKey, settings.german) : '–'), v.capo ? h('small', {}, `Kapo ${v.capo}`) : null);
};

export function library(root, route) {
  root.className = 'lib';
  const side = h('nav.side', { 'aria-label': 'Bibliothek' });
  const main = h('main.content');
  root.replaceChildren(side, h('button.shade', { type: 'button', 'aria-label': 'Menü schließen', onclick: () => root.classList.remove('open') }), main);
  const selected = new Set();
  let selecting = false;

  // ---------- Seitenleiste ----------
  const nav = (ic, label, path, count, extra) => h('div.nav', { class: route.path === path ? 'cur' : '' },
    h('button', { type: 'button', 'aria-current': route.path === path ? 'page' : undefined, onclick: () => go(path) }, icon(ic), h('span', {}, label), count !== undefined ? h('small', {}, String(count)) : null), extra);

  function tree(kind, parent, depth) {
    const base = kind === 'songs' ? '/f/' : '/sf/';
    return folders(kind, parent).flatMap(f => {
      const kids = folders(kind, f.id).length > 0;
      const ids = inside(f.id);
      const n = all(kind).filter(x => ids.has(x.folder)).length;
      const row = nav('folder', f.name, base + f.id, n, btn('ellipsis', `Ordner ${f.name} verwalten`, e => folderMenu(f, e.currentTarget)));
      row.style.setProperty('--d', depth);
      if (kids) row.prepend(h('button.tw', { type: 'button', 'aria-label': open.has(f.id) ? 'Zuklappen' : 'Aufklappen', 'aria-expanded': String(open.has(f.id)), onclick: () => { open.has(f.id) ? open.delete(f.id) : open.add(f.id); drawSide(); } }, icon('chevron-right')));
      return [row, ...(kids && open.has(f.id) ? tree(kind, f.id, depth + 1) : [])];
    });
  }

  function folderMenu(f, anchor) {
    menu(anchor, f.name, [
      ['folder-plus', 'Unterordner anlegen', () => newFolder(f.kind, f.id)],
      ['pencil', 'Umbenennen', async () => { const n = await askText({ title: 'Ordner umbenennen', label: 'Name', value: f.name }); if (n) { f.name = n; put('folders', f); } }],
      ['folder', 'Verschieben', async () => { const p = await pickFolder(f.kind, 'Verschieben nach', anchor, inside(f.id)); if (p !== undefined) { f.parent = p; put('folders', f); } }],
      ['trash-2', 'Ordner löschen', async () => {
        if (!(await ask({ title: `„${f.name}“ löschen?`, text: 'Der Inhalt bleibt erhalten und rückt eine Ebene nach oben.', ok: 'Ordner löschen', danger: true }))) return;
        const up = f.parent || null;
        const list = all(f.kind).filter(x => x.folder === f.id);
        list.forEach(x => (x.folder = up));
        if (list.length) await putMany(f.kind, list);
        for (const c of all('folders').filter(x => x.parent === f.id)) { c.parent = up; await put('folders', c); }
        await remove('folders', f.id);
        if (route.path.endsWith(f.id)) go(up ? (f.kind === 'songs' ? '/f/' : '/sf/') + up : f.kind === 'songs' ? '/' : '/sets', { replace: true });
      }, 'danger'],
    ]);
  }
  async function newFolder(kind, parent = null) {
    const n = await askText({ title: parent ? 'Neuer Unterordner' : 'Neuer Ordner', label: 'Name', placeholder: kind === 'songs' ? 'z. B. Gottesdienst, Rock, Akustik' : 'z. B. 2027, Hochzeiten' });
    if (n) { if (parent) open.add(parent); await put('folders', { name: n, kind, parent }); }
  }

  function drawSide() {
    const songs = all('songs'), check = songs.filter(s => s.check).length;
    side.replaceChildren(
      h('div.brand', {}, h('strong', {}, 'Chords')),
      h('div.navs.scroll', {},
        nav('music', 'Alle Lieder', '/', songs.length),
        nav('star', 'Favoriten', '/fav', songs.filter(s => s.fav).length),
        nav('clock', 'Zuletzt gespielt', '/recent'),
        check ? nav('circle-alert', 'Zu prüfen', '/check', check) : null,
        h('div.navh', {}, h('h2', {}, 'Ordner'), btn('folder-plus', 'Neuer Ordner', () => newFolder('songs'))),
        ...tree('songs', null, 0),
        h('div.navh', {}, h('h2', {}, 'Setlists'), btn('folder-plus', 'Neuer Setlist-Ordner', () => newFolder('sets'))),
        nav('list-music', 'Alle Setlists', '/sets', all('sets').length),
        ...tree('sets', null, 0)),
      h('div.tools', {},
        btn('guitar', 'Stimmgerät', e => tunerPopup(e.currentTarget)),
        btn('metronome', 'Metronom', e => metronomePopup(e.currentTarget)),
        btn('settings', 'Einstellungen', () => go('/settings'), { class: route.path === '/settings' ? 'cur' : '' })),
    );
  }

  const top = (title, ...right) => h('header.mhead', {}, btn('menu', 'Menü', () => root.classList.toggle('open'), { class: 'burger' }), h('h1', {}, title), h('div.acts', {}, right));

  // ---------- Liederliste ----------
  function songList() {
    const id = route.id;
    const f = route.name === 'folder' && get('folders', id);
    const title = f ? f.name : { fav: 'Favoriten', recent: 'Zuletzt gespielt', check: 'Zu prüfen' }[route.name] || 'Alle Lieder';
    const list = h('div.rows');
    const input = h('input.search', { type: 'search', id: 'search', placeholder: 'Titel, Interpret oder Textzeile', value: query, 'aria-label': 'Lieder durchsuchen', oninput: () => { query = input.value; fill(); } });
    const sorter = h('select', { id: 'sort', 'aria-label': 'Sortierung', onchange: () => { sort = sorter.value; fill(); } },
      [['title', 'Titel'], ['artist', 'Interpret'], ['new', 'Neueste zuerst'], ['key', 'Tonart'], ['tempo', 'Tempo']].map(([v, t]) => h('option', { value: v }, t)));
    sorter.value = sort;
    const file = h('input', { type: 'file', multiple: true, hidden: true, accept: '.txt,.cho,.crd,.chopro,.chordpro,.pro,.tab,.json,text/plain,application/json', onchange: () => importFiles(file.files, f ? f.id : null) });

    const pool = () => {
      let s = all('songs');
      if (f) { const ids = inside(f.id); s = s.filter(x => ids.has(x.folder)); }
      if (route.name === 'fav') s = s.filter(x => x.fav);
      if (route.name === 'check') s = s.filter(x => x.check);
      if (route.name === 'recent') return s.filter(x => x.opened).sort((a, b) => b.opened - a.opened).slice(0, 40);
      const cmp = { title: byName, artist: (a, b) => (a.artist || '~').localeCompare(b.artist || '~', 'de') || byName(a, b), new: (a, b) => b.created - a.created, key: (a, b) => (a.key ? a.key.pc * 2 + (a.key.minor ? 1 : 0) : 99) - (b.key ? b.key.pc * 2 + (b.key.minor ? 1 : 0) : 99) || byName(a, b), tempo: (a, b) => (a.tempo || 999) - (b.tempo || 999) || byName(a, b) }[sort];
      return s.sort(cmp);
    };
    const plain = s => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
    const row = s => {
      const tab = s.types.includes('tab');
      const main = h('button.go', { type: 'button', onclick: () => { if (selecting) { selected.has(s.id) ? selected.delete(s.id) : selected.add(s.id); draw(); } else go(`/song/${s.id}`, { from: route.path }); } },
        h('span.t1', {}, s.title, s.fav ? icon('star') : null), h('span.t2', {}, [s.artist, tab && 'mit Tab', s.tempo && `${s.tempo} bpm`].filter(Boolean).join(' · ')));
      if (selecting) main.setAttribute('aria-pressed', String(selected.has(s.id)));
      return h('div.row', { class: selected.has(s.id) ? 'sel' : '' }, selecting ? h('span.tick', {}, selected.has(s.id) ? icon('check') : null) : null, main,
        s.check ? h('button.chk', { type: 'button', onclick: () => go(`/edit/${s.id}`, { from: route.path }) }, icon('circle-alert'), 'Prüfen') : null,
        keyChip(s), selecting ? null : btn('ellipsis', `Mehr zu ${s.title}`, e => songMenu(s, e.currentTarget)));
    };
    const fill = () => {
      const q = plain(query.trim());
      const s = pool().filter(x => !q || plain(`${x.title} ${x.artist} ${x.text}`).includes(q));
      if (s.length) list.replaceChildren(...s.map(row));
      else if (q) list.replaceChildren(h('div.empty', {}, h('p', {}, `Nichts gefunden für „${query}“.`)));
      else list.replaceChildren(h('div.empty', {}, h('h2', {}, route.name === 'fav' ? 'Noch keine Favoriten' : f ? 'Dieser Ordner ist leer' : 'Noch keine Lieder'),
        h('p', {}, route.name === 'fav' ? 'Über das Menü eines Lieds kannst du es hier ablegen.' : 'Kopiere ein Chordsheet oder einen Tab im Browser und füge es hier ein.'),
        ['fav', 'recent', 'check'].includes(route.name) ? null : textBtn('Lied einfügen', () => go(`/new${f ? '/' + f.id : ''}`, { from: route.path }), { class: 'main big' }, 'clipboard-paste')));
    };
    const draw = () => {
      const sel = [...selected].map(i => get('songs', i)).filter(Boolean);
      const bar = selecting
        ? h('div.selbar', {}, h('span', {}, pl(sel.length, 'Lied gewählt', 'Lieder gewählt')),
          textBtn('Zu Setlist', e => sel.length && pickSet(e.currentTarget, sel), {}, 'list-music'),
          textBtn('In Ordner', async e => { if (!sel.length) return; const to = await pickFolder('songs', 'Verschieben nach', e.currentTarget); if (to !== undefined) { sel.forEach(s => (s.folder = to)); selected.clear(); selecting = false; await putMany('songs', sel); } }, {}, 'folder'),
          textBtn('Löschen', () => { if (sel.length) { selected.clear(); selecting = false; deleteSongs(sel); } }, { class: 'danger' }, 'trash-2'),
          textBtn('Fertig', () => { selecting = false; selected.clear(); draw(); }))
        : h('div.filter', {}, h('div.sw', {}, icon('search'), input), h('label', { for: 'sort', class: 'sr' }, 'Sortieren'), sorter);
      main.replaceChildren(
        top(title,
          btn('ellipsis', 'Mehr', e => menu(e.currentTarget, title, [
            ['check', 'Mehrere auswählen', () => { selecting = true; draw(); }],
            ['file-up', 'Dateien importieren', () => file.click()],
            f && ['folder-plus', 'Unterordner anlegen', () => newFolder('songs', f.id)],
          ])),
          textBtn('Lied einfügen', () => go(`/new${f ? '/' + f.id : ''}`, { from: route.path }), { class: 'main' }, 'plus')),
        bar, h('div.scroll.body', {}, sub(f, 'songs'), list), file);
      fill();
    };
    draw();
  }

  const sub = (f, kind) => {
    const kids = f ? folders(kind, f.id) : [];
    return kids.length ? h('div.subs', {}, kids.map(k => h('button', { type: 'button', onclick: () => go((kind === 'songs' ? '/f/' : '/sf/') + k.id) }, icon('folder'), k.name))) : null;
  };

  // ---------- Setlists ----------
  async function newSet(folder) {
    const n = await askText({ title: 'Neue Setlist', label: 'Name', placeholder: 'z. B. Sonntag, Stadtfest', ok: 'Anlegen' });
    if (n) { const s = await put('sets', { name: n, items: [], folder: folder || null, date: '', notes: '' }); go(`/set/${s.id}`, { from: route.path }); }
  }
  function setList() {
    const f = route.name === 'setfolder' && get('folders', route.id);
    let list = all('sets');
    if (f) { const ids = inside(f.id); list = list.filter(s => ids.has(s.folder)); }
    list.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.updated || 0) - (a.updated || 0));
    main.replaceChildren(top(f ? f.name : 'Setlists', textBtn('Neue Setlist', () => newSet(f && f.id), { class: 'main' }, 'plus')),
      h('div.scroll.body', {}, sub(f, 'sets'), list.length
        ? h('div.rows', {}, list.map(s => h('div.row', {}, h('button.go', { type: 'button', onclick: () => go(`/set/${s.id}`, { from: route.path }) }, h('span.t1', {}, s.name), h('span.t2', {}, [date(s.date), s.place, pl(s.items.filter(i => i.song).length, 'Lied', 'Lieder')].filter(Boolean).join(' · '))),
          s.items.length ? btn('play', `${s.name} spielen`, () => go(`/play/${s.id}/0`)) : null, btn('ellipsis', `Mehr zu ${s.name}`, e => setMenu(s, e.currentTarget)))))
        : h('div.empty', {}, h('h2', {}, 'Noch keine Setlist'), h('p', {}, 'Stell dir die Lieder für einen Auftritt zusammen. Tonart, Kapo und Ablauf kannst du pro Set festlegen, ohne das Original zu ändern.'), textBtn('Neue Setlist', () => newSet(f && f.id), { class: 'main big' }, 'plus'))));
  }
  function setMenu(s, anchor, here) {
    menu(anchor, s.name, [
      ['pencil', 'Name, Datum, Ort', () => editSet(s)],
      ['copy', 'Duplizieren', async () => { const c = await put('sets', { ...structuredClone(s), id: uid(), name: s.name + ' (Kopie)', date: '', created: Date.now() }); go(`/set/${c.id}`); }],
      ['folder', 'In Ordner verschieben', async () => { const f = await pickFolder('sets', 'Verschieben nach', anchor); if (f !== undefined) { s.folder = f; put('sets', s); } }],
      ['share', 'Mit Liedern teilen', () => { const ids = new Set(s.items.map(i => i.song)); shareText(s.name, backup({ songs: all('songs').filter(x => ids.has(x.id)), sets: [s] }), 'json'); }],
      ['printer', 'Drucken oder PDF', () => printSet(s, get)],
      ['trash-2', 'Löschen', async () => { await remove('sets', s.id); toast(`„${s.name}“ gelöscht`, 'Rückgängig', () => put('sets', s)); if (here) go('/sets', { replace: true }); }, 'danger'],
    ]);
  }
  function editSet(s) {
    const f = (k, label, type) => h('label.fld', { for: 's-' + k }, label, h('input', { id: 's-' + k, type, value: s[k] || '', onchange: e => { const v = e.target.value.trim(); if (k !== 'name' || v) { s[k] = v; put('sets', s); } } }));
    popup({ title: 'Setlist', body: [f('name', 'Name', 'text'), f('date', 'Datum', 'date'), f('place', 'Ort', 'text')] });
  }

  function setDetail() {
    const s = get('sets', route.id);
    if (!s) return go('/sets', { replace: true });
    const rows = h('div.rows.num');
    const draw = () => {
      let n = 0;
      rows.replaceChildren(...s.items.map((it, i) => {
        const song = it.song && get('songs', it.song);
        const talk = it.text !== undefined;
        const play = () => go(`/play/${s.id}/${i}`);
        return h('div.row', { class: talk ? 'talk' : '' }, grip(), h('span.no', {}, talk ? '' : String(++n)),
          h('button.go', { type: 'button', onclick: play }, h('span.t1', {}, talk ? it.text : song?.title || 'Gelöschtes Lied'),
            h('span.t2', {}, [song?.artist, it.order && 'eigener Ablauf', it.notes].filter(Boolean).join(' · '))),
          song ? h('button.kb', { type: 'button', 'aria-label': `Tonart von ${song.title} in diesem Set ändern`, onclick: e => keyPanel({ song, item: it, inSet: true, anchor: e.currentTarget, apply: v => { it.view = v; put('sets', s); } }) }, keyChip(song, it)) : null,
          btn('ellipsis', 'Mehr', e => menu(e.currentTarget, talk ? it.text : song?.title || '', [
            ['sticky-note', 'Notiz für dieses Set', async () => { const t = await askText({ title: 'Notiz', label: 'Nur für dieses Set', value: it.notes || '' }); if (t !== null) { it.notes = t; put('sets', s); } }],
            talk && ['pencil', 'Text ändern', async () => { const t = await askText({ title: 'Ansage oder Pause', value: it.text }); if (t) { it.text = t; put('sets', s); } }],
            song && ['pencil', 'Lied bearbeiten', () => go(`/edit/${song.id}`, { from: route.path })],
            (it.view || it.order) && ['undo-2', 'Tonart und Ablauf wie im Lied', () => { delete it.view; delete it.order; put('sets', s); }],
            ['copy', 'Verdoppeln', () => { s.items.splice(i + 1, 0, structuredClone(it)); put('sets', s); }],
            ['x', 'Aus Set entfernen', () => { const [x] = s.items.splice(i, 1); put('sets', s); toast('Entfernt', 'Rückgängig', () => { s.items.splice(i, 0, x); put('sets', s); }); }, 'danger'],
          ])));
      }));
    };
    sortable(rows, (a, b) => { s.items = moveItem(s.items, a, b); put('sets', s); });
    draw();
    main.replaceChildren(
      h('header.mhead', {}, btn('menu', 'Menü', () => root.classList.toggle('open'), { class: 'burger' }),
        h('div.h1s', {}, h('h1', {}, s.name), h('button.link', { type: 'button', onclick: () => editSet(s) }, [date(s.date), s.place].filter(Boolean).join(' · ') || 'Datum und Ort ergänzen')),
        h('div.acts', {}, btn('ellipsis', 'Mehr', e => setMenu(s, e.currentTarget, true)), s.items.length ? textBtn('Spielen', () => go(`/play/${s.id}/0`), { class: 'main' }, 'play') : null)),
      h('div.scroll.body', {}, s.items.length ? rows : h('div.empty', {}, h('h2', {}, 'Dieses Set ist leer'), h('p', {}, 'Füge Lieder hinzu und zieh sie in die richtige Reihenfolge.')),
        h('div.addrow', {}, textBtn('Lieder hinzufügen', () => addSongs(s), { class: s.items.length ? '' : 'main' }, 'plus'),
          textBtn('Ansage oder Pause', async () => { const t = await askText({ title: 'Ansage oder Pause', label: 'Text', placeholder: 'z. B. Begrüßung, 15 Minuten Pause', ok: 'Einfügen' }); if (t) { s.items.push({ text: t }); put('sets', s); } }, {}, 'mic'))));
  }

  function addSongs(s) {
    const chosen = new Map();
    let q = '';
    const list = h('div.rows.scroll.pick');
    const okBtn = textBtn('Hinzufügen', () => { s.items.push(...[...chosen.keys()].map(id => ({ song: id }))); put('sets', s); d.closeUp(); }, { class: 'main' });
    const plain = t => t.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
    const fill = () => {
      const found = all('songs').filter(x => !q || plain(`${x.title} ${x.artist}`).includes(plain(q))).sort(byName);
      list.replaceChildren(...found.map(x => h('div.row', { class: chosen.has(x.id) ? 'sel' : '' }, h('span.tick', {}, chosen.has(x.id) ? icon('check') : null),
        h('button.go', { type: 'button', 'aria-pressed': String(chosen.has(x.id)), onclick: () => { chosen.has(x.id) ? chosen.delete(x.id) : chosen.set(x.id, 1); fill(); } }, h('span.t1', {}, x.title), h('span.t2', {}, x.artist || '')), keyChip(x))));
      if (!found.length) list.append(h('p.mut', {}, 'Kein Lied gefunden.'));
      okBtn.textContent = chosen.size ? `${pl(chosen.size, 'Lied', 'Lieder')} hinzufügen` : 'Hinzufügen';
      okBtn.disabled = !chosen.size;
    };
    const d = popup({ title: 'Lieder hinzufügen', body: [h('div.sw', {}, icon('search'), h('input.search', { type: 'search', id: 'pick', placeholder: 'Suchen', 'aria-label': 'Suchen', oninput: e => { q = e.target.value; fill(); } })), list], actions: [okBtn] });
    fill();
  }

  // ---------- ----------
  function render() {
    drawSide();
    if (route.name === 'sets' || route.name === 'setfolder') setList();
    else if (route.name === 'set') setDetail();
    else if (route.name === 'settings') main.replaceChildren(top('Einstellungen'), h('div.scroll.body', {}, settingsPage()));
    else songList();
  }
  // geöffneten Pfad im Baum zeigen
  let f = get('folders', route.id);
  while (f?.parent) { open.add(f.parent); f = get('folders', f.parent); }
  render();
  return () => {
    const pos = main.querySelector('.body')?.scrollTop;
    const focus = document.activeElement?.id;
    render();
    const body = main.querySelector('.body');
    if (body && pos) body.scrollTop = pos;
    if (focus) document.getElementById(focus)?.focus();
  };
}
