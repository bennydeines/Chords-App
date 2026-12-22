// Stimmgerät und Metronom
import { h, btn, textBtn, popup, stepper, segmented } from './dom.js';
import { metronome, audio, strum } from '../audio.js';
import { detectPitch, nearestNote } from '../core/pitch.js';
import { noteLabel } from '../core/theory.js';
import { settings } from '../store.js';

const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

export function metronomePopup(anchor, song, onTempo) {
  let bpm = song?.tempo || metronome.bpm;
  const beats = song?.time ? +song.time.split('/')[0] || 4 : metronome.beats;
  let taps = [];
  const lamps = h('div.lamps', { 'aria-hidden': 'true' });
  const draw = n => lamps.replaceChildren(...Array.from({ length: n }, () => h('i')));
  draw(beats);
  metronome.beats = beats;
  metronome.tick = b => {
    [...lamps.children].forEach((l, i) => l.classList.toggle('on', i === b));
    window.dispatchEvent(new CustomEvent('beat', { detail: b }));
  };
  const out = h('input.bpm', { type: 'number', min: 30, max: 260, value: bpm, 'aria-label': 'Tempo in bpm', id: 'bpm' });
  const set = v => { bpm = Math.min(260, Math.max(30, Math.round(v) || 100)); metronome.bpm = bpm; out.value = bpm; onTempo?.(bpm); };
  metronome.bpm = bpm;
  out.addEventListener('change', () => set(+out.value));
  const go = textBtn(metronome.on ? 'Stopp' : 'Start', () => {
    metronome.on ? metronome.stop() : metronome.start(bpm);
    go.textContent = metronome.on ? 'Stopp' : 'Start';
  }, { class: 'main big' });
  popup({
    title: 'Metronom', anchor,
    body: h('div.metro', {},
      lamps,
      h('div.bpmrow', {}, btn('minus', 'Langsamer', () => set(bpm - 1)), h('label', {}, out, h('span', {}, 'bpm')), btn('plus', 'Schneller', () => set(bpm + 1))),
      segmented([[2, '2'], [3, '3'], [4, '4'], [5, '5'], [6, '6']], beats, n => { metronome.beats = n; metronome.beat = 0; draw(n); }, 'Schläge pro Takt'),
      h('div.two', {}, textBtn('Tempo tippen', () => {
        const t = performance.now();
        taps = taps.filter(x => t - x < 3000).concat(t).slice(-6);
        if (taps.length > 1) set(60000 / ((taps[taps.length - 1] - taps[0]) / (taps.length - 1)));
      }, { class: 'big' }), go),
      h('p.mut.sm', {}, 'Läuft weiter, wenn du dieses Fenster schließt.')),
  });
}

export function tunerPopup(anchor) {
  const strings = [[40, 'E'], [45, 'A'], [50, 'D'], [55, 'G'], [59, 'B'], [64, 'e']];
  const note = h('strong.tn', {}, '–'), cents = h('span.mut', {}, 'Saite anschlagen'), needle = h('i');
  const meter = h('div.meter', {}, h('b'), needle);
  let stream, raf, src;
  const status = h('p.mut.sm', {});
  const label = m => noteLabel(NAMES[m % 12], settings.german);
  const start = async () => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const ac = audio(), an = ac.createAnalyser();
      an.fftSize = 4096;
      src = ac.createMediaStreamSource(stream);
      src.connect(an);
      const buf = new Float32Array(an.fftSize);
      let smooth = null, last = 0;
      const loop = t => {
        raf = requestAnimationFrame(loop);
        if (t - last < 60) return;
        last = t;
        an.getFloatTimeDomainData(buf);
        const f = detectPitch(buf, ac.sampleRate);
        if (!f) return;
        const n = nearestNote(f);
        smooth = smooth && smooth.midi === n.midi ? { midi: n.midi, cents: smooth.cents * 0.6 + n.cents * 0.4 } : n;
        const c = Math.round(smooth.cents);
        note.textContent = label(n.midi);
        cents.textContent = Math.abs(c) <= 4 ? 'stimmt' : c < 0 ? `${-c} Cent zu tief` : `${c} Cent zu hoch`;
        needle.style.left = 50 + c + '%';
        meter.classList.toggle('ok', Math.abs(c) <= 4);
      };
      raf = requestAnimationFrame(loop);
      go.remove();
    } catch {
      status.textContent = 'Kein Zugriff aufs Mikrofon. Du kannst nach Gehör mit den Tönen unten stimmen.';
    }
  };
  const go = textBtn('Mikrofon einschalten', start, { class: 'main big' }, 'mic');
  popup({
    title: 'Stimmgerät', anchor,
    onclose: () => { cancelAnimationFrame(raf); src?.disconnect(); stream?.getTracks().forEach(t => t.stop()); },
    body: h('div.tuner', {}, note, meter, cents, go, status,
      h('div.strings', {}, strings.map(([m, n]) => h('button', { type: 'button', 'aria-label': `Ton ${n} anhören`, onclick: () => strum([m]) }, noteLabel(n.toUpperCase(), settings.german) === 'H' ? 'H' : n)))),
  });
}
