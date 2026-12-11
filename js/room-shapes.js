(function initializeRoomShape(root) {
  'use strict';
  const EPS = 1e-10;
  const normalize = r => ({ ...r, shape: r.shape === undefined ? 'rectangle' : r.shape,
    roof: r.roof === undefined ? 'flat' : r.roof, notchX: r.notchX === undefined ? r.x / 2 : r.notchX,
    notchY: r.notchY === undefined ? r.y / 2 : r.notchY, eaveZ: r.eaveZ === undefined ? Math.min(2, r.z) : r.eaveZ });
  const irregular = r => r.shape === 'l' || r.shape === 'polygon' || r.roof === 'gable';
  const cross = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  const area = poly => poly.reduce((sum, p, i) => { const q = poly[(i + 1) % poly.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
  const onSegment = (p, a, b) => Math.abs(cross(a, b, p)) <= EPS * Math.max(1, Math.hypot(b[0] - a[0], b[1] - a[1]))
    && p[0] >= Math.min(a[0], b[0]) - EPS && p[0] <= Math.max(a[0], b[0]) + EPS
    && p[1] >= Math.min(a[1], b[1]) - EPS && p[1] <= Math.max(a[1], b[1]) + EPS;
  function intersects(a, b, c, d) {
    const ab = [cross(a, b, c), cross(a, b, d)], cd = [cross(c, d, a), cross(c, d, b)];
    return (ab[0] * ab[1] < 0 && cd[0] * cd[1] < 0)
      || onSegment(c, a, b) || onSegment(d, a, b) || onSegment(a, c, d) || onSegment(b, c, d);
  }
  function inPolygon(poly, x, y) {
    const p = [x, y]; let included = false;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      if (onSegment(p, a, b)) return true;
      if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) included = !included;
    }
    return included;
  }
  function validate(room) {
    const r = normalize(room);
    if (!['rectangle', 'l', 'polygon'].includes(r.shape) || !['flat', 'gable'].includes(r.roof)) throw new Error('Forme de pièce ou type de toit invalide.');
    if (r.shape === 'l' && (!Number.isFinite(r.notchX) || !Number.isFinite(r.notchY) || r.notchX < .3 || r.notchY < .3 || r.x - r.notchX < .5 || r.y - r.notchY < .5))
      throw new Error('Pièce en L : retrait minimal de 0,3 m et largeur restante de chaque branche d’au moins 0,5 m.');
    if (r.roof === 'gable' && (!Number.isFinite(r.eaveZ) || r.eaveZ < 1 || r.eaveZ > r.z))
      throw new Error('Toit à deux pans : hauteur basse entre 1 m et la hauteur au faîtage.');
    if (r.shape === 'polygon') {
      const p = r.vertices;
      if (!Array.isArray(p) || p.length < 3 || p.length > 32 || p.some(v => !Array.isArray(v) || v.length !== 2 || !v.every(Number.isFinite)))
        throw new Error('Contour invalide : prévoyez de 3 à 32 coins avec des coordonnées finies.');
      if (Math.abs(Math.min(...p.map(v => v[0]))) > EPS || Math.abs(Math.min(...p.map(v => v[1]))) > EPS
        || Math.abs(Math.max(...p.map(v => v[0])) - r.x) > EPS || Math.abs(Math.max(...p.map(v => v[1])) - r.y) > EPS)
        throw new Error('Le contour doit correspondre aux dimensions de la pièce et commencer à X/Y minimum zéro.');
      for (let i = 0; i < p.length; i++) {
        const a = p[i], b = p[(i + 1) % p.length], c = p[(i + 2) % p.length];
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < .1 - EPS)
          throw new Error('Chaque mur doit mesurer au moins 100 mm.');
        if (Math.abs(cross(a, b, c)) < EPS && (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) < 0)
          throw new Error('Les murs ne doivent ni se croiser ni se superposer.');
        for (let j = i + 2; j < p.length; j++) {
          if (i === 0 && j === p.length - 1) continue;
          if (intersects(a, b, p[j], p[(j + 1) % p.length])) throw new Error('Les murs ne doivent ni se croiser ni se superposer.');
        }
      }
      if (Math.abs(area(p)) < .01) throw new Error('Le contour doit enfermer une surface non nulle.');
    }
  }
  function polygon(room) {
    const r = normalize(room);
    if (r.shape === 'polygon') return r.vertices;
    return r.shape === 'l' ? [[0, 0], [r.x, 0], [r.x, r.y - r.notchY], [r.x - r.notchX, r.y - r.notchY], [r.x - r.notchX, r.y], [0, r.y]]
      : [[0, 0], [r.x, 0], [r.x, r.y], [0, r.y]];
  }
  function resize(room, x, y) {
    const next = { ...room, x, y };
    if (room.shape === 'polygon' && Number.isFinite(x) && x > 0 && Number.isFinite(y) && y > 0) {
      const width = Math.max(...room.vertices.map(p => p[0])), depth = Math.max(...room.vertices.map(p => p[1]));
      next.vertices = room.vertices.map(p => [p[0] * x / width, p[1] * y / depth]);
    }
    return next;
  }
  function fromPolygon(room, points) {
    const offset = [0, 1].map(axis => Math.min(...points.map(p => p[axis])));
    const vertices = points.map(p => p.map((v, axis) => v - offset[axis]));
    const next = { ...room, shape: 'polygon', vertices, x: Math.max(...vertices.map(p => p[0])), y: Math.max(...vertices.map(p => p[1])) };
    validate(next);
    const same = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= EPS;
    if (vertices.length === 4 && vertices.every(p => polygon({ ...next, shape: 'rectangle' }).some(q => same(p, q)))) next.shape = 'rectangle';
    if (vertices.length === 6) {
      const candidate = { ...next, shape: 'l', notchX: next.x - vertices[3][0], notchY: next.y - vertices[3][1] };
      if (candidate.notchX >= .3 && candidate.notchY >= .3 && candidate.x - candidate.notchX >= .5 && candidate.y - candidate.notchY >= .5
        && polygon(candidate).every((p, i) => same(p, vertices[i]))) Object.assign(next, candidate);
    }
    if (next.shape !== 'polygon') delete next.vertices;
    return { room: next, offset };
  }
  function preset(room, shape) {
    const next = { ...room, shape };
    delete next.vertices;
    if (shape === 'l') for (const [notch, size] of [['notchX', 'x'], ['notchY', 'y']])
      if (!Number.isFinite(next[notch]) || next[notch] < .3 || next[size] - next[notch] < .5) next[notch] = next[size] / 2;
    if (shape === 'v') return fromPolygon(room, [[room.x / 2, 0], [room.x, room.y], [room.x * .75, room.y],
      [room.x / 2, room.y * .35], [room.x * .25, room.y], [0, room.y]]).room;
    if (shape === 'polygon') next.vertices = polygon(room).map(p => p.slice());
    return next;
  }
  function moveBoundary(room, index, delta, corner) {
    const original = polygon(room), points = original.map(p => p.slice());
    let [dx, dy] = delta;
    if (!corner) {
      const a = points[index], b = points[(index + 1) % points.length], length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const nx = (b[1] - a[1]) / length, ny = (a[0] - b[0]) / length, distance = dx * nx + dy * ny;
      dx = nx * distance; dy = ny * distance;
    }
    for (const i of corner ? [index] : [index, (index + 1) % points.length]) { points[i][0] += dx; points[i][1] += dy; }
    if (area(points) * area(original) <= 0) throw new Error('Un mur ne peut pas traverser le côté opposé.');
    return fromPolygon(room, points);
  }
  function splitEdge(room, index, fraction) {
    const points = polygon(room).map(p => p.slice());
    if (!Number.isInteger(index) || index < 0 || index >= points.length || !Number.isFinite(fraction) || fraction <= 0 || fraction >= 1)
      throw new Error('Cliquez sur une arête, entre deux coins.');
    const a = points[index], b = points[(index + 1) % points.length];
    points.splice(index + 1, 0, a.map((v, axis) => v + (b[axis] - v) * fraction));
    return fromPolygon(room, points).room;
  }
  const triangulations = new WeakMap();
  function triangles(room) {
    if (room.shape !== 'polygon') return rectangles(room, 0, 0, room.x, room.y, 0).flatMap(([x, y, X, Y]) => [[[x, y], [X, y], [X, Y]], [[x, y], [X, Y], [x, Y]]]);
    if (triangulations.has(room.vertices)) return triangulations.get(room.vertices);
    const points = polygon(room).slice(), result = [];
    if (area(points) < 0) points.reverse();
    for (let i = points.length - 1; i >= 0 && points.length > 3; i--)
      if (Math.abs(cross(points[(i + points.length - 1) % points.length], points[i], points[(i + 1) % points.length])) < EPS) points.splice(i, 1);
    while (points.length > 3) {
      const index = points.findIndex((b, i) => {
        const a = points[(i + points.length - 1) % points.length], c = points[(i + 1) % points.length];
        return cross(a, b, c) > EPS && !points.some(p => p !== a && p !== b && p !== c
          && cross(a, b, p) >= -EPS && cross(b, c, p) >= -EPS && cross(c, a, p) >= -EPS);
      });
      if (index < 0) throw new Error('Le contour ne peut pas être triangulé. Vérifiez ses coins.');
      result.push([points[(index + points.length - 1) % points.length], points[index], points[(index + 1) % points.length]]);
      points.splice(index, 1);
    }
    result.push(points.slice()); triangulations.set(room.vertices, result); return result;
  }
  function center(room) {
    const point = [room.shape === 'l' ? (room.x - room.notchX) / 2 : room.x / 2, room.y / 2];
    if (inside(room, ...point)) return point;
    const triangle = triangles(room).slice().sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)))[0];
    return [0, 1].map(axis => triangle.reduce((sum, p) => sum + p[axis], 0) / 3);
  }
  function ceiling(room, x) {
    const r = normalize(room);
    return r.roof === 'gable' ? r.eaveZ + (r.z - r.eaveZ) * (1 - Math.abs(2 * x / r.x - 1)) : r.z;
  }
  function inside(room, x, y, z = 0) {
    return x >= -EPS && y >= -EPS && z >= -EPS && x <= room.x + EPS && y <= room.y + EPS
      && !(room.shape === 'l' && x > room.x - room.notchX + EPS && y > room.y - room.notchY + EPS)
      && (room.shape !== 'polygon' || inPolygon(room.vertices, x, y))
      && z <= ceiling(room, x) + EPS;
  }
  function footprint(box) { return [[0, 0], [box.w, 0], [box.w, box.d], [0, box.d]].map(([x, y]) => RoomGeometry.world(box, x, y, 0).slice(0, 2)); }
  function overlap(a, b) {
    let minimum = Infinity;
    for (const poly of [a, b]) for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length], length = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const axis = [-(q[1] - p[1]) / length, (q[0] - p[0]) / length];
      const ap = a.map(v => v[0] * axis[0] + v[1] * axis[1]), bp = b.map(v => v[0] * axis[0] + v[1] * axis[1]);
      minimum = Math.min(minimum, Math.min(Math.max(...ap), Math.max(...bp)) - Math.max(Math.min(...ap), Math.min(...bp)));
    }
    return minimum;
  }
  function containsBox(room, box) {
    const bounds = RoomGeometry.bounds(box, room);
    if (box.x < bounds.minX - EPS || box.x > bounds.maxX + EPS || box.y < bounds.minY - EPS || box.y > bounds.maxY + EPS
      || box.z < -EPS || box.z > room.z - box.h + EPS) return false;
    const points = footprint(box);
    if (!points.every(([x, y]) => inside(room, x, y, box.z) && inside(room, x, y, box.z + box.h))) return false;
    if (room.shape === 'l') {
      const x = room.x - room.notchX, y = room.y - room.notchY;
      if (overlap(points, [[x, y], [room.x, y], [room.x, room.y], [x, room.y]]) > EPS) return false;
    }
    if (room.shape === 'polygon') {
      const outline = polygon(room);
      for (let i = 0; i < points.length; i++) {
        const a = points[i], b = points[(i + 1) % points.length], dx = b[0] - a[0], dy = b[1] - a[1], cuts = [0, 1];
        for (let j = 0; j < outline.length; j++) {
          const c = outline[j], d = outline[(j + 1) % outline.length], ex = d[0] - c[0], ey = d[1] - c[1], determinant = dx * ey - dy * ex;
          if (Math.abs(determinant) > EPS) {
            const t = ((c[0] - a[0]) * ey - (c[1] - a[1]) * ex) / determinant;
            const u = ((c[0] - a[0]) * dy - (c[1] - a[1]) * dx) / determinant;
            if (t > 0 && t < 1 && u >= -EPS && u <= 1 + EPS) cuts.push(t);
          } else for (const p of [c, d]) if (onSegment(p, a, b)) cuts.push(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy));
        }
        cuts.sort((x, y) => x - y);
        for (let j = 1; j < cuts.length; j++) {
          const t = (cuts[j - 1] + cuts[j]) / 2;
          if (!inPolygon(outline, a[0] + t * dx, a[1] + t * dy)) return false;
        }
      }
    }
    return true;
  }
  function maxBase(room, box) { return Math.min(...footprint(box).map(p => ceiling(room, p[0]))) - box.h; }
  function placeMicrophone(room, boxes, microphone) {
    const obstacles = boxes.map(footprint);
    const side = (p, a, b) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    const free = p => inside(room, p.x, p.y, p.z)
      && obstacles.every(poly => poly.some((a, i) => side([p.x, p.y], a, poly[(i + 1) % poly.length]) < -EPS));
    if (free(microphone)) return microphone;
    const anchor = center(room);
    const at = ([x, y]) => ({ ...microphone, x, y, z: Math.min(microphone.z, ceiling(room, x)) });
    if (free(at(anchor))) return at(anchor);
    function clip(poly, a, b, keepInside) {
      const result = [];
      for (let i = 0; i < poly.length; i++) {
        const p = poly[i], q = poly[(i + 1) % poly.length], d = side(p, a, b), e = side(q, a, b);
        const pIn = keepInside ? d >= 0 : d <= 0, qIn = keepInside ? e >= 0 : e <= 0;
        if (pIn) result.push(p);
        if (pIn !== qIn) {
          const t = d / (d - e);
          result.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
        }
      }
      return result;
    }
    let pieces = room.shape === 'polygon' ? triangles(room) : rectangles(room, 0, 0, room.x, room.y, 0).map(([x, y, X, Y]) => [[x, y], [X, y], [X, Y], [x, Y]]);
    // Subtract convex footprints instead of sampling a grid that could miss narrow gaps.
    for (const obstacle of obstacles) {
      const remaining = [];
      for (let piece of pieces) {
        for (let i = 0; i < obstacle.length && piece.length; i++) {
          const a = obstacle[i], b = obstacle[(i + 1) % obstacle.length];
          const outside = clip(piece, a, b, false);
          const area = outside.reduce((sum, p, j) => { const q = outside[(j + 1) % outside.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0);
          if (Math.abs(area) > EPS) remaining.push(outside);
          piece = clip(piece, a, b, true);
        }
      }
      pieces = remaining;
    }
    const candidates = pieces.map(poly => at([0, 1].map(axis => poly.reduce((sum, p) => sum + p[axis], 0) / poly.length))).filter(free);
    candidates.sort((a, b) => Math.hypot(a.x - anchor[0], a.y - anchor[1]) - Math.hypot(b.x - anchor[0], b.y - anchor[1]));
    if (!candidates.length) throw new Error('Microphone : aucun emplacement au sol libre des caissons. Déplacez un sub ou agrandissez la pièce.');
    return candidates[0];
  }
  function roofEdges(room) {
    const outline = polygon(room), edges = [];
    for (let i = 0; i < outline.length; i++) {
      const a = outline[i], b = outline[(i + 1) % outline.length], middle = room.x / 2;
      const points = [a];
      if (room.roof === 'gable' && (a[0] - middle) * (b[0] - middle) < 0)
        points.push([middle, a[1] + (b[1] - a[1]) * (middle - a[0]) / (b[0] - a[0])]);
      points.push(b);
      for (let j = 1; j < points.length; j++) edges.push([points[j - 1], points[j]].map(p => [...p, ceiling(room, p[0])]));
    }
    edges.push(...ridge(room));
    return edges;
  }
  function verticalIntervals(room, x) {
    const outline = polygon(room), cuts = [0, room.y], intervals = [];
    outline.forEach((a, i) => {
      const b = outline[(i + 1) % outline.length];
      if (a[0] === b[0]) { if (Math.abs(a[0] - x) <= EPS) cuts.push(a[1], b[1]); }
      else { const t = (x - a[0]) / (b[0] - a[0]); if (t >= 0 && t <= 1) cuts.push(a[1] + t * (b[1] - a[1])); }
    });
    const sorted = [...new Set(cuts)].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i++) if (sorted[i] - sorted[i - 1] > EPS && inside(room, x, (sorted[i] + sorted[i - 1]) / 2))
      intervals.push([sorted[i - 1], sorted[i]]);
    return intervals;
  }
  function ridge(room) {
    if (room.roof !== 'gable') return [];
    const x = room.x / 2;
    return verticalIntervals(room, x).map(([a, b]) => [[x, a, room.z], [x, b, room.z]]);
  }
  function rectangles(room, x, y, X, Y, z) {
    if (room.shape === 'polygon') throw new Error('Utilisez les surfaces polygonales pour un contour libre.');
    let left = x, right = X;
    if (room.roof === 'gable' && z > room.eaveZ && room.z > room.eaveZ) {
      const inset = (z - room.eaveZ) * room.x / (2 * (room.z - room.eaveZ));
      left = Math.max(left, inset); right = Math.min(right, room.x - inset);
    }
    if (left >= right) return [];
    if (room.shape !== 'l') return [[left, y, right, Y]];
    const cutX = room.x - room.notchX, cutY = room.y - room.notchY, result = [];
    if (left < cutX) result.push([left, y, Math.min(right, cutX), Y]);
    if (right > cutX && y < cutY) result.push([Math.max(left, cutX), y, right, Math.min(Y, cutY)]);
    return result;
  }
  function clip(poly, axis, bound, greater) {
    const output = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], p = greater ? a[axis] >= bound : a[axis] <= bound, q = greater ? b[axis] >= bound : b[axis] <= bound;
      if (p) output.push(a);
      if (p !== q) {
        const t = (bound - a[axis]) / (b[axis] - a[axis]);
        output.push(a.map((v, j) => j === axis ? bound : v + t * (b[j] - v)));
      }
    }
    return output;
  }
  function patches(room, x, y, X, Y, z, top) {
    if (room.shape !== 'polygon') return rectangles(room, x, y, X, Y, z).map(([a, b, A, B]) => [[a, b], [A, b], [A, B], [a, B]]);
    if (room.roof === 'gable' && z > room.eaveZ && room.z > room.eaveZ) {
      const inset = (z - room.eaveZ) * room.x / (2 * (room.z - room.eaveZ));
      x = Math.max(x, inset); X = Math.min(X, room.x - inset);
    }
    if (x >= X || y >= Y) return [];
    const cuts = [x, X];
    if (room.roof === 'gable') {
      const inset = top === undefined || room.z === room.eaveZ ? 0 : (top - room.eaveZ) * room.x / (2 * (room.z - room.eaveZ));
      cuts.push(...[room.x / 2, inset, room.x - inset].filter(v => v > x && v < X));
    }
    cuts.sort((a, b) => a - b);
    const result = [];
    for (const triangle of triangles(room)) for (let i = 1; i < cuts.length; i++) {
      let poly = clip(clip(clip(clip(triangle, 0, cuts[i - 1], true), 0, cuts[i], false), 1, y, true), 1, Y, false);
      if (poly.length >= 3 && Math.abs(area(poly)) > EPS) result.push(poly);
    }
    return result;
  }
  function translationLines(moving, boundary) {
    const lines = [];
    for (const [edges, points, sign] of [[boundary, moving, 1], [moving, boundary, -1]]) edges.forEach((a, i) => {
      const b = edges[(i + 1) % edges.length], length = Math.hypot(b[0] - a[0], b[1] - a[1]), x = (b[1] - a[1]) / length, y = (a[0] - b[0]) / length;
      points.forEach(p => lines.push([x, y, sign * (x * (a[0] - p[0]) + y * (a[1] - p[1]))]));
    });
    return lines;
  }
  root.RoomShape = { tolerance: EPS, normalize, validate, irregular, polygon, resize, fromPolygon, preset, moveBoundary, splitEdge, triangles, center,
    ceiling, inside, footprint, overlap, containsBox, maxBase, placeMicrophone, roofEdges, ridge, verticalIntervals, rectangles, patches, translationLines, initializeWorker: initializeRoomShape };
})(globalThis);
