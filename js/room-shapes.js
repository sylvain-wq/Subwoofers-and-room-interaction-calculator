(function (root) {
  'use strict';
  const EPS = 1e-10;
  const normalize = r => ({ ...r, shape: r.shape === undefined ? 'rectangle' : r.shape,
    roof: r.roof === undefined ? 'flat' : r.roof, notchX: r.notchX === undefined ? r.x / 2 : r.notchX,
    notchY: r.notchY === undefined ? r.y / 2 : r.notchY, eaveZ: r.eaveZ === undefined ? Math.min(2, r.z) : r.eaveZ });
  const irregular = r => r.shape === 'l' || r.roof === 'gable';
  function validate(room) {
    const r = normalize(room);
    if (!['rectangle', 'l'].includes(r.shape) || !['flat', 'gable'].includes(r.roof)) throw new Error('Forme de pièce ou type de toit invalide.');
    if (r.shape === 'l' && (!Number.isFinite(r.notchX) || !Number.isFinite(r.notchY) || r.notchX < .3 || r.notchY < .3 || r.x - r.notchX < .5 || r.y - r.notchY < .5))
      throw new Error('Pièce en L : retrait minimal de 0,3 m et largeur restante de chaque branche d’au moins 0,5 m.');
    if (r.roof === 'gable' && (!Number.isFinite(r.eaveZ) || r.eaveZ < 1 || r.eaveZ > r.z))
      throw new Error('Toit à deux pans : hauteur basse entre 1 m et la hauteur au faîtage.');
  }
  function polygon(room) {
    const r = normalize(room);
    return r.shape === 'l' ? [[0, 0], [r.x, 0], [r.x, r.y - r.notchY], [r.x - r.notchX, r.y - r.notchY], [r.x - r.notchX, r.y], [0, r.y]]
      : [[0, 0], [r.x, 0], [r.x, r.y], [0, r.y]];
  }
  function ceiling(room, x) {
    const r = normalize(room);
    return r.roof === 'gable' ? r.eaveZ + (r.z - r.eaveZ) * (1 - Math.abs(2 * x / r.x - 1)) : r.z;
  }
  function inside(room, x, y, z = 0) {
    return x >= -EPS && y >= -EPS && z >= -EPS && x <= room.x + EPS && y <= room.y + EPS
      && !(room.shape === 'l' && x > room.x - room.notchX + EPS && y > room.y - room.notchY + EPS)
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
    return true;
  }
  function maxBase(room, box) { return Math.min(...footprint(box).map(p => ceiling(room, p[0]))) - box.h; }
  function placeMicrophone(room, boxes, microphone) {
    const obstacles = boxes.map(footprint);
    const side = (p, a, b) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    const free = p => inside(room, p.x, p.y, p.z)
      && obstacles.every(poly => poly.some((a, i) => side([p.x, p.y], a, poly[(i + 1) % poly.length]) < -EPS));
    if (free(microphone)) return microphone;
    const center = [room.shape === 'l' ? (room.x - room.notchX) / 2 : room.x / 2, room.y / 2];
    const at = ([x, y]) => ({ ...microphone, x, y, z: Math.min(microphone.z, ceiling(room, x)) });
    if (free(at(center))) return at(center);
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
    let pieces = rectangles(room, 0, 0, room.x, room.y, 0).map(([x, y, X, Y]) => [[x, y], [X, y], [X, Y], [x, Y]]);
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
    candidates.sort((a, b) => Math.hypot(a.x - center[0], a.y - center[1]) - Math.hypot(b.x - center[0], b.y - center[1]));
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
    if (room.roof === 'gable') {
      const end = room.shape === 'l' && room.x / 2 > room.x - room.notchX ? room.y - room.notchY : room.y;
      edges.push([[room.x / 2, 0, room.z], [room.x / 2, end, room.z]]);
    }
    return edges;
  }
  function rectangles(room, x, y, X, Y, z) {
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
  root.RoomShape = { tolerance: EPS, normalize, validate, irregular, polygon, ceiling, inside, footprint, overlap, containsBox, maxBase, placeMicrophone, roofEdges, rectangles };
})(globalThis);
