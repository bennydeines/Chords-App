import { h, toast } from './dom.js';
import { viewOf, flowOf } from '../model.js';
import { renderFlow } from './sheet.js';
import { keyLabel } from '../core/theory.js';
import { settings } from '../store.js';

const safe = s => (s || 'Lied').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'Lied';

export async function shareText(name, text, ext) {
  const type = ext === 'json' ? 'application/json' : 'text/plain';
  const file = new File([text], `${safe(name)}.${ext}`, { type });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = h('a', { href: URL.createObjectURL(file), download: file.name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  toast(`${file.name} gespeichert`);
  return true;
}

function sheetFor(song, item) {
  const v = viewOf(song, item);
  return h('article.psheet', {},
    h('h1', {}, song.title),
    h('p.mut', {}, [song.artist, v.shapeKey && `Griffe in ${keyLabel(v.shapeKey, settings.german)}`, v.capo && `Kapo ${v.capo}`, song.tempo && `${song.tempo} bpm`].filter(Boolean).join(' · ')),
    song.notes && h('aside.memo', {}, song.notes),
    renderFlow(song, flowOf(song, item), v, { tabCols: 84, repeats: song.repeats || settings.repeats }));
}

function print(kids) {
  document.getElementById('print')?.remove();
  const box = h('div', { id: 'print' }, kids);
  document.body.append(box);
  addEventListener('afterprint', () => box.remove(), { once: true });
  setTimeout(() => window.print(), 50);
}
export const printSong = (song, item) => print([sheetFor(song, item)]);
export const printSet = (set, get) => print([
  h('article.psheet', {}, h('h1', {}, set.name), h('ol', {}, set.items.map(i => {
    if (i.text !== undefined) return h('li', {}, i.text);
    const s = get('songs', i.song);
    if (!s) return null;
    const v = viewOf(s, i);
    return h('li', {}, s.title, v.soundKey ? ` (${keyLabel(v.soundKey, settings.german)}${v.capo ? ', Kapo ' + v.capo : ''})` : '');
  }))),
  ...set.items.filter(i => i.song && get('songs', i.song)).map(i => sheetFor(get('songs', i.song), i)),
]);
