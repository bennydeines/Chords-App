// Tonhöhenerkennung fürs Stimmgerät (YIN-Verfahren).
export function detectPitch(buf, rate, threshold = 0.12) {
  let rms = 0;
  for (const x of buf) rms += x * x;
  rms = Math.sqrt(rms / buf.length);
  if (rms < 0.006) return null;
  const half = buf.length >> 1;
  const maxLag = Math.min(half, Math.floor(rate / 55)), minLag = Math.floor(rate / 1200);
  const d = new Float32Array(maxLag + 1);
  let sum = 0;
  d[0] = 1;
  for (let lag = 1; lag <= maxLag; lag++) {
    let s = 0;
    for (let i = 0; i < half; i++) { const x = buf[i] - buf[i + lag]; s += x * x; }
    sum += s;
    d[lag] = sum ? (s * lag) / sum : 1;
  }
  let lag = -1;
  for (let i = Math.max(2, minLag); i < maxLag; i++) {
    if (d[i] < threshold) { while (i + 1 < maxLag && d[i + 1] < d[i]) i++; lag = i; break; }
  }
  if (lag < 0) return null;
  const a = d[lag - 1], b = d[lag], c = d[lag + 1];
  const shift = a + c - 2 * b ? (a - c) / (2 * (a + c - 2 * b)) : 0;
  return rate / (lag + shift);
}

export function nearestNote(freq, a4 = 440) {
  const midi = 69 + 12 * Math.log2(freq / a4);
  const n = Math.round(midi);
  return { midi: n, cents: Math.round((midi - n) * 100) };
}
export const midiFreq = m => 440 * 2 ** ((m - 69) / 12);
