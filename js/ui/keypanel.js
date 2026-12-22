// Tonart, Kapo und Griffe
import { h, textBtn, popup, stepper } from './dom.js';
import { viewOf, capoIdeas, tabInfo } from '../model.js';
import { MAJOR_NAMES, MINOR_NAMES, keyLabel, mod12, transposeKey } from '../core/theory.js';
import { settings } from '../store.js';

export function keySelect(value, onpick, id = 'key-select') {
  const sel = h('select', { id, onchange: () => { const [pc, m] = sel.value.split(','); onpick(sel.value ? { pc: +pc, minor: m === '1' } : null); } });
  const cur = value ? `${value.pc},${value.minor ? 1 : 0}` : '';
  sel.append(h('option', { value: '' }, 'offen'));
  for (const minor of [false, true]) {
    const g = h('optgroup', { label: minor ? 'Moll' : 'Dur' });
    (minor ? MINOR_NAMES : MAJOR_NAMES).forEach((_, pc) => g.append(h('option', { value: `${pc},${minor ? 1 : 0}` }, keyLabel({ pc, minor }, settings.german))));
    sel.append(g);
  }
  sel.value = cur;
  return sel;
}

/**
 * @param apply (view:{shift,capo}) speichert die Ansicht
 * @param setKey (key) korrigiert die erkannte Tonart
 */
export function keyPanel({ song, item, anchor, apply, setKey, inSet }) {
  const body = h('div.keyp');
  let view = viewOf(song, item);
  const update = v => { apply(v); view = viewOf(song, item); draw(); };
  const draw = () => {
    const g = settings.german;
    const base = song.capo || 0;
    const parts = [];
    const wrap = n => { const x = mod12(n); return x > 6 ? x - 12 : x; };
    if (song.key) {
      const orig = transposeKey(song.key, base);
      const cells = [];
      for (let i = -5; i <= 6; i++) {
        const k = i ? transposeKey(orig, i) : orig;
        cells.push(h('button', { type: 'button', 'aria-pressed': String(wrap(view.shift) === i), class: i ? '' : 'orig', onclick: () => update({ shift: i, capo: view.capo }) },
          keyLabel(k, g), h('small', {}, i === 0 ? 'Original' : (i > 0 ? '+' : '−') + Math.abs(i))));
      }
      parts.push(h('h3', {}, 'Klingt in'), h('div.keys', {}, cells));
    } else {
      parts.push(stepper('Halbtöne', view.shift, -11, 11, v => update({ shift: v, capo: view.capo }), v => (v > 0 ? '+' + v : v)));
    }
    parts.push(stepper('Kapo', view.capo, 0, 9, v => update({ shift: view.shift, capo: v }), v => (v ? `Bund ${v}` : 'ohne')));
    if (view.shapeKey) parts.push(h('p.shape', {}, 'Du greifst in ', h('b', {}, keyLabel(view.shapeKey, g)), view.capo ? `, mit Kapo klingt es in ${keyLabel(view.soundKey, g)}.` : '.'));
    const ideas = capoIdeas(song, view);
    if (ideas.length) {
      parts.push(h('h3', {}, 'Leichteste Griffe für diese Tonart'), h('div.ideas', {}, ideas.map(x =>
        h('button', { type: 'button', 'aria-pressed': String(x.capo === view.capo), onclick: () => update({ shift: view.shift, capo: x.capo }) },
          h('b', {}, keyLabel(x.key, g)), x.capo ? `Kapo ${x.capo}` : 'ohne Kapo', x.original && h('small', {}, 'Originalgriffe')))));
    }
    const t = tabInfo(song, view);
    if (t.tabs) {
      const msg = [`Tabs sind für diese Tonart neu gegriffen.`];
      if (t.up) msg.push(`${t.up === 1 ? 'Ein Tab spielt' : t.up + ' Tabs spielen'} eine Oktave höher, weil Töne sonst unter der tiefsten Saite lägen.`);
      if (t.down) msg.push(`${t.down === 1 ? 'Ein Tab spielt' : t.down + ' Tabs spielen'} eine Oktave tiefer, weil der Hals sonst nicht reicht.`);
      if (t.folded) msg.push('Einzelne Basstöne sind eine Oktave höher gelegt.');
      if (t.dropped) msg.push('Doppelte oder nicht greifbare Töne sind weggelassen.');
      if (t.harmonics) msg.push('Flageoletts werden als normale Töne gegriffen.');
      if (t.hard) msg.push('Die neue Lage ist deutlich schwerer. Mit Kapo oder anderer Stimmung bleibt es beim Original.');
      if (view.semis < 0 && view.semis >= -3) msg.push(`Tipp: Gitarre ${-view.semis === 1 ? 'einen Halbton' : -view.semis + ' Halbtöne'} tiefer stimmen und die Originalgriffe spielen.`);
      parts.push(h('div.hint', {}, msg.map(m => h('p', {}, m))));
    }
    const foot = h('div.two');
    if (view.semis || view.shift || view.capo !== base) foot.append(textBtn('Zurück zum Original', () => update({ shift: 0, capo: base }), {}, 'undo-2'));
    parts.push(foot);
    if (setKey) parts.push(h('label.fld.inline', { for: 'key-fix' }, 'Tonart der Originalgriffe', keySelect(song.key, k => { setKey(k); view = viewOf(song, item); draw(); }, 'key-fix')));
    if (inSet) parts.push(h('p.mut.sm', {}, 'Tonart und Kapo gelten nur in diesem Set.'));
    body.replaceChildren(...parts);
  };
  draw();
  popup({ title: 'Tonart und Kapo', body, anchor });
}
