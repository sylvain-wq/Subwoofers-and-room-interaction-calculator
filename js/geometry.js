(function (root) {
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
  function sourceSamples(box) {
    const result = [];
    for (const e of emitters(box)) {
      const area = Math.pow(e.diameter / 12, 2);
      const center = facePoint(box, e.face, e.x, e.z);
      result.push({ point: center, weight: area / 4 });
      // Seven-point disk quadrature: exact second moments, normalized to disk area.
      const radius = e.diameter * .0254 / 2 * Math.sqrt(2 / 3);
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3;
        result.push({ point: facePoint(box, e.face, e.x + radius * Math.cos(a), e.z + radius * Math.sin(a)), weight: area / 8 });
      }
    }
    return result;
  }
  root.RoomGeometry = { faces, faceNames, emitters, angle, world, faceSize, facePoint, faceCorners, bounds, clampPosition, disk, sourceSamples };
})(globalThis);
