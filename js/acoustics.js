(function (root) {
  'use strict';
  const SPEED = 343;
  const frequencyRange = Object.freeze({ min: 15, max: 200, step: 1 });
  // Preserve the truncation margin above the highest simulated frequency.
  const CUTOFF = 1.6 * frequencyRange.max;
  const NX = 32;
  const NY = 24;
  const usesNumerical = s => s.cabinetObstacles !== false || RoomShape.irregular(s.room);

  function validate(s, formatLength) {
    function number(value, min, max, name) {
      if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) throw new Error(name + ' : valeur hors limites (' + min + ' à ' + max + ').');
    }
    function length(value, min, max, name, id) {
      if (typeof value !== 'number' || !Number.isFinite(value) || value < min - RoomShape.tolerance || value > max + RoomShape.tolerance) {
        const format = formatLength || (v => v + ' m');
        throw new Error(name + ' : valeur hors limites (' + format(min, id) + ' à ' + format(max, id) + ').');
      }
    }
    if (!s || typeof s !== 'object' || !s.room || !Array.isArray(s.boxes)) throw new Error('Format de projet invalide.');
    if (s.cabinetObstacles !== undefined && typeof s.cabinetObstacles !== 'boolean') throw new Error('Modèle des coffrets : option invalide.');
    const r = s.room;
    length(r.x, 2, 15, 'Largeur de pièce', 'room-x'); length(r.y, 2, 15, 'Profondeur de pièce', 'room-y');
    length(r.z, 1.8, 8, 'Hauteur de pièce', 'room-z'); number(r.q, 2, 100, 'Q modal');
    RoomShape.validate(r);
    number(s.frequency, frequencyRange.min, frequencyRange.max, 'Fréquence');
    if (!Number.isInteger(s.frequency)) throw new Error('La fréquence doit être un nombre entier de Hz.');
    length(s.slice, 0, r.z, 'Hauteur de carte', 'slice');
    if (s.microphone !== undefined) {
      const m = s.microphone;
      if (!m || typeof m.enabled !== 'boolean') throw new Error('Microphone : état activé/désactivé invalide.');
      length(m.x, 0, 15, 'Microphone, X', 'mic-x'); length(m.y, 0, 15, 'Microphone, Y', 'mic-y'); length(m.z, 0, 8, 'Microphone, hauteur', 'mic-z');
      if (m.enabled && !RoomShape.inside(RoomShape.normalize(r), m.x, m.y, m.z)) throw new Error('Microphone : le point de mesure doit rester dans le contour de la pièce et sous le toit.');
    }
    if (s.boxes.length > 8) throw new Error('Le projet peut contenir de 0 à 8 caissons.');
    s.boxes.forEach((b, i) => {
      const name = 'S' + (i + 1);
      if (!b || !b.driver) throw new Error(name + ' : données manquantes.');
      if (b.locked !== undefined && typeof b.locked !== 'boolean') throw new Error(name + ' : verrouillage invalide.');
      if (b.arrayId !== undefined && (!Number.isSafeInteger(b.arrayId) || b.arrayId < 1)) throw new Error(name + ' : identifiant d’array invalide.');
      length(b.w, .1, 3, name + ', largeur', 'box-w'); length(b.d, .1, 3, name + ', profondeur', 'box-d'); length(b.h, .1, 3, name + ', hauteur', 'box-h');
      number(RoomGeometry.angle(b), -180, 180, name + ', rotation');
      const bounds = RoomGeometry.bounds(b, r);
      length(b.x, bounds.minX, bounds.maxX, name + ', X', 'box-x');
      length(b.y, bounds.minY, bounds.maxY, name + ', Y', 'box-y');
      length(b.z, 0, r.z - b.h, name + ', Z', 'box-z');
      if (!RoomShape.containsBox(RoomShape.normalize(r), b)) throw new Error(name + ' : le caisson dépasse le contour de la pièce ou le toit incliné.');
      const d = b.driver;
      SubResponse.validate(d.response);
      const emitters = RoomGeometry.emitters(b);
      if (!Array.isArray(emitters) || emitters.length < 1) throw new Error(name + ' : prévoyez au moins un haut-parleur.');
      emitters.forEach((e, j) => {
        const label = name + ', haut-parleur ' + (j + 1);
        if (!e || !RoomGeometry.faces.includes(e.face)) throw new Error(label + ' : face invalide.');
        number(e.diameter, 2, 30, label + ', diamètre (pouces)');
        if (!Number.isInteger(e.diameter)) throw new Error(label + ' : choisissez un diamètre entier de 2 à 30 pouces.');
        const [width, height] = RoomGeometry.faceSize(b, e.face), radius = e.diameter * .0254 / 2;
        length(e.x, radius, width - radius, label + ', centre horizontal', 'driver-x');
        length(e.z, radius, height - radius, label + ', centre vertical', 'driver-z');
        for (let k = 0; k < j; k++) {
          const other = emitters[k];
          if (other.face === e.face && Math.hypot(e.x - other.x, e.z - other.z) < radius + other.diameter * .0254 / 2 - 1e-10)
            throw new Error(label + ' : chevauchement avec le haut-parleur ' + (k + 1) + '.');
        }
      });
      number(d.fc, 10, 150, name + ', Fc'); number(d.q, .3, 2, name + ', Qtc');
      number(d.gain, -40, 20, name + ', gain'); number(d.delay, 0, 100, name + ', retard');
      if (typeof d.invert !== 'boolean') throw new Error(name + ' : polarité invalide.');
    });
  }

  function response(driver, frequency) {
    const value = SubResponse.evaluate(driver, frequency);
    const scale = Math.pow(10, driver.gain / 20) * (driver.invert ? -1 : 1);
    const phase = -2 * Math.PI * frequency * driver.delay / 1000;
    const re = scale * value[0], im = scale * value[1];
    return [re * Math.cos(phase) - im * Math.sin(phase), re * Math.sin(phase) + im * Math.cos(phase)];
  }

  function calculateGrid(s, nx, ny, heights, point) {
    const room = s.room, f = s.frequency, k = 2 * Math.PI * f / SPEED;
    const limit = 2 * Math.PI * CUTOFF / SPEED;
    const fields = Array.from({ length: nx * ny * heights.length }, () => [0, 0]);
    const sources = s.boxes.flatMap(box => {
      const h = response(box.driver, f);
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
          const norm = (x ? 2 : 1) * (y ? 2 : 1) * (z ? 2 : 1) / (room.x * room.y * room.z);
          const a = k2 - k * k, b = k * k / room.q, den = a * a + b * b;
          let sr = 0, si = 0;
          for (const source of sources) {
            const factor = Math.cos(kx * source.x) * Math.cos(ky * source.y) * Math.cos(kz * source.z);
            sr += source.h[0] * factor; si += source.h[1] * factor;
          }
          const factor = norm / den;
          const re = (sr * a + si * b) * factor, im = (si * a - sr * b) * factor;
          const xs = Array.from({ length: nx }, (_, i) => Math.cos(kx * (point ? point.x : (i + .5) * room.x / nx)));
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
    const power = fields.map(v => v[0] * v[0] + v[1] * v[1]);
    const max = Math.max(...power);
    if (!Number.isFinite(max) || max < 1e-30) throw new Error('Champ nul ou indéterminé : vérifiez les niveaux et les polarités des sources.');
    return { values: power.map(v => Math.max(-30, 10 * Math.log10(Math.max(v / max, 1e-30)))), nx, ny, nz: heights.length, heights, modes };
  }
  function calculate(s, cancelled) {
    validate(s);
    if (!s.boxes.length) throw new Error('Ajoutez un subwoofer pour calculer la carte sonore.');
    if (usesNumerical(s)) return NumericalAcoustics.calculate(s, false, cancelled);
    return calculateGrid(s, NX, NY, [s.slice]);
  }
  function calculateVolume(s, cancelled) {
    validate(s);
    if (!s.boxes.length) throw new Error('Ajoutez un subwoofer pour calculer la carte sonore.');
    if (usesNumerical(s)) return NumericalAcoustics.calculate(s, true, cancelled);
    return calculateGrid(s, 20, 16, Array.from({ length: 12 }, (_, i) => (i + .5) * s.room.z / 12));
  }
  function validateMeasurement(s, point, cancelled) {
    validate(s);
    if (!point || !['x', 'y', 'z'].every(key => typeof point[key] === 'number' && Number.isFinite(point[key]))
      || !RoomShape.inside(RoomShape.normalize(s.room), point.x, point.y, point.z)) throw new Error('Microphone : position de mesure hors de la pièce.');
    if (s.cabinetObstacles !== false && s.boxes.some(box => RoomGeometry.containsPoint(box, [point.x, point.y, point.z], 1e-9)))
      throw new Error('Microphone : la capsule est à l’intérieur d’un coffret. Déplacez le microphone.');
    if (!s.boxes.length) throw new Error('Ajoutez un subwoofer pour mesurer une réponse.');
    if (cancelled()) throw new DOMException('Mesure remplacée.', 'AbortError');
  }
  function pressure(s, point, cancelled = () => false) {
    validateMeasurement(s, point, cancelled);
    return usesNumerical(s) ? NumericalAcoustics.calculate(s, false, cancelled, point) : calculateGrid(s, 1, 1, [point.z], point);
  }
  async function measureResponse(s, point, cancelled = () => false, progress = () => {}) {
    validateMeasurement(s, point, cancelled);
    const numerical = usesNumerical(s) ? NumericalAcoustics.prepare(s) : null;
    const samples = [], total = (frequencyRange.max - frequencyRange.min) / frequencyRange.step + 1;
    for (let frequency = frequencyRange.min; frequency <= frequencyRange.max; frequency += frequencyRange.step) {
      if (cancelled()) throw new DOMException('Mesure remplacée.', 'AbortError');
      const p = await (numerical ? numerical(frequency, point, cancelled) : calculateGrid({ ...s, frequency }, 1, 1, [point.z], point));
      samples.push({ frequency, power: p.re * p.re + p.im * p.im });
      progress(samples.length, total);
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    if (cancelled()) throw new DOMException('Mesure remplacée.', 'AbortError');
    const maximum = Math.max(...samples.map(p => p.power));
    if (!Number.isFinite(maximum) || maximum < 1e-30) throw new Error('Champ nul au microphone : vérifiez les niveaux et les polarités des subs.');
    return samples.map(p => ({ frequency: p.frequency, db: 10 * Math.log10(Math.max(p.power / maximum, 1e-12)) }));
  }
  root.Acoustics = { frequencyRange, usesNumerical, validate, response, calculate, calculateVolume, pressure, measureResponse };
})(typeof globalThis !== 'undefined' ? globalThis : this);
