(function (root) {
  'use strict';
  const norm = a => Math.sqrt(a.reduce((sum, v) => sum + v * v, 0));
  function divide(ar, ai, br, bi) { const d = br * br + bi * bi; return [(ar * br + ai * bi) / d, (ai * br - ar * bi) / d]; }
  function dot(a, b) {
    let re = 0, im = 0;
    for (let i = 0; i < a.length; i += 2) { re += a[i] * b[i] + a[i + 1] * b[i + 1]; im += a[i] * b[i + 1] - a[i + 1] * b[i]; }
    return [re, im];
  }
  function addScaled(a, b, re, im) {
    for (let i = 0; i < a.length; i += 2) { a[i] += b[i] * re - b[i + 1] * im; a[i + 1] += b[i] * im + b[i + 1] * re; }
  }
  function rotate(values, index, c, sr, si) {
    const ar = values[2 * index], ai = values[2 * index + 1], br = values[2 * index + 2], bi = values[2 * index + 3];
    values[2 * index] = c * ar + sr * br - si * bi;
    values[2 * index + 1] = c * ai + sr * bi + si * br;
    values[2 * index + 2] = -sr * ar - si * ai + c * br;
    values[2 * index + 3] = -sr * ai + si * ar + c * bi;
  }
  async function solve(multiply, b, cancelled, initial) {
    const size = b.length, x = initial ? initial.slice() : new Float64Array(size), normB = norm(b), restart = 96, tolerance = 1e-5;
    if (normB < 1e-25) throw new Error('Champ nul : vérifiez les niveaux et les polarités des subs.');
    let iterations = 0, residual = Infinity, lastYield = performance.now();
    const check = () => { if (cancelled()) throw new DOMException('Calcul remplacé par une nouvelle configuration.', 'AbortError'); };
    while (iterations < 4000) {
      check();
      const r = multiply(x);
      for (let i = 0; i < size; i++) r[i] = b[i] - r[i];
      const beta = norm(r); residual = beta / normB;
      if (residual <= tolerance) return { x, residual, iterations };
      const vectors = [r.map(v => v / beta)], columns = [], rotations = [], g = new Float64Array(2 * (restart + 1));
      g[0] = beta; let used = 0;
      for (let j = 0; j < restart && iterations < 4000; j++, iterations++) {
        const w = multiply(vectors[j]), h = new Float64Array(2 * (restart + 1));
        // Reorthogonalization limits loss of precision near narrow resonances.
        for (let pass = 0; pass < 2; pass++) for (let k = 0; k <= j; k++) {
          const [re, im] = dot(vectors[k], w);
          h[2 * k] += re; h[2 * k + 1] += im; addScaled(w, vectors[k], -re, -im);
        }
        const nextNorm = norm(w); h[2 * j + 2] = nextNorm;
        if (nextNorm > 1e-25) vectors.push(w.map(v => v / nextNorm));
        for (let k = 0; k < j; k++) rotate(h, k, ...rotations[k]);
        const ar = h[2 * j], ai = h[2 * j + 1], br = h[2 * j + 2], bi = h[2 * j + 3];
        const a = Math.hypot(ar, ai), length = Math.hypot(a, br, bi);
        if (length < 1e-30) throw new Error('Solveur acoustique : système singulier.');
        const c = a / length;
        const sr = a ? (ar * br + ai * bi) / (a * length) : br / length;
        const si = a ? (ai * br - ar * bi) / (a * length) : -bi / length;
        rotations.push([c, sr, si]); rotate(h, j, c, sr, si); rotate(g, j, c, sr, si);
        columns.push(h); used = j + 1;
        if (performance.now() - lastYield >= 12) { await new Promise(resolve => setTimeout(resolve, 0)); check(); lastYield = performance.now(); }
        if (Math.hypot(g[2 * j + 2], g[2 * j + 3]) / normB <= tolerance || nextNorm < 1e-25) { iterations++; break; }
      }
      const yr = new Float64Array(used), yi = new Float64Array(used);
      for (let i = used - 1; i >= 0; i--) {
        let re = g[2 * i], im = g[2 * i + 1];
        for (let j = i + 1; j < used; j++) {
          re -= columns[j][2 * i] * yr[j] - columns[j][2 * i + 1] * yi[j];
          im -= columns[j][2 * i] * yi[j] + columns[j][2 * i + 1] * yr[j];
        }
        [yr[i], yi[i]] = divide(re, im, columns[i][2 * i], columns[i][2 * i + 1]);
        addScaled(x, vectors[i], yr[i], yi[i]);
      }
    }
    throw new Error('Le calcul numérique ne converge pas (résidu ' + (residual * 100).toPrecision(3) + ' %). Réduisez Q ou essayez une autre fréquence.');
  }
  function grid(room) {
    const r = RoomShape.normalize(room);
    const narrow = r.shape === 'l' ? Math.min(r.x - r.notchX, r.y - r.notchY) / 3 : r.shape === 'polygon'
      ? Math.min(...r.vertices.map((p, i) => { const q = r.vertices[(i + 1) % r.vertices.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]); })) / 3 : .35;
    const step = Math.min(.35, narrow, 343 / (6 * Acoustics.frequencyRange.max));
    let nx = Math.max(8, Math.ceil(r.x / step)), ny = Math.max(8, Math.ceil(r.y / step)), nz = Math.max(6, Math.ceil(r.z / step));
    const reduction = Math.max(1, Math.cbrt(nx * ny * nz / 7000));
    nx = Math.max(8, Math.floor(nx / reduction)); ny = Math.max(8, Math.floor(ny / reduction)); nz = Math.max(6, Math.floor(nz / reduction));
    const dx = r.x / nx, dy = r.y / ny, dz = r.z / nz, indices = new Int32Array(nx * ny * nz).fill(-1), cells = [];
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      if (RoomShape.inside(r, (i + .5) * dx, (j + .5) * dy, (k + .5) * dz)) {
        indices[(k * ny + j) * nx + i] = cells.length; cells.push([i, j, k]);
      }
    }
    if (!cells.length) throw new Error('Aucune cellule intérieure : agrandissez la pièce.');
    const neighbors = new Int32Array(cells.length * 6).fill(-1), weights = [1 / dx ** 2, 1 / dx ** 2, 1 / dy ** 2, 1 / dy ** 2, 1 / dz ** 2, 1 / dz ** 2];
    const offsets = [[-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]];
    cells.forEach(([i, j, k], index) => {
      offsets.forEach(([di, dj, dk], n) => {
        const x = i + di, y = j + dj, z = k + dk;
        if (x >= 0 && x < nx && y >= 0 && y < ny && z >= 0 && z < nz) neighbors[index * 6 + n] = indices[(z * ny + y) * nx + x];
      });
    });
    const seen = new Set([0]), queue = [0];
    for (let n = 0; n < queue.length; n++) for (let d = 0; d < 6; d++) {
      const i = neighbors[queue[n] * 6 + d]; if (i >= 0 && !seen.has(i)) { seen.add(i); queue.push(i); }
    }
    if (seen.size !== cells.length) throw new Error('La grille sépare la pièce en plusieurs volumes. Élargissez ses branches.');
    return { nx, ny, nz, dx, dy, dz, indices, cells, neighbors, weights };
  }
  function prepare(state) {
    const r = state.room, mesh = grid(r), { nx, ny, nz, dx, dy, dz, indices, cells, neighbors, weights } = mesh;
    const stiffness = cells.map((_, i) => weights.reduce((sum, w, n) => sum + (neighbors[i * 6 + n] >= 0 ? w : 0), 0));
    let previous;
    function interpolation(x, y, z) {
      const coords = [x / dx - .5, y / dy - .5, z / dz - .5], base = coords.map(Math.floor), found = [];
      for (let k = 0; k < 2; k++) for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
        const a = base[0] + i, b = base[1] + j, c = base[2] + k;
        if (a < 0 || a >= nx || b < 0 || b >= ny || c < 0 || c >= nz) continue;
        const index = indices[(c * ny + b) * nx + a];
        const weight = (i ? coords[0] - base[0] : 1 - coords[0] + base[0]) * (j ? coords[1] - base[1] : 1 - coords[1] + base[1]) * (k ? coords[2] - base[2] : 1 - coords[2] + base[2]);
        if (index >= 0 && weight > 0) found.push([index, weight]);
      }
      const sum = found.reduce((s, entry) => s + entry[1], 0);
      if (!sum) throw new Error('Source, microphone ou coupe non résolu par la grille : éloignez le point du toit ou élargissez la branche.');
      return found.map(([i, w]) => [i, w / sum]);
    }
    const sources = state.boxes.map(box => ({ driver: box.driver, samples: RoomGeometry.sourceSamples(box).map(sample => ({
      weight: sample.weight, entries: interpolation(...sample.point)
    })) }));
    return async function (frequency, point, cancelled = () => false, volume = false) {
      if (cancelled()) throw new DOMException('Calcul remplacé par une nouvelle configuration.', 'AbortError');
      const wave = (2 * Math.PI * frequency / 343) ** 2, damping = wave / r.q;
      const multiply = input => {
        const output = new Float64Array(input.length);
        for (let i = 0; i < cells.length; i++) {
          const re = input[2 * i], im = input[2 * i + 1], diagonal = stiffness[i] - wave;
          let a = diagonal * re - damping * im, b = diagonal * im + damping * re;
          for (let n = 0; n < 6; n++) {
            const other = neighbors[i * 6 + n]; if (other < 0) continue;
            a -= weights[n] * input[2 * other]; b -= weights[n] * input[2 * other + 1];
          }
          output[2 * i] = a; output[2 * i + 1] = b;
        }
        return output;
      };
      const source = new Float64Array(cells.length * 2); let sourceScale = 0;
      sources.forEach(box => {
        const h = Acoustics.response(box.driver, frequency);
        box.samples.forEach(sample => {
          sourceScale += Math.hypot(...h) * sample.weight;
          sample.entries.forEach(([i, w]) => { source[2 * i] += h[0] * w * sample.weight; source[2 * i + 1] += h[1] * w * sample.weight; });
        });
        if (norm(source) <= sourceScale * 1e-12) throw new Error('Champ nul : les sources se compensent sur la grille. Vérifiez positions et polarités.');
      });
      const solution = await solve(multiply, source, cancelled, previous);
      previous = solution.x;
      if (point) {
        let re = 0, im = 0;
        for (const [index, w] of interpolation(point.x, point.y, point.z)) {
          re += solution.x[2 * index] * w; im += solution.x[2 * index + 1] * w;
        }
        return { re: re / (dx * dy * dz), im: im / (dx * dy * dz), residual: solution.residual, iterations: solution.iterations };
      }
      const heights = volume ? Array.from({ length: nz }, (_, k) => (k + .5) * dz) : [state.slice];
      const values = [];
      for (let k = 0; k < heights.length; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const x = (i + .5) * dx, y = (j + .5) * dy, z = heights[k];
        if (!RoomShape.inside(r, x, y, z)) { values.push(null); continue; }
        let re = 0, im = 0;
        if (volume) {
          const index = indices[(k * ny + j) * nx + i];
          re = solution.x[2 * index]; im = solution.x[2 * index + 1];
        } else {
          for (const [index, w] of interpolation(x, y, z)) { re += solution.x[2 * index] * w; im += solution.x[2 * index + 1] * w; }
        }
        values.push(re * re + im * im);
      }
      const maximum = Math.max(...values.filter(v => v !== null));
      if (!Number.isFinite(maximum) || maximum < 1e-30) throw new Error('Champ nul ou coupe hors du volume : vérifiez sources et hauteur de coupe.');
      return { nx, ny, nz: heights.length, heights, values: values.map(v => v === null ? null : Math.max(-30, 10 * Math.log10(Math.max(v / maximum, 1e-30)))),
        method: 'Volumes finis 3D', cells: cells.length, iterations: solution.iterations, residual: solution.residual, spacing: [dx, dy, dz] };
    };
  }
  async function calculate(state, volume, cancelled = () => false, point) {
    return prepare(state)(state.frequency, point, cancelled, volume);
  }
  root.NumericalAcoustics = { grid, calculate, prepare };
})(globalThis);
