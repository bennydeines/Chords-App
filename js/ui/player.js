// Bühnenansicht: Lied anzeigen, blättern, scrollen, transponieren.
import { h, btn, textBtn, icon, popup, menu, toast, segmented, toggle, sortable, grip, moveItem, stepper } from './dom.js';
import { settings, saveSettings, put, get } from '../store.js';
import { viewOf, flowOf, built, chordSet, asText } from '../model.js';
import { keyLabel } from '../core/theory.js';
import { renderFlow } from './sheet.js';
import { chordPopup, diagramRow } from './chords.js';
import { keyPanel } from './keypanel.js';
import { metronomePopup } from './tools.js';
import { metronome } from '../audio.js';
import { shareText, printSong } from './share.js';
import { go, applyTheme } from '../nav.js';

const TAB_SCALE = 0.86;
let charRatio = 0;
function monoRatio() {
  if (charRatio) return charRatio;
  const t = h('span', { style: 'position:absolute;visibility:hidden;font:100px var(--mono);white-space:pre' }, '0'.repeat(50));
  document.body.append(t);
  charRatio = t.getBoundingClientRect().width / 5000 || 0.6;
  t.remove();
  return charRatio;
}

export function player(root, { songId, setId, index = 0 }) {
  const set = setId && get('sets', setId);
  const item = set?.items[index];
  const song = get('songs', item ? item.song : songId);
  if (!song && !(item && item.text !== undefined)) { go(set ? `/set/${setId}` : '/'); return () => {}; }
  const st = { page: 0, pages: 1, mode: song?.mode || settings.mode, scroll: 0, raf: 0, fs: 18 };
  const save = () => (item ? put('sets', set) : put('songs', song, { touch: true }));
  const view = () => viewOf(song, item);

  const stage = h('div.stage', { tabindex: 0, 'aria-label': 'Liedblatt' });
  const flow = h('div.flow');
  stage.append(flow);
  const pageNo = h('div.pageno', { 'aria-live': 'polite' });
  const beatBar = h('div.beat', { 'aria-hidden': 'true' });

  // ---------- Kopf ----------
  const keyBtn = h('button.keybtn', { type: 'button', onclick: e => openKey(e.currentTarget) });
  const strip = h('nav.strip', { 'aria-label': 'Ablauf' });
  const playBtn = btn('play', 'Automatisch scrollen', () => (st.raf ? stopScroll() : scrollPanel()));
  const back = () => go(set ? `/set/${setId}` : history.state?.from || '/');
  const bar = song ? h('header.pbar', {},
    btn('chevron-left', 'Zurück', back),
    h('div.ttl', {}, h('h1', {}, song.title), h('p', {}, [song.artist, song.tempo && `${song.tempo} bpm`, song.time !== '4/4' && song.time].filter(Boolean).join(' · '))),
    keyBtn,
    btn('a-large-small', 'Darstellung', e => viewPanel(e.currentTarget)),
    playBtn,
    btn('metronome', 'Metronom', e => metronomePopup(e.currentTarget, song, bpm => { song.tempo = bpm; put('songs', song); })),
    btn('sticky-note', 'Notizen', e => notesPanel(e.currentTarget)),
    btn('pencil', 'Bearbeiten', () => go(`/edit/${song.id}`, { from: location.hash.slice(1) })),
    btn('ellipsis', 'Mehr', e => more(e.currentTarget)),
  ) : h('header.pbar', {}, btn('chevron-left', 'Zurück', back), h('div.ttl', {}, h('h1', {}, item.text)));

  const nextItem = set?.items[index + 1], prevItem = set?.items[index - 1];
  const nameOf = it => (it.text !== undefined ? it.text : get('songs', it.song)?.title || 'Gelöschtes Lied');
  const foot = set && h('footer.pfoot', {},
    prevItem ? h('button', { type: 'button', onclick: () => jump(-1) }, icon('arrow-left'), h('span', {}, nameOf(prevItem))) : h('span'),
    h('span.pos', {}, `${index + 1} von ${set.items.length}`),
    nextItem ? h('button.nx', { type: 'button', onclick: () => jump(1) }, h('span', {}, nameOf(nextItem)), icon('arrow-right')) : h('span'));

  root.className = 'player';
  root.replaceChildren(bar, song ? strip : '', stage, pageNo, beatBar, foot || '');

  function jump(d) {
    const i = index + d;
    if (set && set.items[i]) go(`/play/${setId}/${i}`, { replace: true });
  }

  // ---------- Zeichnen ----------
  function paint(tabCols) {
    const opts = { tap: true, tabCols, repeats: song.repeats || settings.repeats };
    const kids = [];
    const notes = [item?.notes, song.notes].filter(Boolean);
    if (notes.length) kids.push(h('aside.memo', {}, notes.map(n => h('p', {}, n))));
    if (settings.diagrams) kids.push(diagramRow(chordSet(song, view())));
    flow.replaceChildren(...kids, renderFlow(song, flowOf(song, item), view(), opts));
  }

  function measure(fs, cols, W, H, hasTab) {
    const gap = Math.round(fs * 1.8), cw = Math.floor((W - gap * (cols - 1)) / cols);
    flow.style.setProperty('--fs', fs + 'px');
    if (hasTab) paint(Math.floor(cw / (fs * TAB_SCALE * monoRatio())));
    Object.assign(flow.style, { height: H + 'px', width: W + 'px', columnWidth: cw + 'px', columnGap: gap + 'px', columnCount: 'auto' });
    const n = Math.round((flow.scrollWidth + gap) / (cw + gap));
    return { pages: Math.max(1, Math.ceil(n / cols)), step: cols * (cw + gap) };
  }

  function layout() {
    if (!song) {
      flow.className = 'flow talk';
      flow.replaceChildren(h('p', {}, item.text), item.notes ? h('p.mut', {}, item.notes) : '');
      return;
    }
    const v = view();
    keyBtn.replaceChildren(h('b', {}, v.soundKey ? keyLabel(v.soundKey, settings.german) : v.shift ? (v.shift > 0 ? '+' : '−') + Math.abs(v.shift) : '–'), h('small', {}, v.capo ? `Kapo ${v.capo}` : 'Tonart'));
    keyBtn.setAttribute('aria-label', `Tonart ${v.soundKey ? keyLabel(v.soundKey, settings.german) : 'offen'}, ${v.capo ? 'Kapo ' + v.capo : 'ohne Kapo'}. Ändern`);
    drawStrip();
    const cs = getComputedStyle(stage);
    const W = stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const H = stage.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    const hasTab = built(song).sections.some(s => s.blocks.some(b => b.kind === 'tab'));
    const size = song.size || settings.size;
    const cols = settings.cols;
    flow.style.transform = '';
    if (st.mode === 'scroll') {
      flow.className = 'flow';
      flow.style.cssText = '';
      st.fs = size === 'fit' ? 19 : size;
      flow.style.setProperty('--fs', st.fs + 'px');
      const cw = Math.min(W, st.fs * 48);
      paint(Math.floor(cw / (st.fs * TAB_SCALE * monoRatio())));
      stage.classList.add('sc');
      st.pages = 1;
      pageNo.textContent = '';
      return;
    }
    stage.classList.remove('sc');
    stage.scrollTop = 0;
    flow.className = 'flow paged';
    if (!hasTab) paint(80);
    const auto = W >= 900 ? 2 : 1;
    let best = { fs: size === 'fit' ? 0 : size, cols: cols === 'auto' ? auto : cols };
    if (size === 'fit') {
      const tries = cols === 'auto' ? (W >= 900 ? [1, 2, 3] : W >= 620 ? [1, 2] : [1]) : [cols];
      for (const c of tries) {
        let lo = 13, hi = 27;
        if (measure(lo, c, W, H, hasTab).pages > 1) continue;
        while (hi - lo > 0.6) { const m = (lo + hi) / 2; if (measure(m, c, W, H, hasTab).pages <= 1) lo = m; else hi = m; }
        if (lo > best.fs * 1.08) best = { fs: Math.floor(lo * 2) / 2, cols: c };
      }
      if (best.fs < 15) best = { fs: 18, cols: cols === 'auto' ? auto : cols };
    }
    const m = measure(best.fs, best.cols, W, H, hasTab);
    st.fs = best.fs; st.step = m.step; st.pages = m.pages;
    turnTo(Math.min(st.page, st.pages - 1));
  }

  function turnTo(p) {
    st.page = p;
    flow.style.transform = p ? `translateX(${-p * st.step}px)` : '';
    pageNo.textContent = st.pages > 1 ? `Seite ${p + 1} von ${st.pages}` : '';
    // Inhalt anderer Seiten nicht mit Tab erreichbar machen
    markStrip();
  }

  function turn(d) {
    if (!song) return jump(d);
    if (st.mode === 'scroll') {
      const max = stage.scrollHeight - stage.clientHeight;
      if (d > 0 && stage.scrollTop >= max - 4) return jump(1);
      if (d < 0 && stage.scrollTop <= 4) return jump(-1);
      stage.scrollBy({ top: d * stage.clientHeight * 0.82, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      return;
    }
    const p = st.page + d;
    if (p < 0 || p >= st.pages) return jump(d);
    turnTo(p);
  }

  // ---------- Ablaufleiste ----------
  function drawStrip() {
    const f = flowOf(song, item);
    strip.replaceChildren(...f.map((x, i) => h('button', { type: 'button', class: `t-${x.sec.type}`, onclick: () => showSection(i) }, x.sec.name + (x.repeat > 1 ? ` ×${x.repeat}` : ''))),
      h('button.ed', { type: 'button', onclick: e => arrange(e.currentTarget) }, icon('list-ordered'), 'Ablauf ändern'));
  }
  const secEl = i => flow.querySelector(`.sec[data-i="${i}"]`);
  function showSection(i) {
    const el = secEl(i);
    if (!el) return;
    if (st.mode === 'scroll') stage.scrollTo({ top: el.offsetTop - 12, behavior: 'smooth' });
    else turnTo(Math.min(st.pages - 1, Math.floor((el.getBoundingClientRect().left - flow.getBoundingClientRect().left + 4) / st.step)));
  }
  function markStrip() {
    const R = stage.getBoundingClientRect();
    [...strip.children].forEach((b, i) => {
      const el = secEl(i);
      if (!el) return;
      const r = el.getBoundingClientRect();
      b.classList.toggle('vis', st.pages > 1 && r.left >= R.left - 4 && r.left < R.right);
    });
  }

  function arrange(anchor) {
    const owner = item || song;
    const sections = built(song).sections;
    const list = h('div.rows');
    let order = flowOf(song, item).map(({ key, repeat }) => ({ key, repeat }));
    const store = () => { owner.order = order.map(o => ({ ...o })); save(); layout(); draw(); };
    const draw = () => list.replaceChildren(...order.map((o, i) => {
      const sec = sections.find(s => s.key === o.key);
      return h('div.row', {}, grip(), h('span.nm', {}, sec?.name),
        h('button.x', { type: 'button', 'aria-label': `Wiederholungen von ${sec?.name}: ${o.repeat}`, onclick: () => { o.repeat = (o.repeat % 4) + 1; store(); } }, `×${o.repeat}`),
        btn('copy', 'Verdoppeln', () => { order.splice(i + 1, 0, { ...o }); store(); }),
        btn('x', 'Entfernen', () => { if (order.length > 1) { order.splice(i, 1); store(); } }));
    }));
    sortable(list, (a, b) => { order = moveItem(order, a, b); store(); });
    draw();
    popup({
      title: 'Ablauf', anchor,
      body: [list, h('h3', {}, 'Teil anhängen'), h('div.chips', {}, sections.map(s => h('button', { type: 'button', onclick: () => { order.push({ key: s.key, repeat: 1 }); store(); } }, icon('plus'), s.name))),
        h('p.mut.sm', {}, item ? 'Gilt nur in diesem Set.' : 'Das Lied selbst bleibt unverändert, nur die Reihenfolge ändert sich.')],
      actions: [textBtn('Wie im Original', () => { owner.order = null; save(); layout(); order = flowOf(song, item).map(({ key, repeat }) => ({ key, repeat })); draw(); }, {}, 'undo-2')],
    });
  }

  // ---------- Fenster ----------
  function openKey(anchor) {
    keyPanel({
      song, item, anchor, inSet: !!item,
      apply: v => { if (item) item.view = v; else song.view = v; save(); layout(); },
      setKey: k => { song.key = k; song.keyAuto = false; put('songs', song); layout(); },
    });
  }

  function viewPanel(anchor) {
    const re = () => layout();
    const size = song.size || settings.size;
    const setSize = v => { if (v === settings.size) delete song.size; else song.size = v; put('songs', song); re(); };
    const sizeStep = stepper('Schriftgröße', Math.round(size === 'fit' ? st.fs : size), 12, 40, setSize, v => v);
    popup({
      title: 'Darstellung', anchor,
      body: h('div.vp', {},
        segmented([['page', 'Blättern'], ['scroll', 'Scrollen']], st.mode, m => { st.mode = m; song.mode = m; put('songs', song); re(); }, 'Bewegung'),
        toggle('Schrift automatisch einpassen', size === 'fit', on => setSize(on ? 'fit' : Math.round(st.fs)), 'So groß wie möglich auf einer Seite'),
        sizeStep,
        h('div.lab', {}, 'Spalten', segmented([['auto', 'Auto'], [1, '1'], [2, '2'], [3, '3']], settings.cols, c => { saveSettings({ cols: c }); re(); }, 'Spalten')),
        toggle('Wiederholungen ausschreiben', (song.repeats || settings.repeats) === 'full', on => { song.repeats = on ? 'full' : 'short'; put('songs', song); re(); }, 'Aus: nur der Name des Teils'),
        toggle('Griffbilder zeigen', settings.diagrams, on => { saveSettings({ diagrams: on }); re(); }),
        toggle('Akkorde vereinfachen', settings.simple, on => { saveSettings({ simple: on }); re(); }, 'Cadd9 wird C, G/B wird G'),
        toggle('Stufen statt Akkorde', settings.numbers, on => { saveSettings({ numbers: on }); re(); }, 'Nashville: 1, 4, 5, 6m'),
        toggle('H statt B', settings.german, on => { saveSettings({ german: on }); re(); }),
        toggle('Dunkle Bühne', document.documentElement.dataset.theme === 'dark', on => { saveSettings({ theme: on ? 'dark' : 'light' }); applyTheme(); }),
      ),
    });
  }

  function notesPanel(anchor) {
    const area = (id, label, value, onput, ph) => h('label.fld', { for: id }, label, h('textarea', { id, rows: 3, value, placeholder: ph, onchange: e => { onput(e.target.value.trim()); layout(); } }));
    const cues = h('div.cues', {}, built(song).sections.map((s, i) => h('label.fld.inline', { for: 'cue' + i }, s.name,
      h('input', { id: 'cue' + i, type: 'text', value: song.cues?.[s.key] || '', list: 'cue-ideas', placeholder: 'z. B. leise', onchange: e => { song.cues = { ...song.cues, [s.key]: e.target.value.trim() }; put('songs', song); layout(); } }))));
    popup({
      title: 'Notizen', anchor,
      body: [
        item && area('note-item', 'Nur für dieses Set', item.notes || '', v => { item.notes = v; put('sets', set); }, 'z. B. direkt in den nächsten Song'),
        area('note-song', 'Zum Lied', song.notes || '', v => { song.notes = v; put('songs', song); }, 'z. B. Zupfmuster, Einsatz, Sound'),
        h('h3', {}, 'Hinweis pro Abschnitt'), cues,
        h('datalist', { id: 'cue-ideas' }, ['leise', 'aufbauen', 'voll', 'nur Gesang', 'nur Gitarre', 'Palm Mute', 'Zupfen', 'Stopp am Ende', 'ohne Schlagzeug', 'halbes Tempo'].map(v => h('option', { value: v }))),
      ],
    });
  }

  function more(anchor) {
    menu(anchor, song.title, [
      ['star', song.fav ? 'Aus Favoriten entfernen' : 'Zu Favoriten', () => { song.fav = !song.fav; put('songs', song); toast(song.fav ? 'Zu Favoriten hinzugefügt' : 'Aus Favoriten entfernt'); }],
      ['eye', 'Nur das Blatt zeigen', () => { root.classList.add('focus'); layout(); toast('In die Mitte tippen holt die Leiste zurück'); }],
      ['share', 'Als Text teilen', () => shareText(song.title, asText(song, item), 'txt')],
      ['download', 'Als ChordPro teilen', () => shareText(song.title, asText(song, item, true), 'cho')],
      ['printer', 'Drucken oder PDF', () => printSong(song, item)],
    ]);
  }

  // ---------- Auto-Scroll ----------
  let speed = song?.speed || 22;
  function scrollPanel() {
    if (st.mode !== 'scroll') { st.mode = 'scroll'; layout(); }
    startScroll();
    const d = popup({
      title: 'Automatisch scrollen', anchor: playBtn,
      body: h('div.vp', {},
        h('label.fld', { for: 'speed' }, 'Tempo', h('input', { id: 'speed', type: 'range', min: 4, max: 90, value: speed, oninput: e => { speed = +e.target.value; song.speed = speed; }, onchange: () => put('songs', song) })),
        song.tempo ? textBtn('Aus Songtempo schätzen', () => {
          // grob: vier Takte pro Textzeile
          const lines = built(song).sections.length ? flow.querySelectorAll('.ln').length : 1;
          const secs = lines * 2 * (+song.time?.split('/')[0] || 4) * 60 / song.tempo;
          speed = Math.max(4, Math.min(90, Math.round((stage.scrollHeight - stage.clientHeight * 0.6) / secs)));
          document.getElementById('speed').value = speed; song.speed = speed; put('songs', song);
        }) : '',
        h('p.mut.sm', {}, 'Antippen des Blatts hält an.')),
      actions: [textBtn('Anhalten', () => { stopScroll(); d.closeUp(); }), textBtn('Los', () => d.closeUp(), { class: 'main' })],
    });
  }
  function startScroll() {
    cancelAnimationFrame(st.raf);
    let last = 0, pos = stage.scrollTop;
    const run = t => {
      if (last) {
        if (Math.abs(stage.scrollTop - pos) > 3) pos = stage.scrollTop;
        pos += speed * Math.min(0.1, (t - last) / 1000);
        stage.scrollTop = pos;
        if (stage.scrollTop + stage.clientHeight >= stage.scrollHeight - 1) return stopScroll();
      }
      last = t;
      st.raf = requestAnimationFrame(run);
    };
    st.raf = requestAnimationFrame(run);
    playBtn.replaceChildren(icon('pause'));
    playBtn.classList.add('on');
  }
  function stopScroll() {
    cancelAnimationFrame(st.raf);
    st.raf = 0;
    playBtn.replaceChildren(icon('play'));
    playBtn.classList.remove('on');
  }

  // ---------- Bedienung ----------
  let down = null;
  stage.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, t: Date.now() }; });
  stage.addEventListener('click', e => {
    if (!down) return;
    const dx = e.clientX - down.x, dy = e.clientY - down.y;
    if (Math.abs(dx) > 12 || Math.abs(dy) > 12) return;
    const c = e.target.closest('.c');
    if (c?._chord) return chordPopup(c._chord, c);
    if (st.raf) return stopScroll();
    const x = (e.clientX - stage.getBoundingClientRect().left) / stage.clientWidth;
    if (x > 0.75) turn(1);
    else if (x < 0.25) turn(-1);
    else { root.classList.toggle('focus'); layout(); }
  });
  stage.addEventListener('pointerup', e => {
    if (!down || st.mode === 'scroll') return;
    const dx = e.clientX - down.x, dy = e.clientY - down.y;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.6 && Date.now() - down.t < 700) turn(dx < 0 ? 1 : -1);
  });
  // Bluetooth-Pedale melden sich als Tastatur
  const keys = e => {
    if (document.querySelector('dialog[open]') || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if (e.target.tagName === 'BUTTON' && ['Enter', ' '].includes(e.key)) return;
    if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(e.key)) { e.preventDefault(); turn(1); }
    else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key)) { e.preventDefault(); turn(-1); }
    else if (e.key === 'Escape') back();
  };
  addEventListener('keydown', keys);
  const onBeat = e => { beatBar.className = 'beat' + (e.detail === 0 ? ' one' : e.detail > 0 ? ' any' : ''); if (e.detail >= 0) setTimeout(() => (beatBar.className = 'beat'), 110); };
  addEventListener('beat', onBeat);
  let wait;
  const ro = new ResizeObserver(() => { clearTimeout(wait); wait = setTimeout(layout, 60); });
  ro.observe(stage);

  let lock;
  const wake = async () => { try { if (document.visibilityState === 'visible') lock = await navigator.wakeLock?.request('screen'); } catch { /* nicht erlaubt: Bildschirm dimmt wie gewohnt */ } };
  document.addEventListener('visibilitychange', wake);
  wake();

  if (song) { song.opened = Date.now(); put('songs', song, { touch: false }); }
  document.fonts.ready.then(layout);
  layout();
  stage.focus({ preventScroll: true });

  return () => {
    stopScroll();
    metronome.stop();
    removeEventListener('keydown', keys);
    removeEventListener('beat', onBeat);
    document.removeEventListener('visibilitychange', wake);
    lock?.release?.();
    ro.disconnect();
  };
}
