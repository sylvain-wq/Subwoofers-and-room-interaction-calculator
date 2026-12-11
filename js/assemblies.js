(function (root) {
  'use strict';
  const maxBoxes = 16;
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
  function checkPlacement(boxes, index, angle) {
    if (locked(boxes, index)) throw new Error('Ce sub ou son array est verrouillé. Déverrouillez-le avant de le déplacer.');
    if (!Number.isFinite(angle) || Math.abs(angle) > 180)
      throw new Error('S' + (index + 1) + ', rotation : valeur hors limites (-180 à 180).');
  }
  function place(boxes, index, target, room, constrain = false) {
    const indices = members(boxes, index);
    checkPlacement(boxes, index, RoomGeometry.angle(target));
    if (!constrain) return transform(boxes, index, target);
    if (target.z === boxes[index].z && RoomGeometry.angle(target) === RoomGeometry.angle(boxes[index])) {
      const desired = transform(boxes, index, target);
      if (!indices.every(i => RoomShape.containsBox(room, desired[i]))) {
        const fitted = fitGroup(desired, indices, room, true);
        if (fitted) target = { ...target, x: fitted[indices.indexOf(index)].x, y: fitted[indices.indexOf(index)].y };
      }
    }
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
  function rotation(boxes, index, room) {
    const original = clone(boxes), indices = members(original, index), outline = RoomShape.polygon(room);
    const orientation = Math.sign(outline.reduce((sum, p, i) => { const q = outline[(i + 1) % outline.length]; return sum + p[0] * q[1] - p[1] * q[0]; }, 0));
    const contacts = [];
    outline.forEach((a, n) => {
      const b = outline[(n + 1) % outline.length], length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const tx = (b[0] - a[0]) / length, ty = (b[1] - a[1]) / length, x = -ty * orientation, y = tx * orientation, c = x * a[0] + y * a[1];
      const touching = indices.filter(i => {
        const poly = RoomShape.footprint(original[i]), distances = poly.map(p => x * p[0] + y * p[1] - c);
        if (Math.abs(Math.min(...distances)) > 1e-7) return false;
        const along = poly.filter((_, j) => Math.abs(distances[j]) <= 1e-7).map(p => tx * p[0] + ty * p[1]);
        const wall = [tx * a[0] + ty * a[1], tx * b[0] + ty * b[1]];
        return Math.max(...along) >= Math.min(...wall) - 1e-7 && Math.min(...along) <= Math.max(...wall) + 1e-7;
      });
      if (touching.length) contacts.push({ x, y, c, touching });
    });
    return (angle, current = boxes) => {
      checkPlacement(current, index, angle);
      const desired = transform(original, index, { ...original[index], angle });
      // Reuse the original wall contacts so reversing rotation cannot accumulate clearance offsets.
      let xx = 0, xy = 0, yy = 0, rx = 0, ry = 0;
      for (const { x, y, c, touching } of contacts) {
        const distance = c - Math.min(...touching.flatMap(i => RoomShape.footprint(desired[i]).map(p => x * p[0] + y * p[1])));
        xx += x * x; xy += x * y; yy += y * y; rx += x * distance; ry += y * distance;
      }
      const determinant = xx * yy - xy * xy;
      const dx = determinant > 1e-12 ? (rx * yy - ry * xy) / determinant : contacts.length ? rx / (xx + yy) : 0;
      const dy = determinant > 1e-12 ? (ry * xx - rx * xy) / determinant : contacts.length ? ry / (xx + yy) : 0;
      indices.forEach(i => { desired[i].x += dx; desired[i].y += dy; });
      const fitted = fitGroup(desired, indices, room, true);
      if (!fitted) throw new Error('Rotation arrêtée : ce cran ferait sortir un sub de la pièce ou traverser le toit.');
      const result = current.slice();
      indices.forEach((i, n) => {
        const b = fitted[n];
        result[i] = { ...current[i], x: b.x, y: b.y, z: b.z, angle: b.angle };
      });
      return result;
    };
  }
  function tip(boxes, index, room) {
    const indices = members(boxes, index), reference = RoomGeometry.angle(boxes[index]);
    checkPlacement(boxes, index, reference);
    const radians = reference * Math.PI / 180, ux = Math.cos(radians), uy = Math.sin(radians);
    // Compatible yaw angles make the sideways rotation a signed permutation of local axes.
    const matrices = indices.map(i => {
      const difference = wrap(RoomGeometry.angle(boxes[i]) - reference), turns = Math.round(difference / 90);
      if (Math.abs(difference - turns * 90) > 1e-7)
        throw new Error('Basculement impossible : les subs de l’array doivent avoir des angles parallèles ou perpendiculaires.');
      const cos = [1, 0, -1, 0][((turns % 4) + 4) % 4], sin = [0, 1, 0, -1][((turns % 4) + 4) % 4];
      return [[sin * sin, sin * cos, cos], [sin * cos, cos * cos, -sin], [-cos, sin, 0]];
    });
    const points = indices.flatMap(i => {
      const b = boxes[i];
      return RoomShape.footprint(b).flatMap(([x, y]) => [[ux * x + uy * y, b.z], [ux * x + uy * y, b.z + b.h]]);
    });
    const pivotU = (Math.min(...points.map(p => p[0])) + Math.max(...points.map(p => p[0]))) / 2;
    const pivotZ = (Math.min(...points.map(p => p[1])) + Math.max(...points.map(p => p[1]))) / 2;
    const normals = { front: [0, -1, 0], back: [0, 1, 0], left: [-1, 0, 0], right: [1, 0, 0], top: [0, 0, 1], bottom: [0, 0, -1] };
    const result = boxes.slice();
    indices.forEach((i, n) => {
      const b = boxes[i], sizes = [b.w, b.d, b.h], matrix = matrices[n];
      const transform = point => matrix.map(row => row.reduce((sum, value, axis) => sum + value * point[axis], 0));
      const offset = matrix.map(row => row.reduce((sum, value, axis) => sum + (value < 0 ? sizes[axis] : 0), 0));
      const dimensions = matrix.map(row => row.reduce((sum, value, axis) => sum + Math.abs(value) * sizes[axis], 0));
      const emitters = RoomGeometry.emitters(b).map(e => {
        const normal = transform(normals[e.face]);
        const face = RoomGeometry.faces.find(name => normals[name].every((v, axis) => v === normal[axis]));
        let point;
        if (e.face === 'front' || e.face === 'back') point = [e.x, e.face === 'front' ? 0 : b.d, e.z];
        else if (e.face === 'left' || e.face === 'right') point = [e.face === 'left' ? 0 : b.w, e.x, e.z];
        else point = [e.x, e.z, e.face === 'top' ? b.h : 0];
        point = transform(point).map((value, axis) => value + offset[axis]);
        const x = face === 'left' || face === 'right' ? point[1] : point[0];
        const z = face === 'top' || face === 'bottom' ? point[1] : point[2];
        return { ...e, face, x, z };
      });
      const center = RoomGeometry.world(b, b.w / 2, b.d / 2, b.h / 2);
      const u = ux * center[0] + uy * center[1], v = -uy * center[0] + ux * center[1];
      const movedU = pivotU + center[2] - pivotZ, movedZ = pivotZ - (u - pivotU);
      result[i] = { ...b, w: dimensions[0], d: dimensions[1], h: dimensions[2],
        x: ux * movedU - uy * v - dimensions[0] / 2, y: uy * movedU + ux * v - dimensions[1] / 2,
        z: movedZ - dimensions[2] / 2, emitters };
    });
    const minZ = Math.min(...indices.map(i => result[i].z));
    if (minZ < 0) indices.forEach(i => { result[i].z -= minZ; });
    // Preserve the rigid rotation while allowing a shared height correction for the roof.
    const fitted = fitGroup(result, indices, room, true, true);
    if (!fitted) throw new Error('Basculement impossible : le sub ou son array ne tient pas dans la pièce ou sous le toit.');
    indices.forEach((i, n) => { result[i] = fitted[n]; });
    return result;
  }
  function duplicate(boxes, index, room) {
    if (boxes.length >= maxBoxes) throw new Error('Le projet est limité à 16 subs.');
    const original = boxes[index], angle = RoomGeometry.angle(original) * Math.PI / 180;
    for (let n = 1; n <= boxes.length + 1; n++) for (const [x, y] of [[original.w * n, 0], [0, original.d * n], [-original.w * n, 0], [0, -original.d * n]]) {
      const next = clone(original); delete next.arrayId; next.locked = false;
      next.x += Math.cos(angle) * x - Math.sin(angle) * y; next.y += Math.sin(angle) * x + Math.cos(angle) * y; next.z = 0;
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
  function axes(poly) {
    return poly.slice(0, 2).map((p, i) => {
      const q = poly[i + 1], length = Math.hypot(q[0] - p[0], q[1] - p[1]);
      return [(q[1] - p[1]) / length, (p[0] - q[0]) / length];
    });
  }
  function fitGroup(boxes, indices, room, nearest = false, adjustHeight = false) {
    const group = indices.map(i => boxes[i]), floor = nearest && !adjustHeight ? 0 : Math.min(...group.map(b => b.z));
    const footprints = group.map(RoomShape.footprint), points = footprints.flat();
    let minX = -Math.min(...points.map(p => p[0])), maxX = room.x - Math.max(...points.map(p => p[0]));
    const minY = -Math.min(...points.map(p => p[1])), maxY = room.y - Math.max(...points.map(p => p[1]));
    for (let i = 0; i < group.length; i++) {
      const top = group[i].z - floor + group[i].h;
      if (top > room.z + RoomShape.tolerance) return null;
      const inset = room.roof === 'gable' && top > room.eaveZ && room.z > room.eaveZ
        ? (top - room.eaveZ) * room.x / (2 * (room.z - room.eaveZ)) : 0;
      minX = Math.max(minX, inset - Math.min(...footprints[i].map(p => p[0])));
      maxX = Math.min(maxX, room.x - inset - Math.max(...footprints[i].map(p => p[0])));
    }
    if (minX > maxX + RoomShape.tolerance || minY > maxY + RoomShape.tolerance) return null;
    const anchor = RoomShape.center(room);
    const target = nearest ? [0, 0] : [anchor[0]
      - (Math.min(...points.map(p => p[0])) + Math.max(...points.map(p => p[0]))) / 2,
    anchor[1] - (Math.min(...points.map(p => p[1])) + Math.max(...points.map(p => p[1]))) / 2];
    let lines = [[1, 0, minX], [1, 0, maxX], [0, 1, minY], [0, 1, maxY]];
    if (room.shape === 'polygon') for (const poly of footprints) lines.push(...RoomShape.translationLines(poly, RoomShape.polygon(room)));
    const others = nearest ? [] : boxes.filter((b, i) => !indices.includes(i) && RoomShape.containsBox(room, b));
    function at(x, y) {
      if (x < minX - RoomShape.tolerance || x > maxX + RoomShape.tolerance || y < minY - RoomShape.tolerance || y > maxY + RoomShape.tolerance) return null;
      const moved = group.map(b => ({ ...b, x: b.x + x, y: b.y + y }));
      const z = nearest && !adjustHeight ? 0 : Math.max(-floor, Math.min(0, ...moved.map(b => RoomShape.maxBase(room, b) - b.z)));
      moved.forEach(b => { b.z += z; });
      return moved.every(b => RoomShape.containsBox(room, b)) ? moved : null;
    }
    const clear = moved => moved.every(b => others.every(other => !collides(b, other)));
    const initial = at(...target);
    if (initial && clear(initial)) return initial;
    const obstacles = others.map(RoomShape.footprint);
    if (room.shape === 'l') obstacles.push([[room.x - room.notchX, room.y - room.notchY], [room.x, room.y - room.notchY], [room.x, room.y], [room.x - room.notchX, room.y]]);
    for (const poly of footprints) for (const obstacle of obstacles) for (const [x, y] of [...axes(poly), ...axes(obstacle)]) {
      const a = poly.map(p => x * p[0] + y * p[1]), b = obstacle.map(p => x * p[0] + y * p[1]);
      lines.push([x, y, Math.min(...b) - Math.max(...a)], [x, y, Math.max(...b) - Math.min(...a)]);
    }
    lines = [...new Map(lines.map(line => {
      const direction = line[0] < -1e-12 || (Math.abs(line[0]) < 1e-12 && line[1] < 0) ? -1 : 1;
      const normalized = line.map(v => v * direction);
      return [normalized.map(v => Math.abs(v) < 1e-13 ? '0' : v.toPrecision(14)).join(','), normalized];
    })).values()];
    // Feasibility changes only at these contact lines; their intersections also cover narrow or exact fits.
    const candidates = [target];
    for (let i = 0; i < lines.length; i++) {
      const [x, y, c] = lines[i], delta = c - x * target[0] - y * target[1];
      candidates.push([target[0] + x * delta, target[1] + y * delta]);
      for (let j = 0; j < i; j++) {
        const [u, v, d] = lines[j], determinant = x * v - y * u;
        if (Math.abs(determinant) > 1e-12) candidates.push([(c * v - y * d) / determinant, (x * d - c * u) / determinant]);
      }
    }
    candidates.sort((a, b) => Math.hypot(a[0] - target[0], a[1] - target[1]) - Math.hypot(b[0] - target[0], b[1] - target[1]));
    let fallback = null;
    for (const [x, y] of candidates) {
      const moved = at(x, y);
      if (!moved) continue;
      if (!fallback) fallback = moved;
      if (clear(moved)) return moved;
    }
    return fallback;
  }
  function restore(boxes, group, room) {
    if (boxes.length + group.length > maxBoxes) throw new Error('La pièce peut contenir au maximum 16 subs.');
    const used = new Set(boxes.map(b => b.arrayId).filter(id => id !== undefined));
    let id = 1; while (used.has(id)) id++;
    const floor = Math.min(...group.map(b => b.z));
    const incoming = clone(group).map(box => {
      box.z -= floor;
      if (group.length > 1) box.arrayId = id; else delete box.arrayId;
      return box;
    });
    const all = [...boxes, ...incoming], indices = incoming.map((_, i) => boxes.length + i);
    const placed = fitGroup(all, indices, room);
    if (!placed || placed.some(box => boxes.some(other => collides(box, other))))
      throw new Error('Aucun emplacement libre au sol pour les subs entreposés. Déplacez des subs ou agrandissez la pièce.');
    return [...boxes, ...placed];
  }
  function relocate(boxes, room) {
    const result = clone(boxes), done = new Set();
    let moved = false, detached = false;
    boxes.forEach((box, index) => {
      if (done.has(index)) return;
      const indices = members(boxes, index);
      indices.forEach(i => done.add(i));
      if (indices.every(i => RoomShape.containsBox(room, boxes[i]))) return;
      const placed = fitGroup(result, indices, room);
      if (placed) indices.forEach((i, j) => { result[i] = placed[j]; });
      else {
        for (const i of indices) {
          delete result[i].arrayId;
          if (RoomShape.containsBox(room, result[i])) continue;
          const single = fitGroup(result, [i], room);
          if (!single) throw new Error('S' + (i + 1) + ' : ce caisson ne tient pas dans la nouvelle pièce, même séparé de son array. Agrandissez la pièce ou réduisez le caisson.');
          result[i] = single[0];
        }
        detached = indices.length > 1 || detached;
      }
      moved = true;
    });
    const overlapping = moved && result.some((b, i) => result.slice(0, i).some(other => collides(b, other)));
    return { boxes: result, message: moved ? 'Caissons recentrés : vérifiez leur positionnement.'
      + (detached ? ' Un array trop grand a été détaché.' : '')
      + (overlapping ? ' Certains caissons se chevauchent : repositionnez-les.' : '') : '' };
  }
  function move(boxes, index, target, room, constrain = false) {
    const indices = members(boxes, index), floor = Math.min(...indices.map(i => boxes[i].z));
    const grounded = boxes.map((b, i) => indices.includes(i) ? { ...b, z: b.z - floor } : b);
    const placed = place(grounded, index, { ...target, z: grounded[index].z }, room, constrain);
    for (const i of indices) if (!RoomShape.containsBox(room, placed[i]))
      throw new Error('S' + (i + 1) + ' : le caisson dépasse le contour de la pièce ou le toit incliné.');
    return stack(placed, index, room);
  }
  function stack(boxes, index, room) {
    if (members(boxes, index).length > 1) return boxes;
    const b = boxes[index], footprint = RoomShape.footprint(b);
    const supports = boxes.filter((other, i) => i !== index && RoomShape.overlap(footprint, RoomShape.footprint(other)) > 1e-8)
      .sort((a, c) => c.z + c.h - a.z - a.h);
    for (const support of supports) {
      const next = { ...b, x: support.x + (support.w - b.w) / 2, y: support.y + (support.d - b.d) / 2, z: support.z + support.h };
      if (RoomShape.containsBox(room, next) && boxes.every((other, i) => i === index || !collides(next, other))) {
        const result = boxes.slice(); result[index] = next; return result;
      }
    }
    if (supports.length) throw new Error('Empilage impossible à cet endroit : manque de hauteur ou autre caisson au-dessus.');
    const result = boxes.slice(); result[index] = { ...b, z: 0 }; return result;
  }
  function spacing(boxes, index, room, axis) {
    if (!['x', 'y', 'z'].includes(axis)) throw new Error('Axe d’array invalide.');
    const indices = members(boxes, index);
    if (indices.length < 2) return null;
    const bounds = i => {
      const b = boxes[i], points = RoomShape.footprint(b);
      return axis === 'z' ? [b.z, b.z + b.h] : [Math.min(...points.map(p => p[axis === 'x' ? 0 : 1])), Math.max(...points.map(p => p[axis === 'x' ? 0 : 1]))];
    };
    const ordered = indices.slice().sort((i, j) => (bounds(i)[0] + bounds(i)[1]) - (bounds(j)[0] + bounds(j)[1]) || i - j);
    const points = indices.flatMap(i => RoomShape.footprint(boxes[i]));
    const center = [0, 1].map(a => (Math.min(...points.map(p => p[a])) + Math.max(...points.map(p => p[a]))) / 2);
    const floor = Math.min(...indices.map(i => boxes[i].z)), sizes = ordered.map(i => bounds(i)[1] - bounds(i)[0]);
    function at(gap) {
      const result = boxes.slice(), total = sizes.reduce((sum, size) => sum + size, 0) + gap * (indices.length - 1);
      let start = axis === 'z' ? floor : center[axis === 'x' ? 0 : 1] - total / 2;
      ordered.forEach((i, n) => {
        const b = boxes[i], next = { ...b, x: center[0] - b.w / 2, y: center[1] - b.d / 2, z: floor };
        if (axis === 'z') next.z = start;
        else next[axis] += start + sizes[n] / 2 - center[axis === 'x' ? 0 : 1];
        result[i] = next; start += sizes[n] + gap;
      });
      return result;
    }
    const fits = gap => { const placed = at(gap); return indices.every(i => RoomShape.containsBox(room, placed[i])); };
    if (!fits(0)) return null;
    let low = 0, high = room[axis] / (indices.length - 1);
    if (room.shape === 'polygon') {
      const start = at(0), cuts = [0, high];
      ordered.forEach((i, rank) => {
        const b = start[i], velocity = rank - (indices.length - 1) / 2;
        if (axis === 'z') { if (rank) cuts.push((RoomShape.maxBase(room, b) - b.z) / rank); return; }
        const vx = axis === 'x' ? velocity : 0, vy = axis === 'y' ? velocity : 0, poly = RoomShape.footprint(b);
        for (const [x, y, c] of RoomShape.translationLines(poly, RoomShape.polygon(room))) {
          const speed = x * vx + y * vy;
          if (Math.abs(speed) > 1e-12) cuts.push(c / speed);
        }
        if (vx && room.roof === 'gable') {
          const top = b.z + b.h, inset = room.z > room.eaveZ && top > room.eaveZ ? (top - room.eaveZ) * room.x / (2 * (room.z - room.eaveZ)) : 0;
          poly.forEach(p => cuts.push((inset - p[0]) / vx, (room.x - inset - p[0]) / vx));
        }
      });
      const sorted = [...new Set(cuts.filter(v => v >= 0 && v <= high))].sort((a, b) => a - b);
      for (let i = 1; i < sorted.length; i++) {
        const middle = (sorted[i - 1] + sorted[i]) / 2;
        if (!fits(middle)) { high = middle; break; }
        if (!fits(sorted[i])) { high = sorted[i]; break; }
        low = sorted[i];
      }
    }
    for (let n = 0; n < 32; n++) { const mid = (low + high) / 2; if (fits(mid)) low = mid; else high = mid; }
    const current = Math.max(0, Math.min(low, ...ordered.slice(1).map((i, n) => bounds(i)[0] - bounds(ordered[n])[1])));
    return { max: low, current, at(gap) {
      if (!Number.isFinite(gap) || gap < 0 || gap > low + RoomShape.tolerance) throw new Error('Espacement hors des limites de la pièce.');
      if (locked(boxes, index)) throw new Error('Ce sub ou son array est verrouillé. Déverrouillez-le avant de le déplacer.');
      return at(Math.min(gap, low));
    } };
  }
  root.Assemblies = { maxBoxes, members, locked, contact, collides, transform, place, move, rotation, tip, duplicate, attach, detach, heights, relocate, restore, stack, spacing };
})(globalThis);
