(function initializeSubResponse(root) {
  'use strict';
  const flat = () => ({ mode: 'flat', points: [], filters: [], eqEnabled: true });
  function number(value, min, max, label) {
    if (!Number.isFinite(value) || typeof value !== 'number' || value < min || value > max)
      throw new Error(label + ' : valeur attendue entre ' + min + ' et ' + max + '.');
  }
  function validate(r) {
    if (r === undefined) return;
    if (!r || !['flat', 'curve', 'sealed'].includes(r.mode) || typeof r.eqEnabled !== 'boolean')
      throw new Error('Réponse en fréquence : format invalide.');
    if (!Array.isArray(r.points) || r.points.length > 10000 || (r.mode === 'curve' && r.points.length < 2))
      throw new Error('Courbe : prévoyez de 2 à 10 000 points.');
    let previous = 0;
    r.points.forEach(p => {
      if (!p) throw new Error('Point de courbe manquant.');
      number(p.frequency, 1, 24000, 'Fréquence du point (Hz)');
      number(p.db, -120, 120, 'Niveau du point (dB)');
      if (p.frequency <= previous) throw new Error('Les fréquences doivent être uniques et croissantes.');
      previous = p.frequency;
    });
    if (!Array.isArray(r.filters) || r.filters.length > 16) throw new Error('Maximum : 16 filtres paramétriques.');
    r.filters.forEach(f => {
      if (!f) throw new Error('Filtre manquant.');
      number(f.frequency, 10, 200, 'Fréquence PEQ (Hz)');
      number(f.gain, -24, 24, 'Gain PEQ (dB)');
      number(f.q, .1, 30, 'Q du filtre');
    });
    if (r.crossover !== undefined) {
      const c = r.crossover;
      if (!c || !['off', 'lowpass', 'highpass', 'bandpass'].includes(c.mode))
        throw new Error('Crossover : type invalide.');
      for (const edge of [c.high, c.low]) {
        if (!edge || !['butterworth', 'linkwitz-riley'].includes(edge.type))
          throw new Error('Crossover : famille de filtre invalide.');
        number(edge.frequency, 10, 200, 'Fréquence crossover (Hz)');
        const step = edge.type === 'butterworth' ? 6 : 12;
        if (!Number.isInteger(edge.slope) || edge.slope < step || edge.slope > 300 || edge.slope % step !== 0)
          throw new Error('Crossover : pente invalide pour cette famille.');
      }
      if (c.mode === 'bandpass' && c.high.frequency >= c.low.frequency)
        throw new Error('Crossover : la coupure passe-haut doit être inférieure à la coupure passe-bas.');
    }
  }
  function multiply(a, b) { return [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]]; }
  function crossoverEdge(edge, frequency, highpass) {
    const r = frequency / edge.frequency;
    const order = edge.slope / (edge.type === 'butterworth' ? 6 : 12);
    let response = [1, 0];
    if (order % 2) {
      const norm = 1 + r * r;
      response = highpass ? [r * r / norm, r / norm] : [1 / norm, -r / norm];
    }
    for (let k = 0; k < Math.floor(order / 2); k++) {
      const q = 1 / (2 * Math.sin((2 * k + 1) * Math.PI / (2 * order)));
      const a = 1 - r * r, b = r / q, norm = a * a + b * b, factor = highpass ? -r * r : 1;
      response = multiply(response, [factor * a / norm, -factor * b / norm]);
    }
    return edge.type === 'linkwitz-riley' ? multiply(response, response) : response;
  }
  function curveDb(points, frequency) {
    if (frequency <= points[0].frequency) return points[0].db;
    if (frequency >= points[points.length - 1].frequency) return points[points.length - 1].db;
    let low = 0, high = points.length - 1;
    while (high - low > 1) {
      const mid = Math.floor((low + high) / 2);
      if (points[mid].frequency <= frequency) low = mid; else high = mid;
    }
    const a = points[low], b = points[high];
    return a.db + (b.db - a.db) * Math.log(frequency / a.frequency) / Math.log(b.frequency / a.frequency);
  }
  function base(driver, frequency) {
    const response = driver.response, mode = response ? response.mode : 'sealed';
    if (mode === 'flat') return [1, 0];
    if (mode === 'curve') return [Math.pow(10, curveDb(response.points, frequency) / 20), 0];
    const r = frequency / driver.fc, a = 1 - r * r, b = r / driver.q;
    const scale = -r * r / (a * a + b * b);
    return [scale * a, -scale * b];
  }
  function evaluate(driver, frequency, includeEq = true) {
    let value = base(driver, frequency);
    const response = driver.response;
    if (includeEq && response && response.eqEnabled) for (const f of response.filters) {
      const r = frequency / f.frequency, a = 1 - r * r, A = Math.pow(10, f.gain / 40);
      const numerator = r * A / f.q, denominator = r / (A * f.q), norm = a * a + denominator * denominator;
      value = multiply(value, [(a * a + numerator * denominator) / norm, a * (numerator - denominator) / norm]);
    }
    const crossover = response && response.crossover;
    if (includeEq && crossover && crossover.mode !== 'off') {
      if (crossover.mode !== 'lowpass') value = multiply(value, crossoverEdge(crossover.high, frequency, true));
      if (crossover.mode !== 'highpass') value = multiply(value, crossoverEdge(crossover.low, frequency, false));
    }
    return value;
  }
  function csvCells(line, separator) {
    const cells = []; let cell = '', quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (quoted && line[i + 1] === '"') { cell += '"'; i++; }
        else quoted = !quoted;
      } else if (ch === separator && !quoted) { cells.push(cell.trim()); cell = ''; }
      else cell += ch;
    }
    if (quoted) throw new Error('CSV : guillemets non fermés.');
    cells.push(cell.trim()); return cells;
  }
  function parseCsv(text) {
    const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(line => line.trim());
    if (lines.length < 3 || lines.length > 10001) throw new Error('CSV : une entête et 2 à 10 000 lignes sont requises.');
    const candidates = [';', '\t', ','].map(separator => ({ separator, cells: csvCells(lines[0], separator) }));
    const found = candidates.find(c => c.cells.length === 2);
    if (!found) throw new Error('CSV : deux colonnes attendues (fréquence et dB), séparées par virgule, point-virgule ou tabulation.');
    const normalized = found.cells.map(c => c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase());
    const frequencyIndex = normalized.findIndex(c => /freq|^hz$/.test(c));
    const dbIndex = normalized.findIndex(c => /db|niveau|level|amplitude/.test(c));
    if (frequencyIndex < 0 || dbIndex < 0 || frequencyIndex === dbIndex) throw new Error('CSV : nommez les colonnes « Fréquence (Hz) » et « dB ».');
    const points = lines.slice(1).map((line, i) => {
      const cells = csvCells(line, found.separator);
      if (cells.length !== 2 || cells.some(c => !c || !/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:e[+-]?\d+)?$/i.test(c)))
        throw new Error('CSV : valeurs numériques invalides à la ligne ' + (i + 2) + '.');
      return { frequency: Number(cells[frequencyIndex].replace(',', '.')), db: Number(cells[dbIndex].replace(',', '.')) };
    }).sort((a, b) => a.frequency - b.frequency);
    validate({ mode: 'curve', points, filters: [], eqEnabled: true });
    return points;
  }
  root.SubResponse = { flat, validate, evaluate, curveDb, parseCsv, initializeWorker: initializeSubResponse };
})(typeof globalThis !== 'undefined' ? globalThis : this);
