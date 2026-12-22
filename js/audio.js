import { midiFreq } from './core/pitch.js';

let ctx;
export function audio() {
  ctx ||= new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state !== 'running') ctx.resume();
  return ctx;
}

const plucks = new Map();
/** Gezupfte Saite nach Karplus-Strong */
function pluck(midi) {
  const ac = audio(), key = midi + '@' + ac.sampleRate;
  if (plucks.has(key)) return plucks.get(key);
  const rate = ac.sampleRate, len = Math.floor(rate * 2.4), n = Math.round(rate / midiFreq(midi) - 0.5);
  const buf = ac.createBuffer(1, len, rate), out = buf.getChannelData(0);
  const ring = new Float32Array(n);
  let prev = 0;
  for (let i = 0; i < n; i++) { const x = Math.random() * 2 - 1; ring[i] = prev = prev * 0.45 + x * 0.55; }
  for (let i = 0, p = 0; i < len; i++) {
    const q = (p + 1) % n;
    out[i] = ring[p];
    ring[p] = (ring[p] + ring[q]) * 0.5 * 0.9965;
    p = q;
  }
  const fade = Math.floor(rate * 0.2);
  for (let i = 0; i < fade; i++) out[len - 1 - i] *= i / fade;
  plucks.set(key, buf);
  return buf;
}

export function strum(pitches, gap = 0.035) {
  const ac = audio(), t = ac.currentTime + 0.03;
  const g = ac.createGain();
  g.gain.value = 0.5 / Math.sqrt(pitches.length);
  g.connect(ac.destination);
  pitches.forEach((p, i) => {
    const s = ac.createBufferSource();
    s.buffer = pluck(p);
    s.connect(g);
    s.start(t + i * gap);
  });
}

export const metronome = {
  on: false, bpm: 100, beats: 4, tick: null, timer: 0, next: 0, beat: 0,
  start(bpm, beats) {
    const ac = audio();
    if (bpm) this.bpm = bpm;
    if (beats) this.beats = beats;
    this.on = true;
    this.beat = 0;
    this.next = ac.currentTime + 0.1;
    clearInterval(this.timer);
    this.timer = setInterval(() => this.plan(), 25);
  },
  plan() {
    const ac = audio();
    while (this.next < ac.currentTime + 0.12) {
      const o = ac.createOscillator(), g = ac.createGain(), first = this.beat === 0;
      o.frequency.value = first ? 1560 : 1040;
      g.gain.setValueAtTime(first ? 0.5 : 0.32, this.next);
      g.gain.exponentialRampToValueAtTime(0.001, this.next + 0.05);
      o.connect(g).connect(ac.destination);
      o.start(this.next);
      o.stop(this.next + 0.06);
      const b = this.beat, wait = Math.max(0, (this.next - ac.currentTime) * 1000);
      setTimeout(() => this.on && this.tick?.(b), wait);
      this.beat = (this.beat + 1) % this.beats;
      this.next += 60 / this.bpm;
    }
  },
  stop() { this.on = false; clearInterval(this.timer); this.tick?.(-1); },
};
