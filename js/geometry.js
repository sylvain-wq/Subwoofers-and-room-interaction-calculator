(function initializeGeometry(root) {
  'use strict';
  const faces = ['front', 'back', 'left', 'right', 'top', 'bottom'];
  const faceNames = { front: 'Avant', back: 'Arrière', left: 'Gauche', right: 'Droite', top: 'Dessus', bottom: 'Dessous' };
  function emitters(box) {
    return box.emitters === undefined ? [{ face: 'front', x: box.driver.x, z: box.driver.z, diameter: 2 }] : box.emitters;
  }
  function angle(box) { return box.angle === undefined ? 0 : box.angle; }
  function world(box, x, y, z) {
    const a = angle(box) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    x -= box.w / 2; y -= box.d / 2;
    return [box.x + box.w / 2 + c * x - s * y, box.y + box.d / 2 + s * x + c * y, box.z + z];
  }
  function faceSize(box, face) {
    if (face === 'front' || face === 'back') return [box.w, box.h];
    if (face === 'left' || face === 'right') return [box.d, box.h];
    return [box.w, box.d];
  }
  function facePoint(box, face, u, v) {
    if (face === 'front') return world(box, u, 0, v);
    if (face === 'back') return world(box, u, box.d, v);
    if (face === 'left') return world(box, 0, u, v);
    if (face === 'right') return world(box, box.w, u, v);
    return world(box, u, v, face === 'top' ? box.h : 0);
  }
  function local(box, point) {
    const a = angle(box) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    const x = point[0] - box.x - box.w / 2, y = point[1] - box.y - box.d / 2;
    return [c * x + s * y + box.w / 2, -s * x + c * y + box.d / 2, point[2] - box.z];
  }
  function containsPoint(box, point, inset = 0) {
    return local(box, point).every((v, i) => v > inset && v < [box.w, box.d, box.h][i] - inset);
  }
  function crossesBox(box, start, end) {
    const a = local(box, start), b = local(box, end), sizes = [box.w, box.d, box.h], epsilon = 1e-9;
    let low = 0, high = 1;
    for (let i = 0; i < 3; i++) {
      const delta = b[i] - a[i];
      if (Math.abs(delta) < 1e-14) { if (a[i] <= epsilon || a[i] >= sizes[i] - epsilon) return false; }
      else {
        const p = (epsilon - a[i]) / delta, q = (sizes[i] - epsilon - a[i]) / delta;
        low = Math.max(low, Math.min(p, q)); high = Math.min(high, Math.max(p, q));
        if (high <= low) return false;
      }
    }
    return high - low > 1e-10 && high > 1e-8 && low < 1 - 1e-8;
  }
  function faceNormal(box, face) {
    const a = angle(box) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    return { front: [s, -c, 0], back: [-s, c, 0], left: [-c, -s, 0], right: [c, s, 0], top: [0, 0, 1], bottom: [0, 0, -1] }[face];
  }
  function faceCorners(box, face) {
    const [w, h] = faceSize(box, face);
    return [[0, 0], [w, 0], [w, h], [0, h]].map(([u, v]) => facePoint(box, face, u, v));
  }
  function bounds(box, room) {
    const a = angle(box) * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
    const halfX = (c * box.w + s * box.d) / 2, halfY = (s * box.w + c * box.d) / 2;
    return { minX: halfX - box.w / 2, maxX: room.x - halfX - box.w / 2, minY: halfY - box.d / 2, maxY: room.y - halfY - box.d / 2 };
  }
  function clampPosition(box, room) {
    const b = bounds(box, room);
    if (b.minX > b.maxX || b.minY > b.maxY) throw new Error('Ce caisson ne tient pas dans la pièce à cet angle.');
    box.x = Math.max(b.minX, Math.min(b.maxX, box.x));
    box.y = Math.max(b.minY, Math.min(b.maxY, box.y));
  }
  function disk(box, emitter, count) {
    const r = emitter.diameter * .0254 / 2;
    return Array.from({ length: count }, (_, i) => {
      const a = 2 * Math.PI * i / count;
      return facePoint(box, emitter.face, emitter.x + r * Math.cos(a), emitter.z + r * Math.sin(a));
    });
  }
  function radiatingArea(emitter) {
    return emitter.sd === undefined ? Math.PI * (emitter.diameter * .0254 / 2) ** 2 : emitter.sd / 10000;
  }
  function sourceSamples(box) {
    const result = [];
    for (const e of emitters(box)) {
      const surface = radiatingArea(e), area = surface / (Math.PI * (.3048 / 2) ** 2);
      const center = facePoint(box, e.face, e.x, e.z), normal = faceNormal(box, e.face);
      result.push({ point: center, weight: area / 9, normal });
      // Radial Gauss-Radau quadrature in r², with 24 angles per ring.
      for (const sign of [-1, 1]) {
        const radius = Math.sqrt(surface / Math.PI * (6 + sign * Math.sqrt(6)) / 10);
        const weight = area * (16 - sign * Math.sqrt(6)) / (36 * 24);
        for (let i = 0; i < 24; i++) {
          const a = i * Math.PI / 12;
          result.push({ point: facePoint(box, e.face, e.x + radius * Math.cos(a), e.z + radius * Math.sin(a)), weight, normal });
        }
      }
    }
    return result;
  }
  root.RoomGeometry = { faces, faceNames, emitters, angle, world, local, containsPoint, crossesBox, faceNormal, faceSize, facePoint, faceCorners, bounds, clampPosition, disk, radiatingArea, sourceSamples, initializeWorker: initializeGeometry };
})(globalThis);
