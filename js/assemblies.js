(function (root) {
  'use strict';
  const clone = value => JSON.parse(JSON.stringify(value));
  const wrap = a => ((a + 180) % 360 + 360) % 360 - 180;
  const members = (boxes, index) => boxes.map((b, i) => i).filter(i => i === index || (boxes[index].arrayId !== undefined && boxes[i].arrayId === boxes[index].arrayId));
  const locked = (boxes, index) => members(boxes, index).some(i => boxes[i].locked);
  function contact(a, b, tolerance = .002) {
    const horizontal = RoomShape.overlap(RoomShape.footprint(a), RoomShape.footprint(b));
    const vertical = Math.min(a.z + a.h, b.z + b.h) - Math.max(a.z, b.z);
    return horizontal >= -tolerance && vertical >= -tolerance && (horizontal <= tolerance || vertical <= tolerance);
  }
  function collides(a, b) {
    return Math.min(a.z + a.h, b.z + b.h) - Math.max(a.z, b.z) > 1e-8 && RoomShape.overlap(RoomShape.footprint(a), RoomShape.footprint(b)) > 1e-8;
  }
  function transform(boxes, index, target, fraction = 1) {
    const original = boxes[index], indices = members(boxes, index), result = boxes.slice();
    const angle = wrap(RoomGeometry.angle(target) - RoomGeometry.angle(original)) * fraction;
    const a = angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    const cx = original.x + original.w / 2, cy = original.y + original.d / 2;
    const dx = (target.x + target.w / 2 - cx) * fraction, dy = (target.y + target.d / 2 - cy) * fraction, dz = (target.z - original.z) * fraction;
    for (const i of indices) {
      const b = boxes[i], x = b.x + b.w / 2 - cx, y = b.y + b.d / 2 - cy, next = clone(i === index ? target : b);
      next.x = cx + c * x - s * y + dx - next.w / 2;
      next.y = cy + s * x + c * y + dy - next.d / 2;
      next.z = b.z + dz; next.angle = wrap(RoomGeometry.angle(b) + angle);
      result[i] = next;
    }
    return result;
  }
  function place(boxes, index, target, room, constrain = false) {
    const indices = members(boxes, index);
    if (locked(boxes, index)) throw new Error('Ce sub ou son array est verrouillé. Déverrouillez-le avant de le déplacer.');
    if (!constrain) return transform(boxes, index, target);
    const b = boxes[index], distance = Math.hypot(target.x - b.x, target.y - b.y, target.z - b.z);
    const radius = Math.max(...indices.map(i => Math.hypot(boxes[i].x + boxes[i].w / 2 - b.x - b.w / 2, boxes[i].y + boxes[i].d / 2 - b.y - b.d / 2) + Math.hypot(boxes[i].w, boxes[i].d) / 2));
    const arc = Math.abs(wrap(RoomGeometry.angle(target) - RoomGeometry.angle(b))) * Math.PI / 180 * radius;
    const steps = Math.max(1, Math.ceil((distance + arc) / .04));
    const valid = fraction => indices.every(i => RoomShape.containsBox(room, transformAt(fraction)[i]));
    let cachedFraction, cached;
    function transformAt(fraction) {
      if (fraction !== cachedFraction) { cached = transform(boxes, index, target, fraction); cachedFraction = fraction; }
      return cached;
    }
    let previous = 0;
    for (let step = 1; step <= steps; step++) {
      const fraction = step / steps;
      if (!valid(fraction)) {
        let low = previous, high = fraction;
        for (let n = 0; n < 28; n++) { const mid = (low + high) / 2; if (valid(mid)) low = mid; else high = mid; }
        return transformAt(low);
      }
      previous = fraction;
    }
    return transformAt(1);
  }
  function duplicate(boxes, index, room) {
    if (boxes.length >= 8) throw new Error('Le projet est limité à huit subs.');
    const original = boxes[index], angle = RoomGeometry.angle(original) * Math.PI / 180;
    for (let n = 1; n <= boxes.length + 1; n++) for (const [x, y, z] of [[original.w * n, 0, 0], [0, original.d * n, 0], [0, 0, original.h * n], [-original.w * n, 0, 0], [0, -original.d * n, 0], [0, 0, -original.h * n]]) {
      const next = clone(original); delete next.arrayId; next.locked = false;
      next.x += Math.cos(angle) * x - Math.sin(angle) * y; next.y += Math.sin(angle) * x + Math.cos(angle) * y; next.z += z;
      if (RoomShape.containsBox(room, next) && boxes.every(b => !collides(b, next))) return [...boxes, next];
    }
    throw new Error('Aucun emplacement libre trouvé pour la copie. Déplacez le sub ou agrandissez la pièce.');
  }
  function attach(boxes, index) {
    const included = new Set(members(boxes, index)); let changed = true;
    while (changed) {
      changed = false;
      boxes.forEach((b, i) => {
        if (!included.has(i) && [...included].some(j => contact(b, boxes[j]))) {
          members(boxes, i).forEach(j => included.add(j)); changed = true;
        }
      });
    }
    if (included.size < 2) throw new Error('Approchez les subs pour que leurs faces se touchent (tolérance : 2 mm), puis attachez-les.');
    const id = Math.max(0, ...boxes.map(b => b.arrayId || 0)) + 1, result = clone(boxes);
    const isLocked = [...included].some(i => result[i].locked);
    included.forEach(i => { result[i].arrayId = id; result[i].locked = isLocked; });
    return result;
  }
  function detach(boxes, index) {
    const result = clone(boxes), indices = members(boxes, index);
    indices.forEach(i => { delete result[i].arrayId; });
    const remaining = new Set(indices.filter(i => i !== index));
    let id = Math.max(0, ...boxes.map(b => b.arrayId || 0));
    while (remaining.size) {
      const component = [remaining.values().next().value]; remaining.delete(component[0]);
      for (let n = 0; n < component.length; n++) for (const i of [...remaining]) if (contact(result[i], result[component[n]])) { remaining.delete(i); component.push(i); }
      if (component.length > 1) { id++; component.forEach(i => { result[i].arrayId = id; }); }
    }
    return result;
  }
  function heights(boxes, index, room) {
    const indices = members(boxes, index), selected = boxes[index];
    return { min: selected.z - Math.min(...indices.map(i => boxes[i].z)),
      max: selected.z + Math.min(...indices.map(i => RoomShape.maxBase(room, boxes[i]) - boxes[i].z)) };
  }
  root.Assemblies = { members, locked, contact, collides, transform, place, duplicate, attach, detach, heights };
})(globalThis);
