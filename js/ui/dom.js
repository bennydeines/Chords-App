import { ICONS } from './icons.js';

/** Kleines Hilfsmittel zum Bauen von DOM. Text wird immer als Text eingesetzt. */
export function h(tag, attrs, ...kids) {
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className += ' ' + v;
    else if (k === 'data') Object.assign(el.dataset, v);
    else if (k === 'style') el.style.cssText = v;
    else if (k in el && !['list', 'type', 'role', 'width', 'height'].includes(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  add(el, kids);
  return el;
}
function add(el, kids) {
  for (const k of kids) {
    if (k === null || k === undefined || k === false) continue;
    if (Array.isArray(k)) add(el, k);
    else el.append(k);
  }
}

export function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('class', 'ic');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = ICONS[name] || '';
  return s;
}

export const btn = (ic, label, onclick, attrs = {}) =>
  h('button.ib', { type: 'button', title: label, 'aria-label': label, onclick, ...attrs }, icon(ic));

export const textBtn = (label, onclick, attrs = {}, ic) =>
  h('button.tb', { type: 'button', onclick, ...attrs }, ic && icon(ic), label);

/** Dialog: verankert am Knopf (große Bildschirme) oder als Blatt von unten. */
export function popup({ title, body, anchor, side, actions, onclose }) {
  const d = h('dialog.pop', { class: side ? 'side' : '' });
  const close = () => { if (d.open) d.close(); };
  d.append(
    h('header', {}, h('h2', {}, title || ''), btn('x', 'Schließen', close)),
    h('div.pop-body', {}, body),
  );
  if (actions) d.append(h('footer', {}, actions));
  d.setAttribute('aria-label', title || 'Dialog');
  d.addEventListener('pointerdown', e => { if (e.target === d) d._out = true; });
  d.addEventListener('click', e => { if (e.target === d && d._out) close(); d._out = false; });
  d.addEventListener('close', () => { d.remove(); onclose?.(); });
  document.body.append(d);
  d.showModal();
  if (anchor && innerWidth > 640) {
    d.classList.add('anch');
    const place = () => {
      const a = anchor.getBoundingClientRect(), r = d.getBoundingClientRect();
      const x = Math.min(Math.max(12, a.left + a.width / 2 - r.width / 2), innerWidth - r.width - 12);
      let y = a.bottom + 8;
      if (y + r.height > innerHeight - 12) y = Math.max(12, a.top - r.height - 8 > 12 ? a.top - r.height - 8 : innerHeight - r.height - 12);
      d.style.left = x + 'px';
      d.style.top = y + 'px';
    };
    place();
    d.place = place;
  }
  d.closeUp = close;
  return d;
}

export function ask({ title, text, ok = 'OK', danger }) {
  return new Promise(res => {
    let done = false;
    const d = popup({
      title, body: h('p', {}, text),
      actions: [textBtn('Abbrechen', () => d.closeUp()), textBtn(ok, () => { done = true; d.closeUp(); }, { class: danger ? 'danger' : 'main' })],
      onclose: () => res(done),
    });
  });
}

export function askText({ title, label, value = '', ok = 'Speichern', placeholder = '' }) {
  return new Promise(res => {
    let out = null;
    const input = h('input', { type: 'text', value, placeholder, id: 'ask-text' });
    const send = () => { const v = input.value.trim(); if (v) { out = v; d.closeUp(); } else input.focus(); };
    input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); send(); } });
    const d = popup({
      title, body: h('label.fld', { for: 'ask-text' }, label || title, input),
      actions: [textBtn('Abbrechen', () => d.closeUp()), textBtn(ok, send, { class: 'main' })],
      onclose: () => res(out),
    });
    input.focus();
    input.select();
  });
}

let toastTimer;
export function toast(text, action, fn) {
  document.querySelector('.toast')?.remove();
  clearTimeout(toastTimer);
  const t = h('div.toast', { role: 'status' }, h('span', {}, text), action && h('button', { type: 'button', onclick: () => { t.remove(); fn(); } }, action));
  document.body.append(t);
  toastTimer = setTimeout(() => t.remove(), action ? 7000 : 3200);
}

export function menu(anchor, title, items) {
  const d = popup({
    title, anchor,
    body: h('div.menu', {}, items.filter(Boolean).map(([ic, label, fn, cls]) =>
      h('button', { type: 'button', class: cls || '', onclick: () => { d.closeUp(); fn(); } }, icon(ic), label))),
  });
  return d;
}

export function segmented(options, value, onpick, label) {
  const el = h('div.seg', { role: 'group', 'aria-label': label });
  options.forEach(([v, text]) => el.append(h('button', {
    type: 'button', 'aria-pressed': String(v === value),
    onclick: e => { [...el.children].forEach(c => c.setAttribute('aria-pressed', String(c === e.currentTarget))); onpick(v); },
  }, text)));
  return el;
}

export function toggle(label, on, onchange, hint) {
  const i = h('input', { type: 'checkbox', role: 'switch', checked: on, onchange: () => onchange(i.checked) });
  return h('label.tog', {}, h('span', {}, label, hint && h('small', {}, hint)), i);
}

export function stepper(label, value, min, max, onchange, fmt = v => v) {
  const out = h('output', {}, fmt(value));
  const set = v => { value = Math.min(max, Math.max(min, v)); out.textContent = fmt(value); onchange(value); };
  return h('div.step', {}, h('span', {}, label), btn('minus', `${label} verringern`, () => set(value - 1)), out, btn('plus', `${label} erhöhen`, () => set(value + 1)));
}

/** Ziehen zum Sortieren am Griff `.grip`. Pfeiltasten gehen auch. */
export function sortable(list, onmove) {
  const rows = () => [...list.children].filter(c => c.querySelector('.grip'));
  list.addEventListener('keydown', e => {
    const g = e.target.closest('.grip');
    if (!g || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const all = rows(), i = all.indexOf(g.closest('.row')), j = i + (e.key === 'ArrowUp' ? -1 : 1);
    if (j < 0 || j >= all.length) return;
    onmove(i, j);
    requestAnimationFrame(() => rows()[j]?.querySelector('.grip').focus());
  });
  list.addEventListener('pointerdown', e => {
    const g = e.target.closest('.grip');
    if (!g) return;
    e.preventDefault();
    const row = g.closest('.row'), all = rows(), from = all.indexOf(row);
    const boxes = all.map(r => r.getBoundingClientRect());
    const scroller = list.closest('.scroll') || list;
    const y0 = e.clientY + scroller.scrollTop;
    let to = from, last = e.clientY;
    row.classList.add('drag');
    g.setPointerCapture(e.pointerId);
    const update = () => {
      const dy = last + scroller.scrollTop - y0;
      row.style.transform = `translateY(${dy}px)`;
      const mid = boxes[from].top + boxes[from].height / 2 + dy;
      to = boxes.filter((b, i) => i !== from && b.top + b.height / 2 < mid).length;
      all.forEach((r, i) => {
        if (i === from) return;
        const shift = i > from && i <= to ? -boxes[from].height : i < from && i >= to ? boxes[from].height : 0;
        r.style.transform = shift ? `translateY(${shift}px)` : '';
      });
    };
    const timer = setInterval(() => {
      const b = scroller.getBoundingClientRect();
      const v = last < b.top + 60 ? -10 : last > b.bottom - 60 ? 10 : 0;
      if (v) { scroller.scrollTop += v; update(); }
    }, 16);
    const move = ev => { last = ev.clientY; update(); };
    const end = () => {
      clearInterval(timer);
      g.removeEventListener('pointermove', move);
      all.forEach(r => (r.style.transform = ''));
      row.classList.remove('drag');
      if (to !== from) onmove(from, to);
    };
    g.addEventListener('pointermove', move);
    g.addEventListener('pointerup', end, { once: true });
    g.addEventListener('pointercancel', end, { once: true });
  });
}

export const grip = () => h('button.grip', { type: 'button', 'aria-label': 'Verschieben (ziehen oder Pfeiltasten)' }, icon('grip-vertical'));

export function moveItem(arr, from, to) {
  const a = arr.slice();
  a.splice(to, 0, ...a.splice(from, 1));
  return a;
}
