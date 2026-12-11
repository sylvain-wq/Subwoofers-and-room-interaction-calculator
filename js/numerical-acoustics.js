(function initializeNumericalAcoustics(root) {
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
  async function solve(multiply, b, cancelled, initial, precondition) {
    const size = b.length, x = initial ? initial.slice() : new Float64Array(size), normB = norm(b), restart = 96, tolerance = 1e-7;
    if (normB < 1e-25) throw new Error('Champ nul : vérifiez les niveaux et les polarités des subs.');
    let iterations = 0, residual = Infinity, lastYield = performance.now();
    const check = () => { if (cancelled()) throw new DOMException('Calcul remplacé par une nouvelle configuration.', 'AbortError'); };
    while (iterations < 4000) {
      check();
      const r = multiply(x);
      for (let i = 0; i < size; i++) r[i] = b[i] - r[i];
      const beta = norm(r); residual = beta / normB;
      if (residual <= tolerance) return { x, residual, iterations };
      const vectors = [r.map(v => v / beta)], directions = [], columns = [], rotations = [], g = new Float64Array(2 * (restart + 1));
      g[0] = beta; let used = 0;
      for (let j = 0; j < restart && iterations < 4000; j++, iterations++) {
        const direction = precondition(vectors[j]), w = multiply(direction), h = new Float64Array(2 * (restart + 1));
        directions.push(direction);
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
        addScaled(x, directions[i], yr[i], yi[i]);
      }
    }
    throw new Error('Le calcul numérique ne converge pas (résidu ' + (residual * 100).toPrecision(3) + ' %). Réduisez Q ou essayez une autre fréquence.');
  }
  function grid(room, boxes = []) {
    const r = RoomShape.normalize(room);
    const narrow = r.shape === 'l' ? Math.min(r.x - r.notchX, r.y - r.notchY) / 3 : r.shape === 'polygon'
      ? Math.min(...r.vertices.map((p, i) => { const q = r.vertices[(i + 1) % r.vertices.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]); })) / 3 : .35;
    const step = Math.min(.35, narrow, 343 / (6 * Acoustics.frequencyRange.max));
    let nx = Math.max(8, Math.ceil(r.x / step)), ny = Math.max(8, Math.ceil(r.y / step)), nz = Math.max(6, Math.ceil(r.z / step));
    const reduction = Math.max(1, Math.cbrt(nx * ny * nz / 7000));
    nx = Math.max(8, Math.floor(nx / reduction)); ny = Math.max(8, Math.floor(ny / reduction)); nz = Math.max(6, Math.floor(nz / reduction));
    let edges = [nx, ny, nz].map((n, axis) => Array.from({ length: n + 1 }, (_, i) => i * [r.x, r.y, r.z][axis] / n));
    if (boxes.length) {
      const features = boxes.map(box => {
        const points = RoomShape.footprint(box);
        return { low: [Math.min(...points.map(p => p[0])), Math.min(...points.map(p => p[1])), box.z],
          high: [Math.max(...points.map(p => p[0])), Math.max(...points.map(p => p[1])), box.z + box.h],
          step: [Math.min(box.w, box.d) / 3, Math.min(box.w, box.d) / 3, box.h / 3] };
      });
      function axisEdges(length, axis, farStep) {
        const anchors = [0, length, ...features.flatMap(f => [f.low[axis], f.high[axis]])];
        if (axis < 2) anchors.push(...RoomShape.polygon(r).map(p => p[axis]));
        if (r.roof === 'gable') anchors.push(...(axis === 0 ? [r.x / 2] : axis === 2 ? [r.eaveZ] : []));
        const sorted = anchors.map(v => Math.max(0, Math.min(length, v))).sort((a, b) => a - b).filter((v, i, a) => !i || v - a[i - 1] > 1e-8);
        const result = [0];
        for (let i = 1; i < sorted.length; i++) {
          const a = sorted[i - 1], b = sorted[i], middle = (a + b) / 2;
          const localStep = Math.min(farStep, ...features.filter(f => middle > f.low[axis] && middle < f.high[axis]).map(f => f.step[axis]));
          const count = Math.ceil((b - a) / localStep);
          for (let n = 1; n <= count; n++) result.push(a + (b - a) * n / count);
        }
        return result;
      }
      let farStep = step;
      for (let attempt = 0; ; attempt++) {
        edges = [r.x, r.y, r.z].map((length, axis) => axisEdges(length, axis, Math.min(farStep, length / (axis === 2 ? 6 : 8))));
        if (edges.reduce((product, a) => product * (a.length - 1), 1) <= 9000) break;
        if (attempt === 24) throw new Error('Maillage des coffrets trop complexe pour le navigateur. Réduisez le nombre de caissons ou simplifiez leur disposition.');
        farStep *= 1.4;
      }
      [nx, ny, nz] = edges.map(a => a.length - 1);
    }
    const widths = edges.map(a => a.slice(1).map((v, i) => v - a[i])), centers = edges.map((a, axis) => widths[axis].map((w, i) => a[i] + w / 2));
    const [dx, dy, dz] = widths.map(a => Math.max(...a)), indices = new Int32Array(nx * ny * nz).fill(-1), cells = [], positions = [], volumes = [];
    const represented = boxes.map(() => 0);
    let roomVolume = 0, occupiedVolume = 0;
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const point = [centers[0][i], centers[1][j], centers[2][k]], volume = widths[0][i] * widths[1][j] * widths[2][k];
      if (RoomShape.inside(r, ...point)) {
        roomVolume += volume;
        const solids = boxes.map((box, n) => RoomGeometry.containsPoint(box, point, -1e-10) ? n : -1).filter(n => n >= 0);
        if (solids.length) { occupiedVolume += volume; solids.forEach(n => { represented[n] += volume; }); continue; }
        indices[(k * ny + j) * nx + i] = cells.length; cells.push([i, j, k]); positions.push(point); volumes.push(volume);
      }
    }
    if (represented.some(v => v === 0)) throw new Error('Un coffret n’est pas résolu par le maillage. Modifiez ses dimensions ou sa disposition.');
    if (!cells.length) throw new Error('Aucune cellule intérieure : agrandissez la pièce.');
    const neighbors = new Int32Array(cells.length * 6).fill(-1), weights = new Float64Array(cells.length * 6), stiffness = new Float64Array(cells.length);
    const offsets = [[-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]];
    cells.forEach(([i, j, k], index) => {
      offsets.forEach(([di, dj, dk], n) => {
        const x = i + di, y = j + dj, z = k + dk;
        if (x < 0 || x >= nx || y < 0 || y >= ny || z < 0 || z >= nz) return;
        const other = indices[(z * ny + y) * nx + x];
        if (other < 0 || boxes.some(box => RoomGeometry.crossesBox(box, positions[index], positions[other]))) return;
        neighbors[index * 6 + n] = other;
        const axis = Math.floor(n / 2), area = volumes[index] / widths[axis][[i, j, k][axis]];
        const conductance = area / Math.abs(positions[other][axis] - positions[index][axis]);
        // u = p * sqrt(V) makes nonuniform finite-volume couplings symmetric.
        weights[index * 6 + n] = conductance / Math.sqrt(volumes[index] * volumes[other]);
        stiffness[index] += conductance / volumes[index];
      });
    });
    const seen = new Set([0]), queue = [0];
    for (let n = 0; n < queue.length; n++) for (let d = 0; d < 6; d++) {
      const i = neighbors[queue[n] * 6 + d]; if (i >= 0 && !seen.has(i)) { seen.add(i); queue.push(i); }
    }
    if (seen.size !== cells.length) throw new Error('La grille sépare la pièce en plusieurs volumes. Élargissez ses branches.');
    const overlap = boxes.some((b, i) => boxes.slice(0, i).some(a => Math.min(a.z + a.h, b.z + b.h) - Math.max(a.z, b.z) > 1e-8
      && RoomShape.overlap(RoomShape.footprint(a), RoomShape.footprint(b)) > 1e-8));
    const volumeError = boxes.length && !overlap ? Math.max(...boxes.map((b, i) => Math.abs(represented[i] / (b.w * b.d * b.h) - 1))) : null;
    return { nx, ny, nz, dx, dy, dz, edges, centers, indices, cells, positions, volumes, neighbors, weights, stiffness,
      airVolume: roomVolume - occupiedVolume, occupiedVolume, volumeError, overlap };
  }
  function preconditioner(mesh, wave, damping) {
    const { cells, neighbors, weights, stiffness } = mesh, count = cells.length;
    const diagonal = new Float64Array(count * 2), lower = new Float64Array(count * 12);
    // ILU(0) right preconditioning preserves the original equation's residual.
    for (let i = 0; i < count; i++) {
      let re = stiffness[i] - wave, im = damping;
      for (let n = 0; n < 6; n += 2) {
        const other = neighbors[i * 6 + n]; if (other < 0) continue;
        const weight = weights[i * 6 + n], [a, b] = divide(-weight, 0, diagonal[2 * other], diagonal[2 * other + 1]);
        lower[12 * i + 2 * n] = a; lower[12 * i + 2 * n + 1] = b;
        re += a * weight; im += b * weight;
      }
      if (Math.hypot(re, im) < 1e-25) throw new Error('Préconditionnement acoustique singulier.');
      diagonal[2 * i] = re; diagonal[2 * i + 1] = im;
    }
    return input => {
      const out = input.slice();
      for (let i = 0; i < count; i++) for (let n = 0; n < 6; n += 2) {
        const other = neighbors[i * 6 + n]; if (other < 0) continue;
        const a = lower[12 * i + 2 * n], b = lower[12 * i + 2 * n + 1];
        out[2 * i] -= a * out[2 * other] - b * out[2 * other + 1];
        out[2 * i + 1] -= a * out[2 * other + 1] + b * out[2 * other];
      }
      for (let i = count - 1; i >= 0; i--) {
        let re = out[2 * i], im = out[2 * i + 1];
        for (let n = 1; n < 6; n += 2) {
          const other = neighbors[i * 6 + n]; if (other < 0) continue;
          const weight = weights[i * 6 + n]; re += weight * out[2 * other]; im += weight * out[2 * other + 1];
        }
        [out[2 * i], out[2 * i + 1]] = divide(re, im, diagonal[2 * i], diagonal[2 * i + 1]);
      }
      return out;
    };
  }
  function prepare(state, { cacheFrequencies = false } = {}) {
    const r = state.room, boxes = state.boxes;
    const mesh = grid(r, boxes), { nx, ny, nz, dx, dy, dz, edges, centers, indices, cells, positions, volumes, neighbors, weights, stiffness } = mesh;
    let previous;
    const solutions = new Map();
    function interpolation(x, y, z, normal) {
      const point = [x, y, z];
      const base = centers.map((a, axis) => {
        let low = -1, high = a.length;
        while (high - low > 1) { const mid = Math.floor((high + low) / 2); if (a[mid] <= point[axis]) low = mid; else high = mid; }
        return low;
      });
      const coords = centers.map((a, axis) => {
        const i = base[axis], low = i < 0 ? -a[0] : a[i], high = i + 1 === a.length ? 2 * edges[axis][a.length] - a[i] : a[i + 1];
        return (point[axis] - low) / (high - low);
      }), found = [];
      for (let k = 0; k < 2; k++) for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
        const a = base[0] + i, b = base[1] + j, c = base[2] + k;
        if (a < 0 || a >= nx || b < 0 || b >= ny || c < 0 || c >= nz) continue;
        const index = indices[(c * ny + b) * nx + a];
        const weight = (i ? coords[0] : 1 - coords[0]) * (j ? coords[1] : 1 - coords[1]) * (k ? coords[2] : 1 - coords[2]);
        if (index < 0 || weight <= 0) continue;
        const target = positions[index];
        if (normal && normal.reduce((sum, n, axis) => sum + n * (target[axis] - point[axis]), 0) <= 1e-10) continue;
        if (boxes.some(box => RoomGeometry.crossesBox(box, point, target))) continue;
        if ([.25, .5, .75].some(t => !RoomShape.inside(r, ...point.map((v, axis) => v + t * (target[axis] - v))))) continue;
        found.push([index, weight]);
      }
      const sum = found.reduce((s, entry) => s + entry[1], 0);
      if (!sum) throw new Error('Source, microphone ou coupe non résolu par la grille : éloignez le point du toit ou élargissez la branche.');
      return found.map(([i, w]) => [i, w / sum]);
    }
    const sources = state.boxes.flatMap((box, boxIndex) => box.muted ? [] : [{ driver: box.driver, samples: RoomGeometry.sourceSamples(box).map(sample => {
      if (boxes.length) {
        const outside = sample.point.map((v, axis) => v + 1e-7 * sample.normal[axis]);
        if (!RoomShape.inside(r, ...outside) || boxes.some(b => RoomGeometry.containsPoint(b, outside)))
          throw new Error('S' + (boxIndex + 1) + ' : haut-parleur obstrué par un mur ou un caisson. Dégagez sa face émissive.');
      }
      return { weight: sample.weight, entries: interpolation(...sample.point, boxes.length ? sample.normal : undefined) };
    }) }]);
    async function solveFrequency(frequency, cancelled) {
      const wave = (2 * Math.PI * frequency / 343) ** 2, damping = wave / r.q;
      const multiply = input => {
        const output = new Float64Array(input.length);
        for (let i = 0; i < cells.length; i++) {
          const re = input[2 * i], im = input[2 * i + 1], diagonal = stiffness[i] - wave;
          let a = diagonal * re - damping * im, b = diagonal * im + damping * re;
          for (let n = 0; n < 6; n++) {
            const other = neighbors[i * 6 + n]; if (other < 0) continue;
            a -= weights[i * 6 + n] * input[2 * other]; b -= weights[i * 6 + n] * input[2 * other + 1];
          }
          output[2 * i] = a; output[2 * i + 1] = b;
        }
        return output;
      };
      const source = new Float64Array(cells.length * 2); let sourceScale = 0;
      sources.forEach(box => {
        const h = Acoustics.response(box.driver, frequency);
        box.samples.forEach(sample => {
          sample.entries.forEach(([i, w]) => {
            const strength = w * sample.weight / Math.sqrt(volumes[i]);
            sourceScale += Math.hypot(...h) * strength;
            source[2 * i] += h[0] * strength; source[2 * i + 1] += h[1] * strength;
          });
        });
      });
      if (norm(source) <= sourceScale * 1e-12) throw new Error('Champ nul : les sources se compensent sur la grille. Vérifiez positions et polarités.');
      if (sourceScale < 1e-20) {
        // Solve very quiet crossover signals at a stable scale, then restore their physical amplitude.
        const scaled = source.map(value => value / sourceScale);
        const result = await solve(multiply, scaled, cancelled, null, preconditioner(mesh, wave, damping));
        result.x = result.x.map(value => value * sourceScale);
        return result;
      }
      return solve(multiply, source, cancelled, previous, preconditioner(mesh, wave, damping));
    }
    async function evaluate(frequency, point, cancelled = () => false, volume = false, plane) {
      if (cancelled()) throw new DOMException('Calcul remplacé par une nouvelle configuration.', 'AbortError');
      if (plane && (!['x', 'z'].includes(plane.axis) || !Number.isFinite(plane.position)
        || plane.position < 0 || plane.position > r[plane.axis])) throw new Error('Position de coupe invalide.');
      if (point && boxes.some(box => RoomGeometry.containsPoint(box, [point.x, point.y, point.z], 1e-9)))
        throw new Error('Microphone : la capsule est à l’intérieur d’un coffret. Déplacez le microphone.');
      const cached = solutions.get(frequency), solution = cached || await solveFrequency(frequency, cancelled);
      if (cancelled()) throw new DOMException('Calcul remplacé par une nouvelle configuration.', 'AbortError');
      // Only the 186 supported sweep frequencies are retained (at most ~26 MiB).
      if (cacheFrequencies && Number.isInteger(frequency) && frequency >= Acoustics.frequencyRange.min && frequency <= Acoustics.frequencyRange.max)
        solutions.set(frequency, solution);
      previous = solution.x;
      if (point) {
        let re = 0, im = 0;
        for (const [index, w] of interpolation(point.x, point.y, point.z)) {
          re += solution.x[2 * index] * w / Math.sqrt(volumes[index]); im += solution.x[2 * index + 1] * w / Math.sqrt(volumes[index]);
        }
        return { re, im, residual: solution.residual, iterations: cached ? 0 : solution.iterations, cached: Boolean(cached) };
      }
      const vertical = plane && plane.axis === 'x';
      const heights = volume || vertical ? centers[2] : [plane ? plane.position : state.slice];
      const width = vertical ? ny : nx, depth = vertical ? 1 : ny;
      const values = [];
      for (let k = 0; k < heights.length; k++) for (let j = 0; j < depth; j++) for (let i = 0; i < width; i++) {
        const x = vertical ? plane.position : centers[0][i], y = centers[1][vertical ? i : j], z = heights[k];
        if (!RoomShape.inside(r, x, y, z) || boxes.some(box => RoomGeometry.containsPoint(box, [x, y, z], -1e-10))) { values.push(null); continue; }
        let re = 0, im = 0;
        if (volume) {
          const index = indices[(k * ny + j) * nx + i];
          re = solution.x[2 * index] / Math.sqrt(volumes[index]); im = solution.x[2 * index + 1] / Math.sqrt(volumes[index]);
        } else {
          for (const [index, w] of interpolation(x, y, z)) { re += solution.x[2 * index] * w / Math.sqrt(volumes[index]); im += solution.x[2 * index + 1] * w / Math.sqrt(volumes[index]); }
        }
        values.push(re * re + im * im);
      }
      const maximum = Math.max(...values.filter(v => v !== null));
      if (!Number.isFinite(maximum) || maximum <= 0) throw new Error('Champ nul ou coupe hors du volume : vérifiez sources et hauteur de coupe.');
      return { nx: width, ny: vertical ? heights.length : ny, nz: vertical ? 1 : heights.length, heights,
        ...(vertical ? { orientation: 'vertical', position: plane.position } : {}),
        values: values.map(v => v === null ? null : Math.max(-60, 10 * Math.log10(Math.max(v / maximum, 1e-30)))),
        method: 'Volumes finis 3D', cells: cells.length, iterations: cached ? 0 : solution.iterations, residual: solution.residual, spacing: [dx, dy, dz],
        xEdges: edges[0], yEdges: edges[1], zEdges: edges[2], cabinetObstacles: boxes.length > 0,
        airVolume: mesh.airVolume, occupiedVolume: mesh.occupiedVolume, cabinetVolumeError: mesh.volumeError, overlappingCabinets: mesh.overlap };
    }
    evaluate.cachedSolution = frequency => solutions.get(frequency);
    evaluate.cacheSolution = (frequency, solution) => {
      if (!cacheFrequencies || !Number.isInteger(frequency) || frequency < Acoustics.frequencyRange.min || frequency > Acoustics.frequencyRange.max
        || !solution || !(solution.x instanceof Float64Array) || solution.x.length !== cells.length * 2
        || !solution.x.every(Number.isFinite) || !Number.isFinite(solution.residual) || !Number.isInteger(solution.iterations) || solution.iterations < 0)
        throw new Error('Champ parallèle invalide.');
      solutions.set(frequency, solution);
    };
    return evaluate;
  }
  async function calculate(state, volume, cancelled = () => false, point) {
    return prepare(state)(state.frequency, point, cancelled, volume);
  }
  root.NumericalAcoustics = { grid, calculate, prepare, initializeWorker: initializeNumericalAcoustics };
})(globalThis);
