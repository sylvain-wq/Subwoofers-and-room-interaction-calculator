(function (root) {
  'use strict';
  const $ = id => document.getElementById(id);
  const dialog = $('drawing-dialog'), plan = $('drawing-plan'), faceCanvas = $('drawing-face');
  const unitInfo = { mm: [1000, 'mm'], m: [1, 'm'], in: [1 / .0254, 'po'], ft: [1 / .3048, 'pi'] };
  const ids = ['drawing-w', 'drawing-d', 'drawing-h', 'drawing-u', 'drawing-v'];
  const units = {}, shown = {};
  let draft, kind, selected, stored, source = 0, apply, gesture = null, boundary = null, adjustment = '', splitting = false;
  const box = () => stored ? draft.storage[stored.group][stored.member] : draft.boxes[selected];
  const grouped = () => stored ? draft.storage[stored.group].length > 1 : Assemblies.members(draft.boxes, selected).length > 1;
  const dimensions = () => kind === 'room' ? draft.room : box();
  const keys = () => kind === 'room' ? ['x', 'y', 'z'] : ['w', 'd', 'h'];
  const emitter = () => box().emitters[source];
  function error(message) { $('drawing-error').textContent = message; $('drawing-error').hidden = !message; }
  function setSplitMode(active) {
    splitting = active; $('drawing-split').setAttribute('aria-pressed', String(active));
    plan.style.cursor = active ? 'crosshair' : kind === 'room' ? 'default' : 'grab';
  }
  function display(value, id) { return String(Number((value * unitInfo[units[id]][0]).toFixed({ mm: 1, m: 3, in: 2, ft: 3 }[units[id]]))); }
  function write(id, value) { $(id).value = display(value, id); shown[id] = $(id).value; }
  function read(id, original) { return $(id).value === shown[id] ? original : $(id).valueAsNumber / unitInfo[units[id]][0]; }
  for (const id of ids) {
    const input = $(id), label = input.closest('label'), wrapper = document.createElement('span'), select = document.createElement('select');
    label.htmlFor = id; wrapper.className = 'length-input'; select.id = id + '-unit';
    select.setAttribute('aria-label', 'Unité : ' + label.textContent.trim());
    input.before(wrapper); wrapper.append(input, select);
    select.addEventListener('change', () => {
      readFields();
      units[id] = select.value; fill(); draw();
    });
    input.addEventListener('input', () => { readFields(); check(); draw(); });
  }
  function readFields() {
    const d = dimensions(), k = keys();
    ids.slice(0, 3).forEach((id, i) => { d[k[i]] = read(id, d[k[i]]); });
    if (kind === 'room' && d.shape === 'polygon') draft.room = RoomShape.resize(d, d.x, d.y);
    if (kind === 'box') {
      emitter().x = read('drawing-u', emitter().x); emitter().z = read('drawing-v', emitter().z);
      if ($('drawing-sd').value === '' && !$('drawing-sd').validity.badInput) delete emitter().sd;
      else emitter().sd = $('drawing-sd').valueAsNumber;
    }
    ids.forEach(id => { shown[id] = $(id).value; });
  }
  function check() {
    try {
      if (kind === 'room') {
        const next = { ...draft, slice: Math.min(draft.slice, draft.room.z) };
        Acoustics.validate({ ...next, boxes: [], microphone: next.microphone && { ...next.microphone, enabled: false } });
        const placed = Assemblies.relocate(next.boxes, next.room);
        next.boxes = placed.boxes;
        if (next.microphone && next.microphone.enabled) next.microphone = RoomShape.placeMicrophone(next.room, next.boxes, next.microphone);
        Acoustics.validate(next); draft = next;
        if (placed.message) {
          adjustment = placed.message; $('drawing-adjustment').textContent = adjustment; $('drawing-adjustment').hidden = false;
        }
      }
      Acoustics.validate(draft); error(''); return true;
    }
    catch (e) { error(e.message); return false; }
  }
  function fill() {
    const d = dimensions(), k = keys();
    ids.slice(0, 3).forEach((id, i) => write(id, d[k[i]]));
    if (kind === 'room') $('drawing-shape').value = d.shape;
    if (kind === 'box') {
      $('drawing-emitter').replaceChildren();
      box().emitters.forEach((e, i) => {
        const option = document.createElement('option'); option.value = i;
        option.textContent = (i + 1) + ' — ' + e.diameter + ' po · ' + RoomGeometry.faceNames[e.face];
        $('drawing-emitter').appendChild(option);
      });
      $('drawing-emitter').value = source;
      $('drawing-face-select').value = emitter().face; $('drawing-diameter').value = emitter().diameter;
      $('drawing-sd').value = emitter().sd === undefined ? '' : emitter().sd;
      write('drawing-u', emitter().x); write('drawing-v', emitter().z);
      $('drawing-remove').disabled = box().emitters.length === 1;
    }
    ids.forEach(id => { $(id + '-unit').value = units[id]; });
  }
  function coordinates(canvas, event) {
    const rect = canvas.getBoundingClientRect();
    return [(event.clientX - rect.left) * canvas.width / rect.width, (event.clientY - rect.top) * canvas.height / rect.height];
  }
  function planTransform() {
    const d = dimensions(), k = keys(), max = kind === 'room' ? 15 : 3;
    if (kind === 'room') {
      const scale = Math.min(440 / d.x, 340 / d.y);
      return { extent: 350 / scale, scale, x: (650 - d.x * scale) / 2, y: (500 - d.y * scale) / 2, yDirection: 1 };
    }
    const extent = Math.min(max, Math.max(kind === 'room' ? 6 : 1, Math.max(d[k[0]], d[k[1]]) * 1.2));
    return { extent, scale: 350 / extent, x: 90, y: 430, yDirection: -1 };
  }
  const planPoint = (t, x, y) => [t.x + x * t.scale, t.y + t.yDirection * y * t.scale];
  function faceTransform() {
    const [w, h] = RoomGeometry.faceSize(box(), emitter().face);
    const scale = Math.min(500 / w, 320 / h);
    return { w, h, scale, x: (650 - w * scale) / 2, y: (440 + h * scale) / 2 };
  }
  function validDimensions() {
    const d = dimensions();
    return keys().every(key => Number.isFinite(d[key]) && d[key] > 0 && d[key] <= 15);
  }
  function text(ctx, value, x, y, size = 15) { ctx.fillStyle = '#dce4d9'; ctx.font = size + 'px Arial'; ctx.fillText(I18n.text(value), x, y); }
  function draw() {
    const ctx = plan.getContext('2d'), d = dimensions(), k = keys();
    ctx.clearRect(0, 0, plan.width, plan.height);
    if (!validDimensions()) {
      faceCanvas.getContext('2d').clearRect(0, 0, 650, 440);
      return;
    }
    const t = { ...(gesture && gesture.type === 'plan' ? gesture.transform : planTransform()) };
    if (gesture && gesture.offset && kind === 'room') { t.x += gesture.offset[0] * t.scale; t.y += gesture.offset[1] * t.scale; }
    const w = d[k[0]] * t.scale, h = d[k[1]] * t.scale;
    ctx.strokeStyle = '#2c352d'; ctx.lineWidth = 1;
    if (kind === 'room') {
      for (let x = (t.x % 35 + 35) % 35; x < 650; x += 35) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 500); ctx.stroke();
      }
      for (let y = (t.y % 35 + 35) % 35; y < 500; y += 35) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(650, y); ctx.stroke();
      }
    } else for (let i = 0; i <= 10; i++) {
      const offset = i * 35;
      ctx.beginPath(); ctx.moveTo(t.x, t.y - offset); ctx.lineTo(t.x + 350, t.y - offset); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(t.x + offset, t.y); ctx.lineTo(t.x + offset, t.y - 350); ctx.stroke();
    }
    const outline = kind === 'room' ? RoomShape.polygon(d) : [[0, 0], [d[k[0]], 0], [d[k[0]], d[k[1]]], [0, d[k[1]]]];
    ctx.beginPath();
    outline.forEach(([x, y], i) => i ? ctx.lineTo(...planPoint(t, x, y)) : ctx.moveTo(...planPoint(t, x, y)));
    ctx.closePath(); ctx.fillStyle = '#a5cf2d28'; ctx.fill();
    ctx.strokeStyle = '#a5cf2d'; ctx.lineWidth = 2; ctx.stroke();
    if (kind === 'room' && d.roof === 'gable') {
      ctx.setLineDash([6, 4]);
      for (const edge of RoomShape.ridge(d)) {
        ctx.beginPath(); ctx.moveTo(...planPoint(t, ...edge[0]));
        ctx.lineTo(...planPoint(t, ...edge[1])); ctx.stroke();
      }
      ctx.setLineDash([]);
    }
    if (kind === 'room') {
      const ratio = plan.width / plan.getBoundingClientRect().width, radius = 6 * ratio, fontSize = Math.max(13, 12 * ratio);
      if (boundary && !boundary.corner) {
        const a = outline[boundary.index], b = outline[(boundary.index + 1) % outline.length];
        ctx.beginPath(); ctx.moveTo(...planPoint(t, ...a)); ctx.lineTo(...planPoint(t, ...b));
        ctx.strokeStyle = '#ffdb70'; ctx.lineWidth = 4; ctx.stroke();
      }
      outline.forEach(([x, y], i) => {
        ctx.beginPath(); ctx.arc(...planPoint(t, x, y), radius, 0, 2 * Math.PI);
        ctx.fillStyle = boundary && boundary.corner && boundary.index === i ? '#ffdb70' : '#dfff99';
        ctx.fill(); ctx.strokeStyle = '#172017'; ctx.lineWidth = 2; ctx.stroke();
      });
      outline.forEach((a, i) => {
        const b = outline[(i + 1) % outline.length], dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
        const label = display(length, 'drawing-w') + ' ' + unitInfo[units['drawing-w']][1];
        const x = t.x + (a[0] + b[0]) / 2 * t.scale + dy / length * 18 * ratio;
        const y = t.y + (a[1] + b[1]) / 2 * t.scale - dx / length * 18 * ratio;
        ctx.font = fontSize + 'px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const width = ctx.measureText(label).width + 8 * ratio, height = fontSize + 6 * ratio;
        ctx.fillStyle = '#141b14'; ctx.fillRect(x - width / 2, y - height / 2, width, height); text(ctx, label, x, y, fontSize);
      });
      ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
    }
    if (kind === 'box') {
      text(ctx, display(d[k[0]], 'drawing-w') + ' ' + unitInfo[units['drawing-w']][1] + ' · X', t.x, t.y + 28);
      text(ctx, display(d[k[1]], 'drawing-d') + ' ' + unitInfo[units['drawing-d']][1] + ' · Y', t.x + w + 10, t.y - h / 2);
    }
    $('drawing-size').textContent = splitting ? 'Cliquez sur une arête pour ajouter un coin. Recliquez sur le bouton pour annuler.'
      : 'Grille : ' + display(t.extent / 10, 'drawing-w') + ' ' + unitInfo[units['drawing-w']][1]
      + (kind === 'room' ? ' par carreau. Glissez un mur ou une boule ronde.' : ' par carreau. Glissez pour redessiner les dimensions au sol.');
    if (kind !== 'box') return;
    const fc = faceCanvas.getContext('2d'), f = faceTransform();
    fc.clearRect(0, 0, 650, 440); fc.fillStyle = '#253022';
    fc.fillRect(f.x, f.y - f.h * f.scale, f.w * f.scale, f.h * f.scale);
    fc.strokeStyle = '#a5cf2d'; fc.strokeRect(f.x, f.y - f.h * f.scale, f.w * f.scale, f.h * f.scale);
    box().emitters.forEach((e, i) => {
      if (e.face !== emitter().face || !Number.isFinite(e.x) || !Number.isFinite(e.z)) return;
      const x = f.x + e.x * f.scale, y = f.y - e.z * f.scale;
      fc.beginPath(); fc.arc(x, y, e.diameter * .0254 / 2 * f.scale, 0, 2 * Math.PI);
      fc.fillStyle = i === source ? '#536b29' : '#121a18'; fc.fill(); fc.strokeStyle = i === source ? '#dfff99' : '#d1dbd0'; fc.stroke();
      text(fc, String(i + 1), x - 5, y + 5);
    });
    text(fc, RoomGeometry.faceNames[emitter().face] + ' · vue en coordonnées locales de la face', 24, 28);
    text(fc, '0', f.x - 18, f.y + 18);
  }
  function hitBoundary(position, transform, corners = true) {
    const points = RoomShape.polygon(draft.room).map(([x, y]) => planPoint(transform, x, y));
    const tolerance = 12 * plan.width / plan.getBoundingClientRect().width;
    const corner = points.findIndex(p => Math.hypot(position[0] - p[0], position[1] - p[1]) <= tolerance);
    if (corners && corner >= 0) return { index: corner, corner: true };
    let nearest = null, distance = tolerance;
    points.forEach((a, i) => {
      const b = points[(i + 1) % points.length], dx = b[0] - a[0], dy = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((position[0] - a[0]) * dx + (position[1] - a[1]) * dy) / (dx * dx + dy * dy)));
      const d = Math.hypot(position[0] - a[0] - t * dx, position[1] - a[1] - t * dy);
      if (d < distance) { distance = d; nearest = { index: i, corner: false, fraction: t }; }
    });
    return nearest;
  }
  function addEmitter(x, z) {
    if (!validDimensions()) { error('Corrigez les dimensions avant de placer un haut-parleur.'); return; }
    const b = box(), face = emitter().face, diameter = Number($('drawing-diameter').value), radius = diameter * .0254 / 2;
    const [w, h] = RoomGeometry.faceSize(b, face);
    const fits = (u, v) => u >= radius - 1e-10 && u <= w - radius + 1e-10 && v >= radius - 1e-10 && v <= h - radius + 1e-10 &&
      b.emitters.every(e => e.face !== face || Math.hypot(u - e.x, v - e.z) >= radius + e.diameter * .0254 / 2 - 1e-10);
    let position = null;
    if (x !== undefined) {
      if (fits(x, z)) position = [x, z];
    } else {
      // Grid search proposes a position; the user can pack the remaining space manually.
      for (let v = radius; v <= h - radius + 1e-10 && !position; v += radius / 2)
        for (let u = radius; u <= w - radius + 1e-10; u += radius / 2)
          if (fits(u, v)) { position = [u, v]; break; }
    }
    if (!position) { error('Pas de place à cet endroit pour ce diamètre. Choisissez un plus petit disque, une autre face, ou agrandissez le caisson.'); return; }
    b.emitters.push({ face, diameter, x: position[0], z: position[1] }); source = b.emitters.length - 1;
    fill(); check(); draw();
  }
  plan.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    if (kind === 'box' && grouped()) { error('Détachez ce sub avant de redimensionner son caisson.'); return; }
    readFields();
    if (!validDimensions()) { error('Corrigez les dimensions avant de dessiner.'); return; }
    const transform = planTransform(), start = coordinates(plan, event);
    if (kind === 'room') {
      boundary = hitBoundary(start, transform, !splitting);
      if (splitting) {
        event.preventDefault();
        try {
          if (!boundary) throw new Error('Cliquez sur une arête, entre deux coins.');
          const next = { ...draft, room: RoomShape.splitEdge(draft.room, boundary.index, boundary.fraction) };
          Acoustics.validate(next);
          draft = next; boundary = { index: boundary.index + 1, corner: true };
          setSplitMode(false); error(''); fill();
        } catch (e) { error(e.message); }
        draw(); return;
      }
      if (!boundary) { draw(); return; }
    }
    gesture = { type: 'plan', transform, start, original: JSON.parse(JSON.stringify(draft)), offset: [0, 0] };
    plan.setPointerCapture(event.pointerId); event.preventDefault(); draw();
  });
  plan.addEventListener('pointermove', event => {
    if (!gesture || gesture.type !== 'plan') {
      if (kind === 'room' && validDimensions()) {
        const hit = hitBoundary(coordinates(plan, event), planTransform(), !splitting);
        plan.style.cursor = splitting ? 'crosshair' : hit ? 'grab' : 'default';
        if (splitting) { boundary = hit; draw(); }
      }
      return;
    }
    const p = coordinates(plan, event), t = gesture.transform, d = dimensions(), k = keys();
    if (kind === 'room') {
      try {
        const delta = [p[0] - gesture.start[0], p[1] - gesture.start[1]].map(v => Math.round(v / t.scale * 1000) / 1000);
        const moved = RoomShape.moveBoundary(gesture.original.room, boundary.index, delta, boundary.corner);
        const next = JSON.parse(JSON.stringify(gesture.original)); next.room = moved.room;
        Acoustics.validate({ ...next, boxes: [], microphone: next.microphone && { ...next.microphone, enabled: false } });
        next.boxes.forEach(b => { b.x -= moved.offset[0]; b.y -= moved.offset[1]; });
        if (next.microphone) {
          next.microphone.x = Math.max(0, Math.min(next.room.x, next.microphone.x - moved.offset[0]));
          next.microphone.y = Math.max(0, Math.min(next.room.y, next.microphone.y - moved.offset[1]));
        }
        draft = next; gesture.offset = moved.offset; fill(); check(); draw();
      } catch (e) { error(e.message); }
      return;
    }
    const min = kind === 'room' ? 2 : .1, max = kind === 'room' ? 15 : 3;
    d[k[0]] = Math.min(max, Math.max(min, Math.round(Math.abs(p[0] - gesture.start[0]) / t.scale * 1000) / 1000));
    d[k[1]] = Math.min(max, Math.max(min, Math.round(Math.abs(p[1] - gesture.start[1]) / t.scale * 1000) / 1000));
    fill(); check(); draw();
  });
  faceCanvas.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    readFields();
    if (!validDimensions()) { error('Corrigez les dimensions avant de placer un haut-parleur.'); return; }
    const t = faceTransform(), p = coordinates(faceCanvas, event), x = (p[0] - t.x) / t.scale, z = (t.y - p[1]) / t.scale;
    const hit = box().emitters.findIndex(e => e.face === emitter().face && Math.hypot(x - e.x, z - e.z) <= e.diameter * .0254 / 2);
    if (hit < 0) { addEmitter(x, z); return; }
    source = hit;
    gesture = { type: 'source', transform: t, offset: [x - emitter().x, z - emitter().z] };
    fill(); draw(); faceCanvas.setPointerCapture(event.pointerId);
  });
  faceCanvas.addEventListener('pointermove', event => {
    if (!gesture || gesture.type !== 'source') return;
    const p = coordinates(faceCanvas, event), t = gesture.transform, e = emitter(), radius = e.diameter * .0254 / 2;
    e.x = Math.max(radius, Math.min(t.w - radius, (p[0] - t.x) / t.scale - gesture.offset[0]));
    e.z = Math.max(radius, Math.min(t.h - radius, (t.y - p[1]) / t.scale - gesture.offset[1]));
    fill(); check(); draw();
  });
  for (const canvas of [plan, faceCanvas]) for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
    canvas.addEventListener(type, () => { gesture = null; draw(); });
  $('drawing-shape').addEventListener('change', () => {
    try {
      readFields(); draft.room = RoomShape.preset(draft.room, $('drawing-shape').value);
      boundary = null; setSplitMode(false); check(); fill(); draw();
    } catch (e) { error(e.message); $('drawing-shape').value = draft.room.shape; }
  });
  $('drawing-split').addEventListener('click', () => {
    readFields();
    if (!check() && !splitting) return;
    gesture = null; boundary = null; setSplitMode(!splitting); draw();
  });
  $('drawing-emitter').addEventListener('change', () => { readFields(); source = Number($('drawing-emitter').value); fill(); draw(); });
  $('drawing-face-select').addEventListener('change', () => {
    readFields(); emitter().face = $('drawing-face-select').value; fill(); check(); draw();
  });
  $('drawing-diameter').addEventListener('change', () => {
    readFields(); emitter().diameter = Number($('drawing-diameter').value); fill(); check(); draw();
  });
  $('drawing-sd').addEventListener('input', () => { readFields(); check(); draw(); });
  $('drawing-add').addEventListener('click', () => { readFields(); addEmitter(); });
  $('drawing-remove').addEventListener('click', () => {
    if (box().emitters.length <= 1) return;
    readFields(); box().emitters.splice(source, 1); source = Math.min(source, box().emitters.length - 1); fill(); check(); draw();
  });
  for (const id of ['drawing-close', 'drawing-cancel']) $(id).addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { gesture = null; setSplitMode(false); });
  $('drawing-apply').addEventListener('click', () => {
    readFields();
    if (!check()) return;
    apply(draft, adjustment); dialog.close();
  });
  document.addEventListener('languagechange', () => { if (dialog.open) draw(); });
  root.addEventListener('resize', () => { if (dialog.open) { gesture = null; draw(); } });
  root.DrawingEditors = {
    open(nextKind, state, index, system, fieldUnits, callback, storedBox = null) {
      kind = nextKind; selected = index; stored = storedBox; draft = JSON.parse(JSON.stringify(state)); source = 0; apply = callback; gesture = null;
      boundary = null; setSplitMode(false);
      adjustment = ''; $('drawing-adjustment').hidden = true;
      $('drawing-title').textContent = kind === 'room' ? 'Dessiner la pièce' : 'Dessiner le caisson et ses haut-parleurs';
      $('drawing-help').textContent = kind === 'room'
        ? 'Choisissez une forme ici. Glissez chaque mur séparément, y compris le creux du L ; les boules déplacent les coins indépendamment pour créer des angles. Les cotes changent les dimensions hors tout. Les modifications restent dans cette fenêtre jusqu’à Appliquer. Annuler ou Échap les abandonne.'
        : 'Glissez dans le plan pour régler les dimensions hors tout, puis ajustez les cotes. Les modifications restent dans cette fenêtre jusqu’à Appliquer. Annuler ou Échap les abandonne.';
      $('drawing-room-shape').hidden = kind !== 'room'; plan.style.cursor = kind === 'room' ? 'default' : 'grab';
      $('drawing-overall').open = kind === 'box';
      $('drawing-face-panel').hidden = kind === 'room'; $('drawing-drivers').hidden = kind === 'room';
      const fixed = kind === 'box' && grouped();
      for (const id of ids.slice(0, 3)) { $(id).disabled = fixed; $(id + '-unit').disabled = fixed; }
      const reference = kind === 'room' ? ['room-x', 'room-y', 'room-z'] : ['box-w', 'box-d', 'box-h'];
      reference.push('driver-x', 'driver-z');
      ids.forEach((id, i) => {
        units[id] = fieldUnits[reference[i]];
        const select = $(id + '-unit'); select.replaceChildren();
        for (const key of system === 'metric' ? ['mm', 'm'] : ['in', 'ft']) {
          const option = document.createElement('option'); option.value = key; option.textContent = unitInfo[key][1]; select.appendChild(option);
        }
      });
      $('drawing-face-select').replaceChildren();
      for (const face of RoomGeometry.faces) {
        const option = document.createElement('option'); option.value = face; option.textContent = RoomGeometry.faceNames[face]; $('drawing-face-select').appendChild(option);
      }
      $('drawing-diameter').replaceChildren();
      for (let d = 2; d <= 30; d++) {
        const option = document.createElement('option'); option.value = d; option.textContent = d + ' po'; $('drawing-diameter').appendChild(option);
      }
      error(''); fill(); dialog.showModal(); draw();
    }
  };
})(globalThis);
