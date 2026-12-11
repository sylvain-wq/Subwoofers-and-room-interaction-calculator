(function (root) {
  'use strict';
  const frequencyRange = Object.freeze({ min: 15, max: 200, step: 1 });
  const previewFrequencies = Object.freeze([15, 20, 25, 31, 40, 50, 63, 80, 100, 125, 160, 200]);
  let measurementCache, mapCache;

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
      if (m.step !== undefined && (!Number.isInteger(m.step) || m.step < 1 || m.step > 5))
        throw new Error('Microphone : le pas doit être un entier de 1 à 5 Hz.');
      length(m.x, 0, 15, 'Microphone, X', 'mic-x'); length(m.y, 0, 15, 'Microphone, Y', 'mic-y'); length(m.z, 0, 8, 'Microphone, hauteur', 'mic-z');
      if (m.enabled && !RoomShape.inside(RoomShape.normalize(r), m.x, m.y, m.z)) throw new Error('Microphone : le point de mesure doit rester dans le contour de la pièce et sous le toit.');
    }
    if (s.boxes.length > Assemblies.maxBoxes) throw new Error('Le projet peut contenir de 0 à 16 caissons.');
    function validateBox(b, name, inRoom) {
      if (!b || !b.driver) throw new Error(name + ' : données manquantes.');
      if (b.locked !== undefined && typeof b.locked !== 'boolean') throw new Error(name + ' : verrouillage invalide.');
      if (b.muted !== undefined && typeof b.muted !== 'boolean') throw new Error(name + ' : état de sourdine invalide.');
      if (b.arrayId !== undefined && (!Number.isSafeInteger(b.arrayId) || b.arrayId < 1)) throw new Error(name + ' : identifiant d’array invalide.');
      length(b.w, .1, 3, name + ', largeur', 'box-w'); length(b.d, .1, 3, name + ', profondeur', 'box-d'); length(b.h, .1, 3, name + ', hauteur', 'box-h');
      number(RoomGeometry.angle(b), -180, 180, name + ', rotation');
      if (inRoom) {
        const bounds = RoomGeometry.bounds(b, r);
        length(b.x, bounds.minX, bounds.maxX, name + ', X', 'box-x');
        length(b.y, bounds.minY, bounds.maxY, name + ', Y', 'box-y');
        length(b.z, 0, r.z - b.h, name + ', Z', 'box-z');
        if (!RoomShape.containsBox(RoomShape.normalize(r), b)) throw new Error(name + ' : le caisson dépasse le contour de la pièce ou le toit incliné.');
      } else {
        length(b.x, -15, 30, name + ', X', 'box-x'); length(b.y, -15, 30, name + ', Y', 'box-y'); length(b.z, 0, 8, name + ', Z', 'box-z');
      }
      const d = b.driver;
      SubResponse.validate(d.response);
      const emitters = RoomGeometry.emitters(b);
      if (!Array.isArray(emitters) || emitters.length < 1) throw new Error(name + ' : prévoyez au moins un haut-parleur.');
      emitters.forEach((e, j) => {
        const label = name + ', haut-parleur ' + (j + 1);
        if (!e || !RoomGeometry.faces.includes(e.face)) throw new Error(label + ' : face invalide.');
        number(e.diameter, 2, 30, label + ', diamètre (pouces)');
        if (!Number.isInteger(e.diameter)) throw new Error(label + ' : choisissez un diamètre entier de 2 à 30 pouces.');
        if (e.sd !== undefined && (typeof e.sd !== 'number' || !Number.isFinite(e.sd) || e.sd <= 0 || e.sd > Math.PI * (e.diameter * .0254 / 2) ** 2 * 10000))
          throw new Error(label + ' : Sd doit être positif et ne pas dépasser la surface du diamètre nominal.');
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
    }
    s.boxes.forEach((b, i) => validateBox(b, 'S' + (i + 1), true));
    if (s.storage !== undefined) {
      if (!Array.isArray(s.storage)) throw new Error('Entreposage : format invalide.');
      s.storage.forEach((group, i) => {
        if (!Array.isArray(group) || !group.length || group.length > Assemblies.maxBoxes)
          throw new Error('Entreposage : groupe de caissons invalide.');
        group.forEach((box, j) => validateBox(box, 'Réserve ' + (i + 1) + ', S' + (j + 1), false));
        if (group.length > 1 && (group[0].arrayId === undefined || group.some(box => box.arrayId !== group[0].arrayId)))
          throw new Error('Entreposage : array incohérent.');
      });
    }
  }

  function response(driver, frequency) {
    const value = SubResponse.evaluate(driver, frequency);
    const scale = Math.pow(10, driver.gain / 20) * (driver.invert ? -1 : 1);
    const phase = -2 * Math.PI * frequency * driver.delay / 1000;
    const re = scale * value[0], im = scale * value[1];
    return [re * Math.cos(phase) - im * Math.sin(phase), re * Math.sin(phase) + im * Math.cos(phase)];
  }

  function calculateMap(s, volume, plane, cancelled) {
    validate(s);
    if (!s.boxes.length) throw new Error('Ajoutez un subwoofer pour calculer la carte sonore.');
    if (s.boxes.every(box => box.muted)) throw new Error('Tous les subs sont en sourdine : aucune carte ni réponse à afficher.');
    if (plane && (!['x', 'z'].includes(plane.axis) || !Number.isFinite(plane.position)
      || plane.position < 0 || plane.position > s.room[plane.axis])) throw new Error('Position de coupe invalide.');
    const key = JSON.stringify([s.room, s.boxes, s.frequency]);
    if (!mapCache || mapCache.key !== key)
      mapCache = { key, numerical: NumericalAcoustics.prepare(JSON.parse(JSON.stringify(s)), { cacheFrequencies: true }) };
    return mapCache.numerical(s.frequency, null, cancelled, volume, plane);
  }
  const calculate = (s, cancelled) => calculateMap(s, false, { axis: 'z', position: s.slice }, cancelled);
  function calculateVolume(s, cancelled) {
    return calculateMap(s, true, null, cancelled);
  }
  const calculateVertical = (s, position, cancelled) => calculateMap(s, false, { axis: 'x', position }, cancelled);
  function validateMeasurement(s, point, cancelled) {
    validate(s);
    if (!point || !['x', 'y', 'z'].every(key => typeof point[key] === 'number' && Number.isFinite(point[key]))
      || !RoomShape.inside(RoomShape.normalize(s.room), point.x, point.y, point.z)) throw new Error('Microphone : position de mesure hors de la pièce.');
    if (s.boxes.some(box => RoomGeometry.containsPoint(box, [point.x, point.y, point.z], 1e-9)))
      throw new Error('Microphone : la capsule est à l’intérieur d’un coffret. Déplacez le microphone.');
    if (!s.boxes.length) throw new Error('Ajoutez un subwoofer pour mesurer une réponse.');
    if (s.boxes.every(box => box.muted)) throw new Error('Tous les subs sont en sourdine : aucune carte ni réponse à afficher.');
    if (cancelled()) throw new DOMException('Mesure remplacée.', 'AbortError');
  }
  function pressure(s, point, cancelled = () => false) {
    validateMeasurement(s, point, cancelled);
    return NumericalAcoustics.calculate(s, false, cancelled, point);
  }
  function measurementWorker() {
    self.onmessage = async event => {
      try {
        const { state, point, frequencies, start, includeFields } = event.data;
        const numerical = NumericalAcoustics.prepare(state, { cacheFrequencies: includeFields });
        for (let i = 0; i < frequencies.length; i++) {
          const p = await numerical(frequencies[i], point);
          const field = includeFields ? numerical.cachedSolution(frequencies[i]) : undefined;
          const copy = field && { ...field, x: field.x.slice() };
          self.postMessage({ index: start + i, power: p.re * p.re + p.im * p.im, field: copy }, copy ? [copy.x.buffer] : []);
        }
      } catch (error) {
        self.postMessage({ error: error.message });
      }
    };
  }
  async function parallelSweep(s, point, frequencies, cancelled, progress, includeFields = false) {
    if (typeof Worker === 'undefined') throw new Error('Calcul parallèle indisponible : utilisez le mode normal.');
    const count = Math.min(4, Math.max(1, navigator.hardwareConcurrency || 2), frequencies.length);
    const workers = [], samples = new Array(frequencies.length);
    let timer, workerUrl, completed = 0;
    try {
      // Reuse the loaded solver factories so workers also work on file: pages.
      const modules = [RoomGeometry, RoomShape, SubResponse, NumericalAcoustics];
      const source = modules.map(module => '(' + module.initializeWorker.toString() + ')(self);').join('\n')
        + '\nself.Acoustics = { frequencyRange: ' + JSON.stringify(frequencyRange) + ', response: (' + response.toString() + ') };\n'
        + '(' + measurementWorker.toString() + ')();';
      workerUrl = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
      await new Promise((resolve, reject) => {
        let settled = false;
        const fail = error => { if (!settled) { settled = true; reject(error); } };
        timer = setInterval(() => {
          if (cancelled()) fail(new DOMException('Mesure remplacée.', 'AbortError'));
        }, 50);
        for (let i = 0; i < count; i++) {
          const worker = new Worker(workerUrl);
          workers.push(worker);
          worker.onerror = event => { event.preventDefault(); fail(new Error('Calcul parallèle impossible : ' + (event.message || 'erreur du worker.'))); };
          worker.onmessageerror = () => fail(new Error('Calcul parallèle impossible : réponse du worker illisible.'));
          worker.onmessage = event => {
            if (settled) return;
            if (cancelled()) { fail(new DOMException('Mesure remplacée.', 'AbortError')); return; }
            const data = event.data;
            if (data && data.error) { fail(new Error('Calcul parallèle impossible : ' + data.error)); return; }
            if (!data || !Number.isInteger(data.index) || data.index < 0 || data.index >= frequencies.length
              || samples[data.index] !== undefined || !Number.isFinite(data.power) || data.power < 0) {
              fail(new Error('Calcul parallèle impossible : résultat du worker invalide.')); return;
            }
            samples[data.index] = { frequency: frequencies[data.index], power: data.power };
            try { progress(++completed, frequencies.length, samples[data.index], data.field); } catch (error) { fail(error); return; }
            if (completed === frequencies.length) { settled = true; resolve(); }
          };
          const start = Math.floor(i * frequencies.length / count), end = Math.floor((i + 1) * frequencies.length / count);
          worker.postMessage({ state: s, point, frequencies: frequencies.slice(start, end), start, includeFields });
        }
      });
    } finally {
      clearInterval(timer); workers.forEach(worker => worker.terminate());
      if (workerUrl) URL.revokeObjectURL(workerUrl);
    }
    return samples;
  }
  async function measureResponse(s, point, cancelled = () => false, progress = () => {}, preview, { step = 1, previewOnly = false, parallel = false } = {}) {
    if (!Number.isInteger(step) || step < 1 || step > 5) throw new Error('Microphone : le pas doit être un entier de 1 à 5 Hz.');
    if (previewOnly && typeof preview !== 'function') throw new Error('Microphone : fonction d’aperçu requise.');
    validateMeasurement(s, point, cancelled);
    let numerical;
    if (preview || !parallel) {
      const key = JSON.stringify([s.room, s.boxes]);
      if (!measurementCache || measurementCache.key !== key)
        measurementCache = { key, numerical: NumericalAcoustics.prepare(JSON.parse(JSON.stringify(s)), { cacheFrequencies: true }) };
      numerical = measurementCache.numerical;
    }
    if (preview) {
      const coarse = [];
      const report = sample => {
        coarse.push(sample); coarse.sort((a, b) => a.frequency - b.frequency);
        const peak = Math.max(...coarse.map(p => p.power));
        preview(peak > 0 ? coarse.map(p => ({ frequency: p.frequency, db: 10 * Math.log10(Math.max(p.power / peak, 1e-12)) })) : [], coarse.length, previewFrequencies.length);
      };
      const missing = [];
      for (const frequency of previewFrequencies) {
        if (cancelled()) throw new DOMException('Mesure remplacée.', 'AbortError');
        if (parallel && !numerical.cachedSolution(frequency)) { missing.push(frequency); continue; }
        const p = await numerical(frequency, point, cancelled);
        report({ frequency, power: p.re * p.re + p.im * p.im });
        await new Promise(resolve => setTimeout(resolve, 0));
      }
      if (missing.length) await parallelSweep(s, point, missing, cancelled, (_, __, sample, field) => {
        numerical.cacheSolution(sample.frequency, field);
        report(sample);
      }, true);
      if (cancelled()) throw new DOMException('Mesure remplacée.', 'AbortError');
      if (previewOnly) return;
    }
    let samples = [];
    const frequencies = [];
    for (let frequency = frequencyRange.min; frequency <= frequencyRange.max; frequency += step) frequencies.push(frequency);
    if (frequencies[frequencies.length - 1] !== frequencyRange.max) frequencies.push(frequencyRange.max);
    const total = frequencies.length;
    if (parallel) samples = await parallelSweep(s, point, frequencies, cancelled, progress);
    else {
      let lastYield = performance.now();
      for (const frequency of frequencies) {
        if (cancelled()) throw new DOMException('Mesure remplacée.', 'AbortError');
        const p = await numerical(frequency, point, cancelled);
        samples.push({ frequency, power: p.re * p.re + p.im * p.im });
        progress(samples.length, total);
        if (performance.now() - lastYield >= 12) { await new Promise(resolve => setTimeout(resolve, 0)); lastYield = performance.now(); }
      }
    }
    if (cancelled()) throw new DOMException('Mesure remplacée.', 'AbortError');
    const maximum = Math.max(...samples.map(p => p.power));
    if (!Number.isFinite(maximum) || maximum <= 0) throw new Error('Champ nul au microphone : vérifiez les niveaux et les polarités des subs.');
    return samples.map(p => ({ frequency: p.frequency, db: 10 * Math.log10(Math.max(p.power / maximum, 1e-12)) }));
  }
  root.Acoustics = { frequencyRange, previewFrequencies, validate, response, calculate, calculateVolume, calculateVertical, pressure, measureResponse };
})(typeof globalThis !== 'undefined' ? globalThis : this);
