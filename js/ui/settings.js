import { h, textBtn, segmented, toggle, toast, popup } from './dom.js';
import { settings, saveSettings, backup, all } from '../store.js';
import { shareText } from './share.js';
import { applyTheme } from '../nav.js';
import { importFiles } from './library.js';

export async function doBackup() {
  const d = new Date();
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  if (await shareText(`Chords Sicherung ${day}`, backup(), 'json')) await saveSettings({ lastBackup: Date.now(), dirty: 0 });
}

const pl = (n, a, z) => `${n} ${n === 1 ? a : z}`;
const standalone = () => navigator.standalone || matchMedia('(display-mode: standalone)').matches;

export function installHelp() {
  popup({
    title: 'Auf dem iPad installieren',
    body: h('ol.how', {}, h('li', {}, 'Diese Seite in Safari öffnen.'), h('li', {}, 'Oben auf „Teilen“ tippen (Quadrat mit Pfeil).'), h('li', {}, '„Zum Home-Bildschirm“ wählen und bestätigen.'), h('li', {}, 'Ab jetzt über das neue Symbol starten. Lieder, die du vorher in Safari angelegt hast, überträgst du mit einer Sicherung.')),
  });
}

export function settingsPage() {
  const file = h('input', { type: 'file', hidden: true, accept: '.json,application/json', onchange: () => importFiles(file.files) });
  const last = settings.lastBackup ? new Date(settings.lastBackup).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' }) : 'noch nie';
  const colors = [['red', 'Rot'], ['blue', 'Blau'], ['green', 'Grün'], ['amber', 'Gold'], ['ink', 'Schwarz']];
  const block = (title, ...kids) => h('section.set', {}, h('h2', {}, title), ...kids);
  return h('div.sets', {},
    block('Darstellung',
      h('div.lab', {}, 'Hell oder dunkel', segmented([['auto', 'Wie iPad'], ['light', 'Hell'], ['dark', 'Dunkel']], settings.theme, v => { saveSettings({ theme: v }); applyTheme(); }, 'Hell oder dunkel')),
      h('div.lab', {}, 'Farbe der Akkorde', h('div.cols', { role: 'group', 'aria-label': 'Farbe der Akkorde' }, colors.map(([k, n]) => h('button', { type: 'button', class: 'k-' + k, 'aria-pressed': String(settings.color === k), 'aria-label': n, title: n, onclick: e => { saveSettings({ color: k }); applyTheme(); [...e.currentTarget.parentElement.children].forEach(c => c.setAttribute('aria-pressed', String(c === e.currentTarget))); } }, 'Am')))),
      h('div.lab', {}, 'Neue Lieder', segmented([['page', 'Blättern'], ['scroll', 'Scrollen']], settings.mode, v => saveSettings({ mode: v }), 'Neue Lieder')),
      toggle('H statt B anzeigen', settings.german, v => saveSettings({ german: v }), 'H = B, B = B♭'),
      toggle('Griffbilder für Linkshänder', settings.left, v => saveSettings({ left: v }))),
    block('Sicherung',
      h('p', {}, 'Deine Lieder liegen nur auf diesem Gerät. Sichere sie regelmäßig, zum Beispiel in iCloud Drive.'),
      h('p.mut', {}, `Letzte Sicherung: ${last} · ${pl(all('songs').length, 'Lied', 'Lieder')}, ${pl(all('sets').length, 'Setlist', 'Setlists')}`),
      h('div.two', {}, textBtn('Jetzt sichern', doBackup, { class: 'main' }, 'download'), textBtn('Sicherung einlesen', () => file.click(), {}, 'file-up'), file)),
    block('Fußpedal', h('p', {}, 'Bluetooth-Pedale koppelst du in den iPad-Einstellungen. Pfeiltasten, Bild auf/ab, Leertaste und Eingabe blättern vor und zurück, im Set auch zum nächsten Lied.')),
    standalone() ? null : block('App', h('p', {}, 'Als App auf dem Home-Bildschirm läuft alles im Vollbild und ohne Internet.'), textBtn('So geht’s', installHelp)),
    block('Über', h('p.mut', {}, 'Schrift: Atkinson Hyperlegible (SIL Open Font License). Icons: Lucide (ISC).')),
  );
}
