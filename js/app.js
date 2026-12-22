import * as store from './store.js';
import { applyTheme } from './nav.js';
import { library } from './ui/library.js';
import { player } from './ui/player.js';
import { editor } from './ui/editor.js';
import { doBackup } from './ui/settings.js';
import { toast, h } from './ui/dom.js';
import { songFromText } from './model.js';
import { EXAMPLES } from './examples.js';

const app = document.getElementById('app');
let cleanup = null, refresh = null;

function parse() {
  const path = decodeURIComponent(location.hash.slice(1)) || '/';
  const [, a = '', b, c] = path.split('/');
  const names = { '': 'all', f: 'folder', fav: 'fav', recent: 'recent', check: 'check', sets: 'sets', sf: 'setfolder', set: 'set', settings: 'settings', song: 'song', play: 'play', edit: 'edit', new: 'new' };
  return { path, name: names[a] || 'all', id: b, n: +c || 0 };
}

function route() {
  document.querySelectorAll('dialog[open]').forEach(d => d.close());
  cleanup?.();
  cleanup = refresh = null;
  const r = parse();
  const view = h('div');
  app.replaceChildren(view);
  if (r.name === 'song') cleanup = player(view, { songId: r.id });
  else if (r.name === 'play') cleanup = player(view, { setId: r.id, index: r.n });
  else if (r.name === 'edit') cleanup = editor(view, { id: r.id });
  else if (r.name === 'new') cleanup = editor(view, { folder: r.id });
  else refresh = library(view, r);
}

store.onChange(() => refresh?.());
store.setErrorHandler(e => {
  console.error(e);
  toast(e?.name === 'QuotaExceededError' ? 'Der Speicher ist voll. Die letzte Änderung ist nicht gesichert.' : 'Speichern hat nicht geklappt. Bitte sichere deine Lieder und starte die App neu.');
});

async function start() {
  try {
    await store.open();
  } catch (e) {
    console.error(e);
    app.replaceChildren(h('div.empty', {}, h('h2', {}, 'Der Speicher ist gesperrt'), h('p', {}, 'Im privaten Modus kann Safari nichts speichern. Öffne die App in einem normalen Fenster.')));
    return;
  }
  applyTheme();
  if (!store.settings.seeded) {
    // Feste Kennungen, damit eine Sicherung die Beispiele nicht verdoppelt
    const f = { id: 'beispiele', name: 'Beispiele', kind: 'songs', parent: null, created: Date.now(), updated: 1 };
    if (!store.all('songs').length) {
      await store.putMany('folders', [f]);
      await store.putMany('songs', EXAMPLES.map((t, i) => ({ ...songFromText(t).song, id: `beispiel-${i + 1}`, folder: f.id, created: Date.now() + i, updated: 1 })));
    }
    await store.saveSettings({ seeded: true, dirty: 0 });
  }
  addEventListener('popstate', route);
  addEventListener('route', route);
  route();
  navigator.storage?.persist?.();
  const days = (Date.now() - store.settings.lastBackup) / 864e5;
  if (store.settings.dirty > 25 && days > 14) setTimeout(() => toast('Lange nicht gesichert', 'Jetzt sichern', doBackup), 1500);
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').catch(e => console.warn(e));
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) toast('Neue Version ist da', 'Neu laden', () => location.reload()); });
  }
}
start();
