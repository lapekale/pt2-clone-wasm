/* YIN pitch estimate for a short mono audio window. */
(function (root) {
  function detectPitch(samples, sampleRate) {
    const size = samples.length;
    const minLag = Math.max(2, Math.floor(sampleRate / 1200));
    const maxLag = Math.min(Math.floor(sampleRate / 40), Math.floor(size / 2));
    if (maxLag <= minLag) return null;
    let energy = 0;
    for (let i = 0; i < size; i++) energy += samples[i] * samples[i];
    if (Math.sqrt(energy / size) < 0.001) return null;
    const difference = new Float32Array(maxLag + 1);
    let sum = 0;
    for (let lag = 1; lag <= maxLag; lag++) {
      let value = 0;
      for (let i = 0; i < size - maxLag; i++) {
        const delta = samples[i] - samples[i + lag];
        value += delta * delta;
      }
      sum += value;
      difference[lag] = sum ? value * lag / sum : 1;
    }
    let lag = minLag;
    while (lag < maxLag && difference[lag] >= 0.22) lag++;
    if (lag === maxLag) return null;
    while (lag + 1 <= maxLag && difference[lag + 1] < difference[lag]) lag++;
    let refined = lag;
    if (lag > 1 && lag < maxLag) {
      const a = difference[lag - 1], b = difference[lag], c = difference[lag + 1];
      const denominator = a - 2 * b + c;
      if (denominator) refined += 0.5 * (a - c) / denominator;
    }
    return sampleRate / refined;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = detectPitch;
  else root.detectPitch = detectPitch;
})(globalThis);
