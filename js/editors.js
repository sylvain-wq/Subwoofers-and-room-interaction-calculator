(function (root) {
  'use strict';
  const $ = id => document.getElementById(id);
  const dialog = $('drawing-dialog'), plan = $('drawing-plan'), faceCanvas = $('drawing-face');
  const unitInfo = { mm: [1000, 'mm'], m: [1, 'm'], in: [1 / .0254, 'po'], ft: [1 / .3048, 'pi'] };
  const ids = ['drawing-w', 'drawing-d', 'drawing-h', 'drawing-u', 'drawing-v'];
  const units = {}, shown = {};
  let draft, kind, selected, source = 0, apply, gesture = null, adjustment = '';
  const box = () => draft.boxes[selected];
  const dimensions = () => kind === 'room' ? draft.room : box();
  const keys = () => kind === 'room' ? ['x', 'y', 'z'] : ['w', 'd', 'h'];
  const emitter = () => box().emitters[source];
  function error(message) { $('drawing-error').textContent = message; $('drawing-error').hidden = !message; }
  function display(value, id) { return String(Number((value * unitInfo[units[id]][0]).toFixed(8))); }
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
    if (kind === 'box') {
      emitter().x = read('drawing-u', emitter().x); emitter().z = read('drawing-v', emitter().z);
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
    if (kind === 'box') {
      $('drawing-emitter').replaceChildren();
      box().emitters.forEach((e, i) => {
        const option = document.createElement('option'); option.value = i;
        option.textContent = (i + 1) + ' — ' + e.diameter + ' po · ' + RoomGeometry.faceNames[e.face];
        $('drawing-emitter').appendChild(option);
      });
      $('drawing-emitter').value = source;
      $('drawing-face-select').value = emitter().face; $('drawing-diameter').value = emitter().diameter;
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
    const extent = Math.min(max, Math.max(kind === 'room' ? 6 : 1, Math.max(d[k[0]], d[k[1]]) * 1.2));
    return { extent, scale: 350 / extent, x: 90, y: 430 };
  }
  function faceTransform() {
    const [w, h] = RoomGeometry.faceSize(box(), emitter().face);
    const scale = Math.min(500 / w, 320 / h);
    return { w, h, scale, x: (650 - w * scale) / 2, y: (440 + h * scale) / 2 };
  }
  function validDimensions() {
    const d = dimensions();
    return keys().every(key => Number.isFinite(d[key]) && d[key] > 0 && d[key] <= 15);
  }
  function text(ctx, value, x, y) { ctx.fillStyle = '#dce4d9'; ctx.font = '15px Arial'; ctx.fillText(I18n.text(value), x, y); }
  function draw() {
    const ctx = plan.getContext('2d'), d = dimensions(), k = keys();
    ctx.clearRect(0, 0, plan.width, plan.height);
    if (!validDimensions()) {
      faceCanvas.getContext('2d').clearRect(0, 0, 650, 440);
      return;
    }
    const t = gesture && gesture.type === 'plan' ? gesture.transform : planTransform();
    const w = d[k[0]] * t.scale, h = d[k[1]] * t.scale;
    ctx.strokeStyle = '#2c352d'; ctx.lineWidth = 1;
    for (let i = 0; i <= 10; i++) {
      const offset = i * 35;
      ctx.beginPath(); ctx.moveTo(t.x, t.y - offset); ctx.lineTo(t.x + 350, t.y - offset); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(t.x + offset, t.y); ctx.lineTo(t.x + offset, t.y - 350); ctx.stroke();
    }
    const outline = kind === 'room' ? RoomShape.polygon(d) : [[0, 0], [d[k[0]], 0], [d[k[0]], d[k[1]]], [0, d[k[1]]]];
    ctx.beginPath();
    outline.forEach(([x, y], i) => i ? ctx.lineTo(t.x + x * t.scale, t.y - y * t.scale) : ctx.moveTo(t.x + x * t.scale, t.y - y * t.scale));
    ctx.closePath(); ctx.fillStyle = '#a5cf2d28'; ctx.fill();
    ctx.strokeStyle = '#a5cf2d'; ctx.lineWidth = 2; ctx.stroke();
    if (kind === 'room' && d.roof === 'gable') {
      const edge = RoomShape.roofEdges(d).slice(-1)[0];
      ctx.setLineDash([6, 4]); ctx.beginPath();
      ctx.moveTo(t.x + edge[0][0] * t.scale, t.y - edge[0][1] * t.scale);
      ctx.lineTo(t.x + edge[1][0] * t.scale, t.y - edge[1][1] * t.scale); ctx.stroke(); ctx.setLineDash([]);
    }
    text(ctx, display(d[k[0]], 'drawing-w') + ' ' + unitInfo[units['drawing-w']][1] + ' · X', t.x, t.y + 28);
    text(ctx, display(d[k[1]], 'drawing-d') + ' ' + unitInfo[units['drawing-d']][1] + ' · Y', t.x + w + 10, t.y - h / 2);
    $('drawing-size').textContent = 'Grille : ' + display(t.extent / 10, 'drawing-w') + ' ' + unitInfo[units['drawing-w']][1] + ' par carreau. Glissez pour redessiner les dimensions au sol.';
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
    if (kind === 'box' && Assemblies.members(draft.boxes, selected).length > 1) { error('Détachez ce sub avant de redimensionner son caisson.'); return; }
    readFields();
    if (!validDimensions()) { error('Corrigez les dimensions avant de dessiner.'); return; }
    const transform = planTransform(), start = coordinates(plan, event);
    gesture = { type: 'plan', transform, start }; plan.setPointerCapture(event.pointerId);
  });
  plan.addEventListener('pointermove', event => {
    if (!gesture || gesture.type !== 'plan') return;
    const p = coordinates(plan, event), t = gesture.transform, d = dimensions(), k = keys();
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
  $('drawing-emitter').addEventListener('change', () => { readFields(); source = Number($('drawing-emitter').value); fill(); draw(); });
  $('drawing-face-select').addEventListener('change', () => {
    readFields(); emitter().face = $('drawing-face-select').value; fill(); check(); draw();
  });
  $('drawing-diameter').addEventListener('change', () => {
    readFields(); emitter().diameter = Number($('drawing-diameter').value); fill(); check(); draw();
  });
  $('drawing-add').addEventListener('click', () => { readFields(); addEmitter(); });
  $('drawing-remove').addEventListener('click', () => {
    if (box().emitters.length <= 1) return;
    readFields(); box().emitters.splice(source, 1); source = Math.min(source, box().emitters.length - 1); fill(); check(); draw();
  });
  for (const id of ['drawing-close', 'drawing-cancel']) $(id).addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { gesture = null; });
  $('drawing-apply').addEventListener('click', () => {
    readFields();
    if (!check()) return;
    apply(draft, adjustment); dialog.close();
  });
  document.addEventListener('languagechange', () => { if (dialog.open) draw(); });
  root.DrawingEditors = {
    open(nextKind, state, index, system, fieldUnits, callback) {
      kind = nextKind; selected = index; draft = JSON.parse(JSON.stringify(state)); source = 0; apply = callback; gesture = null;
      adjustment = ''; $('drawing-adjustment').hidden = true;
      $('drawing-title').textContent = kind === 'room' ? 'Dessiner la pièce' : 'Dessiner le caisson et ses haut-parleurs';
      $('drawing-help').textContent = 'Glissez dans le plan pour régler les dimensions hors tout, puis ajustez les cotes. La forme en L et le toit se règlent dans la fenêtre de la pièce ; leur contour est représenté ici. Les modifications restent dans cette fenêtre jusqu’à Appliquer. Annuler ou Échap les abandonne.';
      $('drawing-face-panel').hidden = kind === 'room'; $('drawing-drivers').hidden = kind === 'room';
      const fixed = kind === 'box' && Assemblies.members(draft.boxes, selected).length > 1;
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
