(function (root) {
  'use strict';
  // Empty rectangular-room reference retained only for analytical and UI tests.
  function grid(s, nx, ny, heights, point, verticalPosition) {
    Acoustics.validate(s);
    if (!s.boxes.length) throw new Error('Ajoutez un subwoofer pour calculer la carte sonore.');
    const room = s.room, k = 2 * Math.PI * s.frequency / 343, limit = 2 * Math.PI * 320 / 343;
    const fields = Array.from({ length: nx * ny * heights.length }, () => [0, 0]);
    const sources = s.boxes.filter(box => !box.muted).flatMap(box => {
      const h = Acoustics.response(box.driver, s.frequency);
      return RoomGeometry.sourceSamples(box).map(sample => ({
        x: sample.point[0], y: sample.point[1], z: sample.point[2], h: h.map(value => value * sample.weight)
      }));
    });
    let modes = 0;
    for (let x = 0; x <= Math.floor(limit * room.x / Math.PI); x++) {
      for (let y = 0; y <= Math.floor(limit * room.y / Math.PI); y++) {
        for (let z = 0; z <= Math.floor(limit * room.z / Math.PI); z++) {
          const kx = Math.PI * x / room.x, ky = Math.PI * y / room.y, kz = Math.PI * z / room.z;
          const k2 = kx * kx + ky * ky + kz * kz;
          if (k2 > limit * limit) continue;
          modes++;
          const normalization = (x ? 2 : 1) * (y ? 2 : 1) * (z ? 2 : 1) / (room.x * room.y * room.z);
          const a = k2 - k * k, b = k * k / room.q, denominator = a * a + b * b;
          let sr = 0, si = 0;
          for (const source of sources) {
            const factor = Math.cos(kx * source.x) * Math.cos(ky * source.y) * Math.cos(kz * source.z);
            sr += source.h[0] * factor; si += source.h[1] * factor;
          }
          const factor = normalization / denominator;
          const re = (sr * a + si * b) * factor, im = (si * a - sr * b) * factor;
          const xs = Array.from({ length: nx }, (_, i) => Math.cos(kx * (point ? point.x : verticalPosition === undefined ? (i + .5) * room.x / nx : verticalPosition)));
          const ys = Array.from({ length: ny }, (_, i) => Math.cos(ky * (point ? point.y : (i + .5) * room.y / ny)));
          for (let layer = 0; layer < heights.length; layer++) {
            const zs = Math.cos(kz * heights[layer]);
            for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
              const v = xs[i] * ys[j] * zs, field = fields[(layer * ny + j) * nx + i];
              field[0] += re * v; field[1] += im * v;
            }
          }
        }
      }
    }
    if (point) return { re: fields[0][0], im: fields[0][1] };
    const power = fields.map(v => v[0] * v[0] + v[1] * v[1]), maximum = Math.max(...power);
    if (!Number.isFinite(maximum) || maximum < 1e-30) throw new Error('Champ nul ou indéterminé : vérifiez les niveaux et les polarités des sources.');
    return { values: power.map(v => Math.max(-60, 10 * Math.log10(Math.max(v / maximum, 1e-30)))),
      nx: verticalPosition === undefined ? nx : ny, ny: verticalPosition === undefined ? ny : heights.length,
      nz: verticalPosition === undefined ? heights.length : 1, heights, modes,
      ...(verticalPosition === undefined ? {} : { orientation: 'vertical', position: verticalPosition }) };
  }
  const pressure = (s, point) => grid(s, 1, 1, [point.z], point);
  async function measureResponse(s, point, cancelled = () => false, progress = () => {}, preview, { step = 1, previewOnly = false } = {}) {
    if (preview) {
      const samples = [];
      for (const frequency of Acoustics.previewFrequencies) {
        if (cancelled()) throw new DOMException('Mesure remplacée.', 'AbortError');
        const p = pressure({ ...s, frequency }, point);
        samples.push({ frequency, power: p.re * p.re + p.im * p.im });
        const peak = Math.max(...samples.map(p => p.power));
        preview(peak >= 1e-30 ? samples.map(p => ({ frequency: p.frequency, db: 10 * Math.log10(Math.max(p.power / peak, 1e-12)) })) : [], samples.length, Acoustics.previewFrequencies.length);
        await new Promise(resolve => setTimeout(resolve, 0));
      }
      if (cancelled()) throw new DOMException('Mesure remplacée.', 'AbortError');
      if (previewOnly) return;
    }
    const samples = [], frequencies = [];
    for (let frequency = 15; frequency <= 200; frequency += step) frequencies.push(frequency);
    if (frequencies[frequencies.length - 1] !== 200) frequencies.push(200);
    const total = frequencies.length;
    for (const frequency of frequencies) {
      if (cancelled()) throw new DOMException('Mesure remplacée.', 'AbortError');
      const p = pressure({ ...s, frequency }, point);
      samples.push({ frequency, power: p.re * p.re + p.im * p.im });
      progress(samples.length, total);
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    if (cancelled()) throw new DOMException('Mesure remplacée.', 'AbortError');
    const maximum = Math.max(...samples.map(p => p.power));
    if (!Number.isFinite(maximum) || maximum < 1e-30) throw new Error('Champ nul au microphone : vérifiez les niveaux et les polarités des subs.');
    return samples.map(p => ({ frequency: p.frequency, db: 10 * Math.log10(Math.max(p.power / maximum, 1e-12)) }));
  }
  root.ModalReference = { pressure, measureResponse, calculate: s => grid(s, 32, 24, [s.slice]),
    calculateVertical: (s, position) => grid(s, 1, 24, Array.from({ length: 12 }, (_, i) => (i + .5) * s.room.z / 12), null, position),
    calculateVolume: s => grid(s, 20, 16, Array.from({ length: 12 }, (_, i) => (i + .5) * s.room.z / 12)) };
})(globalThis);
