(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const band = Acoustics.frequencyRange;
  const heatmapMode = () => document.querySelector('input[name="heatmap-mode"]:checked').value;
  const canvas = $('scene'), ctx = canvas.getContext('2d');
  const defaultBox = () => ({ w: .5, d: .5, h: .5, x: .3, y: .2, z: 0, angle: 0,
    emitters: [{ face: 'front', x: .25, z: .25, diameter: 12 }],
    driver: { fc: 35, q: .71, gain: 0, delay: 0, invert: false, response: SubResponse.flat() } });
  let state = { version: 2, room: RoomShape.normalize({ x: 12 * .3048, y: 15 * .3048, z: 8 * .3048, q: 20 }), frequency: 50, slice: 1.2, boxes: [defaultBox()] };
  let verticalSlice = state.room.x / 2;
  function defaultMicrophone(room) {
    const [x, y] = RoomShape.center(room);
    return { enabled: false, x, y, z: Math.min(1.2, RoomShape.ceiling(room, x)) };
  }
  state.microphone = defaultMicrophone(state.room);
  let micHit = null, measuredCurve = null, previewCurve = null, measurementPreview = false, measurementKey = '', measurementRequest = 0, measurementTimer = null, measurementPhase = 'idle';
  let selected = 0, storedSelected = -1, emitterSelected = 0, yaw = -.55, map = null, timer = null, drag = null, hitFaces = [], system = 'metric';
  const defaultElevation = Math.atan2(.42, .86), projectionLength = Math.hypot(.42, .86);
  let elevation = defaultElevation, zoom = 1, pan = [0, 0], sceneSelected = true, calculation = 0;
  let lockChoices = false, pendingSubClick = null;
  let roomAdjustment = '', spacingArray = null;
  const fields = {
    'room-x': ['room', 'x'], 'room-y': ['room', 'y'], 'room-z': ['room', 'z'], 'room-q': ['room', 'q'],
    'room-notch-x': ['room', 'notchX'], 'room-notch-y': ['room', 'notchY'], 'room-eave': ['room', 'eaveZ'],
    'mic-x': ['microphone', 'x'], 'mic-y': ['microphone', 'y'], 'mic-z': ['microphone', 'z'],
    'box-w': ['box', 'w'], 'box-d': ['box', 'd'], 'box-h': ['box', 'h'],
    'box-x': ['box', 'x'], 'box-y': ['box', 'y'], 'box-z': ['box', 'z'], 'box-angle': ['box', 'angle'],
    'driver-x': ['emitter', 'x'], 'driver-z': ['emitter', 'z'], 'driver-fc': ['driver', 'fc'], 'driver-q': ['driver', 'q'],
    'driver-gain': ['driver', 'gain'], 'driver-delay': ['driver', 'delay'], 'driver-invert': ['driver', 'invert']
  };
  const lengthIds = ['room-x', 'room-y', 'room-z', 'room-notch-x', 'room-notch-y', 'room-eave', 'mic-x', 'mic-y', 'mic-z', 'box-w', 'box-d', 'box-h', 'box-x', 'box-y', 'box-z', 'driver-x', 'driver-z', 'slice'];
  const lengthBounds = Object.fromEntries(lengthIds.map(id => [id, { min: $(id).min, max: $(id).max }]));
  const units = {
    mm: { factor: 1000, label: 'mm', name: 'millimètres' },
    m: { factor: 1, label: 'm', name: 'mètres' },
    in: { factor: 1 / .0254, label: 'po', name: 'pouces' },
    ft: { factor: 1 / .3048, label: 'pi', name: 'pieds' }
  };
  const fieldUnits = Object.fromEntries(lengthIds.map(id => [id, 'mm']));
  const unitStorageKey = 'subwoofer-room.unit-system';
  let unitPreference = null, pendingLanguageSystem = null;
  const displayed = {};
  let rotationPlacement = null;
  const rotationKey = (boxes, room) => JSON.stringify([selected, room, boxes.map(b =>
    [b.x, b.y, b.z, b.w, b.d, b.h, RoomGeometry.angle(b), b.arrayId, b.locked])]);
  function rotateTo(angle, current = state.boxes, room = state.room) {
    const key = rotationKey(state.boxes, room);
    if (!rotationPlacement || rotationPlacement.key !== key)
      rotationPlacement = { key, at: Assemblies.rotation(state.boxes, selected, room) };
    const placed = rotationPlacement.at(angle, current);
    rotationPlacement.key = rotationKey(placed, room);
    return placed;
  }
  const displayLength = (value, id) => String(Number((value * units[fieldUnits[id]].factor)
    .toFixed(id.startsWith('mic-') ? { mm: 1, m: 3, in: 2, ft: 3 }[fieldUnits[id]] : 8)));
  function writeLength(id, value) {
    $(id).value = displayLength(value, id);
    displayed[id] = $(id).value;
  }
  function readLength(id, original) {
    return $(id).value === displayed[id] ? original : $(id).valueAsNumber / units[fieldUnits[id]].factor;
  }
  function updateUnits() {
    document.querySelectorAll('input[name="unit-system"]').forEach(el => { el.checked = el.value === system; });
    for (const id of lengthIds) {
      const bounds = lengthBounds[id], element = $(id);
      const select = $(id + '-unit');
      select.replaceChildren();
      for (const key of system === 'metric' ? ['mm', 'm'] : ['in', 'ft']) {
        const option = document.createElement('option');
        option.value = key; option.textContent = units[key].label; option.title = units[key].name;
        select.appendChild(option);
      }
      select.value = fieldUnits[id];
      element.min = bounds.min === '' ? '' : displayLength(Number(bounds.min), id);
      element.max = bounds.max === '' ? '' : displayLength(Number(bounds.max), id);
      element.step = 'any';
    }
    $('slice').max = displayLength(state.room.z, 'slice');
  }
  function chooseUnitSystem(next) {
    system = next;
    lengthIds.forEach(id => { fieldUnits[id] = system === 'metric' ? 'mm' : 'in'; });
  }
  function applyUnitSystem(next) {
    chooseUnitSystem(next); updateUnits(); fill();
  }
  function unitStorageStatus(message) {
    $('unit-storage-status').textContent = message;
    $('unit-storage-status').hidden = !message;
  }
  function restoreUnitPreference() {
    try {
      const saved = localStorage.getItem(unitStorageKey);
      if (saved !== null && !['metric', 'imperial'].includes(saved)) throw new Error('Choix d’unités mémorisé invalide.');
      unitPreference = saved;
    } catch (error) {
      unitStorageStatus('Impossible de restaurer les unités mémorisées : ' + error.message);
    }
    chooseUnitSystem(unitPreference || (document.documentElement.lang === 'fr' ? 'metric' : 'imperial'));
  }
  function saveUnitPreference() {
    unitPreference = system;
    pendingLanguageSystem = null;
    try {
      localStorage.setItem(unitStorageKey, system);
      unitStorageStatus('');
    } catch (error) {
      unitStorageStatus('Impossible de mémoriser les unités : ' + error.message);
    }
  }
  const formatLength = (value, id) => displayLength(value, id) + ' ' + units[fieldUnits[id]].label;
  function syncSliceControls() {
    verticalSlice = Math.max(0, Math.min(state.room.x, verticalSlice));
    $('slice-slider').max = state.room.z; $('slice-slider').value = state.slice;
    $('slice-slider-value').textContent = formatLength(state.slice, 'slice');
    $('vertical-slice').max = state.room.x; $('vertical-slice').value = verticalSlice;
    $('vertical-slice-value').textContent = formatLength(verticalSlice, 'slice');
  }
  for (const id of lengthIds) {
    const element = $(id), label = element.closest('label'), wrapper = document.createElement('span');
    const select = document.createElement('select');
    select.id = id + '-unit';
    select.setAttribute('aria-label', 'Unité : ' + label.textContent.trim());
    label.htmlFor = id;
    wrapper.className = 'length-input';
    element.before(wrapper); wrapper.append(element, select);
    select.addEventListener('change', () => {
      const next = select.value;
      if (!commit()) { select.value = fieldUnits[id]; return; }
      fieldUnits[id] = next; updateUnits(); fill();
    });
  }
  const clone = obj => JSON.parse(JSON.stringify(obj));
  for (let diameter = 2; diameter <= 30; diameter++) {
    const option = document.createElement('option'); option.value = diameter; option.textContent = diameter + ' po';
    $('emitter-diameter').appendChild(option);
  }
  for (const face of RoomGeometry.faces) {
    const option = document.createElement('option'); option.value = face; option.textContent = RoomGeometry.faceNames[face];
    $('emitter-face').appendChild(option);
  }
  let editSnapshot = null, storedEditing = null;
  const editedBox = (project = state) => storedEditing
    ? project.storage[storedEditing.group][storedEditing.member] : project.boxes[selected];
  const projectStorageKey = 'subwoofer-room.project.v2';
  let persistenceTimer = null, persistenceDirty = false, initializing = true, lastSavedProject = '';
  function storageStatus(message) {
    $('storage-status').textContent = message;
  }
  function readProject(text) {
    const next = JSON.parse(text);
    if (next.version !== 1 && next.version !== 2) throw new Error('Version de projet non prise en charge.');
    if (next.name !== undefined && (typeof next.name !== 'string' || next.name.length > 100))
      throw new Error('Nom du projet invalide (100 caractères maximum).');
    Acoustics.validate(next, formatLength);
    next.room = RoomShape.normalize(next.room);
    if (!next.microphone) next.microphone = defaultMicrophone(next.room);
    [...next.boxes, ...(next.storage || []).flat()].forEach(box => {
      box.angle = RoomGeometry.angle(box);
      box.emitters = RoomGeometry.emitters(box);
      delete box.driver.x; delete box.driver.z;
    });
    next.version = 2;
    delete next.cabinetObstacles;
    return next;
  }
  function saveLocalProject() {
    clearTimeout(persistenceTimer);
    if (!persistenceDirty) return;
    const text = JSON.stringify(editSnapshot ? editSnapshot.state : state);
    if (text === lastSavedProject) { persistenceDirty = false; return; }
    try {
      localStorage.setItem(projectStorageKey, text);
      persistenceDirty = false;
      lastSavedProject = text;
      storageStatus('Configuration enregistrée automatiquement sur cet appareil.');
    } catch (error) {
      storageStatus('Sauvegarde locale indisponible : ' + error.message + ' Utilisez Enregistrer JSON pour conserver votre projet.');
    }
  }
  function queuePersistence() {
    if (initializing) return;
    persistenceDirty = true;
    clearTimeout(persistenceTimer);
    persistenceTimer = setTimeout(saveLocalProject, 250);
  }
  function restoreLocalProject() {
    try {
      const saved = localStorage.getItem(projectStorageKey);
      if (saved === null) return;
      state = readProject(saved);
      sceneSelected = state.boxes.length > 0;
      storageStatus('Configuration locale restaurée.');
    } catch (error) {
      storageStatus('Impossible de restaurer la configuration locale : ' + error.message + ' La copie locale reste intacte jusqu’à votre prochaine modification.');
    }
  }
  window.addEventListener('pagehide', saveLocalProject);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveLocalProject(); });
  function showError(message) {
    [$('error'), ...document.querySelectorAll('.config-error')].forEach(element => { element.textContent = message; element.hidden = !message; });
  }
  function showRoomAdjustment(message) {
    roomAdjustment = message;
    document.querySelectorAll('[data-room-adjustment]').forEach(element => { element.textContent = message; element.hidden = !message; });
  }
  function openSettings(kind, creating = false, preserveForm = false) {
    lockChoices = false;
    editSnapshot = { state: clone(state), selected, emitterSelected, sceneSelected, roomAdjustment };
    if (kind === 'room') showRoomAdjustment('');
    sceneSelected = !storedEditing && (creating || state.boxes.length > 0);
    if (creating) {
      const b = defaultBox();
      b.x = Math.min(state.room.x - b.w, .3 + state.boxes.length * .6);
      if (!RoomShape.containsBox(state.room, b)) { b.x = 0; b.y = 0; }
      state.boxes.push(b); selected = state.boxes.length - 1; emitterSelected = 0;
    }
    if (!preserveForm) fill();
    $('sub-dialog-title').textContent = storedEditing
      ? 'Modifier le sub entreposé ' + (storedEditing.group + 1) + ' · ' + (storedEditing.member + 1)
      : (creating ? 'Créer ' : 'Modifier ') + 'S' + (selected + 1);
    $(kind + '-dialog').showModal(); schedule();
  }
  function closeSettings(kind, accept) {
    if (accept && !commit()) return;
    if (!accept && editSnapshot) {
      state = editSnapshot.state; selected = editSnapshot.selected; emitterSelected = editSnapshot.emitterSelected;
      sceneSelected = editSnapshot.sceneSelected;
      showRoomAdjustment(editSnapshot.roomAdjustment);
    }
    editSnapshot = null;
    storedEditing = null;
    $(kind + '-dialog').close(); showError(''); fill(); schedule();
  }
  for (const kind of ['room', 'sub']) {
    $(kind + '-apply').addEventListener('click', () => closeSettings(kind, true));
    $(kind + '-cancel').addEventListener('click', () => closeSettings(kind, false));
    $(kind + '-dialog').addEventListener('cancel', event => { event.preventDefault(); closeSettings(kind, false); });
  }
  $('edit-room').addEventListener('click', () => { const valid = commit(); openSettings('room', false, !valid); });
  function fillSceneList() {
    if (sceneSelected) storedSelected = -1;
    $('room-name').textContent = (state.room.shape === 'polygon' ? 'Pièce polygonale' : state.room.shape === 'l' ? 'Pièce en L' : 'Pièce rectangulaire') + (state.room.roof === 'gable' ? ' · toit à deux pans' : '');
    $('room-summary').textContent = ['x', 'y', 'z'].map((key, i) => formatLength(state.room[key], ['room-x', 'room-y', 'room-z'][i])).join(' × ');
    $('sub-list').replaceChildren();
    const listed = new Set();
    state.boxes.forEach((b, i) => {
      if (listed.has(i)) return;
      const members = Assemblies.members(state.boxes, i);
      members.forEach(index => listed.add(index));
      const names = members.map(index => 'S' + (index + 1)).join(' + ');
      const item = document.createElement('div'); item.className = 'sub-item';
      const button = document.createElement('button'); button.type = 'button'; button.className = 'sub-card';
      button.setAttribute('aria-label', 'Sélectionner ' + names);
      button.setAttribute('aria-current', String(sceneSelected && members.includes(selected)));
      const icons = document.createElement('span'); icons.className = 'sub-card-icons' + (members.length === 1 ? ' single' : '');
      members.forEach(index => icons.appendChild(subwooferIcon(state.boxes[index])));
      const text = document.createElement('span'), name = document.createElement('strong'), detail = document.createElement('small');
      name.textContent = names;
      const details = [];
      if (b.arrayId) details.push('Array A' + b.arrayId);
      if (Assemblies.locked(state.boxes, i)) details.push('Verrouillé');
      const muted = members.filter(index => state.boxes[index].muted).map(index => 'S' + (index + 1));
      if (muted.length) details.push(muted.join(' + ') + ' · Sourdine');
      detail.textContent = details.join(' · ');
      button.title = members.map(index => {
        const box = state.boxes[index];
        return 'S' + (index + 1) + ' · ' + box.emitters.length + ' HP · ' + formatLength(box.w, 'box-w') + ' × ' + formatLength(box.d, 'box-d') + ' × ' + formatLength(box.h, 'box-h');
      }).join('\n');
      text.append(name, detail); button.append(icons, text);
      button.addEventListener('click', () => {
        if (!commit()) { openSettings('sub', false, true); return; }
        selected = sceneSelected && members.includes(selected) ? selected : i;
        sceneSelected = true; emitterSelected = 0; drag = null; pendingSubClick = null; lockChoices = true;
        const tool = Assemblies.locked(state.boxes, selected) ? 'view' : 'move';
        document.querySelector('input[name="placement-tool"][value="' + tool + '"]').checked = true;
        fill(); draw(); canvas.focus({ preventScroll: true });
      });
      function editButton(index, label) {
        const edit = document.createElement('button'); edit.type = 'button'; edit.className = 'sub-edit secondary';
        edit.dataset.editSub = index; edit.textContent = label;
        edit.title = 'Modifier S' + (index + 1); edit.setAttribute('aria-label', edit.title);
        edit.addEventListener('click', () => {
          if (!commit()) { openSettings('sub', false, true); return; }
          const previous = selected, previousEmitter = emitterSelected; selected = index; emitterSelected = 0;
          openSettings('sub');
          editSnapshot.selected = previous;
          editSnapshot.emitterSelected = previousEmitter;
        });
        return edit;
      }
      item.appendChild(button);
      if (members.length === 1) item.appendChild(editButton(i, '✎'));
      else {
        const menu = document.createElement('details'); menu.className = 'sub-edit-menu';
        const summary = document.createElement('summary'); summary.className = 'sub-edit secondary';
        summary.textContent = '✎'; summary.title = 'Modifier ' + names; summary.setAttribute('aria-label', summary.title);
        const choices = document.createElement('div'); choices.className = 'sub-edit-choices';
        members.forEach(index => choices.appendChild(editButton(index, 'S' + (index + 1))));
        menu.addEventListener('keydown', event => {
          if (event.key === 'Escape' && menu.open) { menu.open = false; summary.focus(); event.preventDefault(); event.stopPropagation(); }
        });
        menu.append(summary, choices); item.appendChild(menu);
      }
      $('sub-list').appendChild(item);
    });
    fillStorage();
  }
  function subwooferIcon(original) {
    const box = { ...original, x: 0, y: 0, z: 0, angle: 0 };
    const icon = document.createElement('canvas'); icon.width = 96; icon.height = 96; icon.className = 'object-icon'; icon.setAttribute('aria-hidden', 'true');
    const g = icon.getContext('2d'), width = box.w + .55 * box.d, height = box.h + .3 * box.d;
    const scale = 80 / Math.max(width, height), left = (96 - width * scale) / 2, top = (96 - height * scale) / 2;
    const project = ([x, y, z]) => [left + (x + .55 * y) * scale, top + (box.h + .3 * box.d - z - .3 * y) * scale];
    function shape(points, fill, stroke) {
      g.beginPath(); points.map(project).forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
      g.closePath(); g.fillStyle = fill; g.fill(); g.strokeStyle = stroke; g.lineWidth = 1.5; g.stroke();
    }
    for (const [face, color] of [['top', '#69735f'], ['right', '#303a30'], ['front', '#444d3f']]) {
      shape(RoomGeometry.faceCorners(box, face), color, '#a0ae96');
      box.emitters.filter(e => e.face === face).forEach(e => shape(RoomGeometry.disk(box, e, 32), '#101613', '#a5cf2d'));
    }
    return icon;
  }
  function fillStorage() {
    const groups = state.storage || [];
    if (storedSelected >= groups.length) storedSelected = -1;
    $('storage-list').replaceChildren(); $('storage-empty').hidden = groups.length > 0;
    $('restore-sub').disabled = storedSelected < 0;
    groups.forEach((group, i) => {
      const container = document.createElement('div'); container.className = 'storage-group';
      group.forEach((box, j) => {
        const item = document.createElement('div'); item.className = 'sub-item';
        const button = document.createElement('button'); button.type = 'button'; button.className = 'storage-card secondary';
        button.dataset.storageIndex = i; button.dataset.storageMember = j; button.setAttribute('aria-pressed', String(i === storedSelected));
        button.setAttribute('aria-label', 'Sélectionner le sub entreposé ' + (i + 1) + ' · ' + (j + 1));
        const text = document.createElement('span'), name = document.createElement('strong'), detail = document.createElement('small');
        name.textContent = 'Réserve ' + (i + 1) + (group.length > 1 ? ' · ' + (j + 1) : '');
        detail.textContent = group.length > 1 ? 'Array · ' + group.length + ' subs' : '1 sub';
        button.title = formatLength(box.w, 'box-w') + ' × ' + formatLength(box.d, 'box-d') + ' × ' + formatLength(box.h, 'box-h');
        text.append(name, detail); button.append(subwooferIcon(box), text);
        button.addEventListener('click', () => {
          if (!commit()) return;
          storedSelected = i; sceneSelected = false; lockChoices = false; drag = null; pendingSubClick = null;
          fill(); draw(); $('storage-list').querySelector('[data-storage-index="' + i + '"][data-storage-member="' + j + '"]').focus({ preventScroll: true });
        });
        const edit = document.createElement('button'); edit.type = 'button'; edit.className = 'sub-edit secondary';
        edit.dataset.editStoredGroup = i; edit.dataset.editStoredMember = j; edit.textContent = '✎';
        edit.title = 'Modifier le sub entreposé ' + (i + 1) + ' · ' + (j + 1); edit.setAttribute('aria-label', edit.title);
        edit.addEventListener('click', () => {
          if (!commit()) return;
          storedSelected = i; sceneSelected = false; storedEditing = { group: i, member: j }; emitterSelected = 0;
          lockChoices = false; drag = null; pendingSubClick = null; openSettings('sub');
        });
        item.append(button, edit); container.appendChild(item);
      });
      $('storage-list').appendChild(container);
    });
  }
  function fill() {
    $('project-name').value = state.name || '';
    const box = editedBox();
    if (!state.boxes[selected] || storedEditing) sceneSelected = false;
    if (box) emitterSelected = Math.min(emitterSelected, box.emitters.length - 1);
    const emitter = box ? box.emitters[emitterSelected] : null;
    for (const [id, [group, key]] of Object.entries(fields)) {
      if (group !== 'room' && group !== 'microphone' && !box) { $(id).value = ''; continue; }
      const element = $(id), value = (group === 'room' ? state.room : group === 'microphone' ? state.microphone : group === 'box' ? box : group === 'emitter' ? emitter : box.driver)[key];
      if (element.type === 'checkbox') element.checked = value;
      else if (lengthIds.includes(id)) writeLength(id, value);
      else element.value = value;
    }
    $('frequency').value = state.frequency; $('frequency-value').textContent = state.frequency + ' Hz';
    $('mic-enabled').checked = state.microphone.enabled;
    $('mic-step').value = state.microphone.step === undefined ? 1 : state.microphone.step;
    writeLength('slice', state.slice); $('slice').max = displayLength(state.room.z, 'slice'); syncSliceControls();
    const select = $('box-select');
    select.replaceChildren();
    state.boxes.forEach((_, i) => { const option = document.createElement('option'); option.value = i; option.textContent = 'S' + (i + 1); select.appendChild(option); });
    select.value = selected;
    $('emitter-select').replaceChildren();
    if (box) box.emitters.forEach((source, i) => {
      const option = document.createElement('option'); option.value = i;
      option.textContent = (i + 1) + ' — ' + source.diameter + ' po · ' + RoomGeometry.faceNames[source.face];
      $('emitter-select').appendChild(option);
    });
    $('emitter-select').value = emitterSelected;
    $('emitter-face').value = emitter ? emitter.face : ''; $('emitter-diameter').value = emitter ? emitter.diameter : '';
    $('emitter-sd').value = emitter && emitter.sd !== undefined ? emitter.sd : '';
    $('room-shape').value = state.room.shape; $('room-roof').value = state.room.roof;
    updateShapeControls();
    const response = box ? box.driver.response : null;
    const customized = response && (response.mode === 'curve' || response.filters.length > 0
      || (response.crossover && response.crossover.mode !== 'off'));
    $('driver-preset').value = !box ? '' : customized ? 'Courbe personnalisée' : !response || response.mode === 'sealed' ? 'Caisson clos (Fc / Qtc)' : 'Base plate (0 dB)';
    $('response-summary').textContent = !box ? '' : response ? response.points.length + ' point(s) · ' + response.filters.length + ' filtre(s) PEQ' + (response.eqEnabled ? '' : ' (désactivés)')
      + (response.crossover && response.crossover.mode !== 'off' ? ' · crossover actif' : '') : 'Ancien projet : réponse scellée conservée.';
    for (const id of ['remove', 'draw-box', 'edit-response']) $(id).disabled = !box;
    $('remove').hidden = !!storedEditing;
    $('stored-array-help').hidden = !storedEditing || state.storage[storedEditing.group].length < 2;
    $('box-position-fields').hidden = $('box-position-details').hidden = !!storedEditing;
    drawResponsePreview();
    $('add').disabled = state.boxes.length >= Assemblies.maxBoxes;
    fillSceneList();
    updatePlacement();
  }
  function updateShapeControls() {
    $('notch-controls').hidden = $('room-shape').value !== 'l';
    $('eave-control').hidden = $('room-roof').value !== 'gable';
  }
  function updatePlacement() {
    const m = state.microphone;
    $('mic-controls').hidden = !m.enabled;
    $('mic-power-state').textContent = m.enabled ? 'On' : 'Off';
    $('mic-height').max = RoomShape.ceiling(state.room, m.x);
    $('mic-height').value = m.z;
    $('mic-height-value').textContent = formatLength(m.z, 'mic-z');
    const b = state.boxes[selected], locked = !b || Assemblies.locked(state.boxes, selected), heights = b ? Assemblies.heights(state.boxes, selected, state.room) : null;
    $('sub-placement').hidden = !sceneSelected || locked;
    $('sub-height-control').hidden = !sceneSelected || locked;
    $('sub-movement-tools').disabled = !sceneSelected || locked;
    $('sub-lock-actions').hidden = !sceneSelected || !lockChoices;
    $('sub-lock-title').textContent = b ? 'S' + (selected + 1) + (b.arrayId ? ' · Array A' + b.arrayId : '') : '';
    $('lock-sub').disabled = locked;
    $('unlock-sub').disabled = !locked;
    $('lock-sub').setAttribute('aria-pressed', String(locked));
    $('unlock-sub').setAttribute('aria-pressed', String(!locked));
    $('mute-sub').setAttribute('aria-pressed', String(!!(b && b.muted)));
    $('raise-sub').disabled = locked;
    $('raise-sub').setAttribute('aria-pressed', String(document.querySelector('input[name="placement-tool"][value="raise"]').checked));
    $('sub-height').disabled = locked;
    $('sub-height').min = heights ? heights.min : 0; $('sub-height').max = heights ? heights.max : 0;
    $('sub-height').value = b ? b.z : 0;
    $('sub-height-value').textContent = b ? formatLength(b.z, 'box-z') : '';
    for (const id of ['box-x', 'box-y', 'box-z', 'box-angle']) $(id).disabled = locked;
    $('duplicate-sub').disabled = state.boxes.length >= Assemblies.maxBoxes;
    $('detach-array').disabled = Assemblies.members(state.boxes, selected).length < 2;
    const grouped = b && Assemblies.members(state.boxes, selected).length > 1;
    $('rotate-array').hidden = !grouped; $('rotate-array').disabled = locked || !grouped;
    $('array-spacing-controls').hidden = !grouped;
    if (grouped) {
      if (spacingArray !== b.arrayId) {
        const group = Assemblies.members(state.boxes, selected).map(i => state.boxes[i]);
        const spread = key => Math.max(...group.map(box => box[key])) - Math.min(...group.map(box => box[key]));
        $('array-axis').value = ['x', 'y', 'z'].sort((a, c) => spread(c) - spread(a))[0];
        spacingArray = b.arrayId;
      }
      const plan = Assemblies.spacing(state.boxes, selected, state.room, $('array-axis').value);
      $('array-spacing').disabled = locked || !plan;
      $('array-axis').disabled = locked;
      $('array-spacing').max = plan ? Math.floor(plan.max * 1000) / 1000 : 0;
      $('array-spacing').value = plan ? Math.min(plan.current, Number($('array-spacing').max)) : 0;
      $('array-spacing-value').textContent = plan ? formatLength(Number($('array-spacing').value), 'box-z') : '—';
      $('array-spacing-help').textContent = plan ? 'Distance libre entre les caissons. Limite : murs, retrait du L et toit.'
        : 'Cet alignement ne tient pas à cette position. Déplacez l’array ou choisissez un autre axe.';
    } else spacingArray = null;
  }
  function readForm() {
    const next = clone(state), box = editedBox(next);
    for (const [id, [group, key]] of Object.entries(fields)) {
      if (group !== 'room' && group !== 'microphone' && !box) continue;
      const element = $(id), target = group === 'room' ? next.room : group === 'microphone' ? next.microphone : group === 'box' ? box : group === 'emitter' ? box.emitters[emitterSelected] : box.driver;
      target[key] = element.type === 'checkbox' ? element.checked : lengthIds.includes(id) ? readLength(id, target[key]) : element.valueAsNumber;
    }
    if (box) {
      box.emitters[emitterSelected].diameter = Number($('emitter-diameter').value);
      box.emitters[emitterSelected].face = $('emitter-face').value;
      if ($('emitter-sd').value === '' && !$('emitter-sd').validity.badInput) delete box.emitters[emitterSelected].sd;
      else box.emitters[emitterSelected].sd = $('emitter-sd').valueAsNumber;
    }
    next.frequency = $('frequency').valueAsNumber;
    next.microphone.enabled = $('mic-enabled').checked;
    next.slice = readLength('slice', next.slice);
    if ($('room-shape').value !== state.room.shape) next.room = RoomShape.preset(next.room, $('room-shape').value);
    else if (next.room.shape === 'polygon') next.room = RoomShape.resize(next.room, next.room.x, next.room.y);
    next.room.roof = $('room-roof').value;
    const previous = editedBox(), grouped = box && (storedEditing
      ? state.storage[storedEditing.group].length > 1 : Assemblies.members(state.boxes, selected).length > 1);
    if (grouped && ['w', 'd', 'h'].some(key => box[key] !== previous[key])) throw new Error('Détachez ce sub avant de changer ses dimensions.');
    const roomChanged = ['x', 'y', 'z', 'shape', 'roof', 'notchX', 'notchY', 'eaveZ'].some(key => next.room[key] !== state.room[key]);
    const relocateMicrophone = next.microphone.enabled && (!state.microphone.enabled || roomChanged);
    if (!storedEditing && box && ['x', 'y', 'z', 'angle'].some(key => box[key] !== previous[key])) {
      const rotationOnly = !roomChanged && ['x', 'y', 'z', 'w', 'd', 'h'].every(key => box[key] === previous[key])
        && RoomGeometry.angle(box) !== RoomGeometry.angle(previous);
      const horizontal = !roomChanged && (box.x !== previous.x || box.y !== previous.y) && RoomGeometry.angle(box) === RoomGeometry.angle(previous);
      next.boxes = rotationOnly ? rotateTo(RoomGeometry.angle(box), next.boxes, next.room)
        : (horizontal ? Assemblies.move : Assemblies.place)(state.boxes, selected, box, next.room);
    }
    let adjustment = '';
    if (roomChanged) {
      next.slice = Math.min(next.slice, next.room.z);
      Acoustics.validate({ ...next, boxes: [], microphone: { ...next.microphone, enabled: false } }, formatLength);
      const placed = Assemblies.relocate(next.boxes, next.room);
      next.boxes = placed.boxes; adjustment = placed.message;
    }
    Acoustics.validate(relocateMicrophone ? { ...next, microphone: { ...next.microphone, enabled: false } } : next, formatLength);
    if (relocateMicrophone) next.microphone = RoomShape.placeMicrophone(next.room, next.boxes, next.microphone);
    Acoustics.validate(next, formatLength);
    return { next, adjustment };
  }
  function commit(quickSlice = false) {
    try {
      const microphoneValues = ['x', 'y', 'z'].map(key => readLength('mic-' + key, state.microphone[key]));
      const currentBox = editedBox();
      const boxValues = currentBox && ['x', 'y', 'z'].map(key => readLength('box-' + key, currentBox[key]));
      const sliceValue = readLength('slice', state.slice);
      const { next, adjustment } = readForm();
      state = next;
      if (adjustment) showRoomAdjustment(adjustment);
      if (editedBox()) ['x', 'y', 'z'].forEach((axis, i) => {
        if (editedBox()[axis] !== boxValues[i]) writeLength('box-' + axis, editedBox()[axis]);
      });
      if (state.slice !== sliceValue) writeLength('slice', state.slice);
      ['x', 'y', 'z'].forEach((key, i) => { if (state.microphone[key] !== microphoneValues[i]) writeLength('mic-' + key, state.microphone[key]); });
      lengthIds.forEach(id => { displayed[id] = $(id).value; });
      $('frequency-value').textContent = state.frequency + ' Hz';
      drawResponsePreview();
      $('slice').max = displayLength(state.room.z, 'slice');
      syncSliceControls();
      showError('');
      if (pendingLanguageSystem) {
        const nextSystem = pendingLanguageSystem; pendingLanguageSystem = null;
        applyUnitSystem(nextSystem);
      }
      fillSceneList();
      if (storedEditing) queuePersistence();
      else schedule(quickSlice === true ? 0 : 100);
      return true;
    } catch (error) {
      showError(error.message + ' Corrigez les champs : la dernière configuration valide reste affichée.');
      return false;
    }
  }
  function schedule(delay = 100) {
    queuePersistence();
    clearTimeout(timer);
    const request = ++calculation;
    map = null;
    scheduleMeasurement();
    $('calculation-status').textContent = state.boxes.length ? 'Calcul en cours…' : 'Pièce vide : créez un subwoofer pour afficher la carte sonore.';
    draw();
    if (!state.boxes.length) return;
    if (state.boxes.every(box => box.muted)) {
      $('calculation-status').textContent = 'Tous les subs sont en sourdine : aucune carte ni réponse à afficher.';
      return;
    }
    timer = setTimeout(async () => {
      try {
        const mode = heatmapMode(), volume = mode === 'volume';
        const snapshot = clone(state), cancelled = () => calculation !== request;
        const result = await (volume ? Acoustics.calculateVolume(snapshot, cancelled)
          : mode === 'vertical' ? Acoustics.calculateVertical(snapshot, verticalSlice, cancelled) : Acoustics.calculate(snapshot, cancelled));
        if (cancelled()) return;
        map = result;
        const grid = map.nx + ' × ' + map.ny + (volume ? ' × ' + map.nz : '');
        const model = map.method ? map.method + (map.cabinetObstacles ? ' · coffrets rigides' : '') + ' · ' + map.cells + ' cellules · pas maximal ' + map.spacing.map(v => Math.round(v * 1000)).join(' × ') + ' mm · résidu ' + map.residual.toExponential(1)
          + (map.cabinetObstacles ? ' · air maillé : ' + map.airVolume.toFixed(2) + ' m³ · coffrets maillés : ' + map.occupiedVolume.toFixed(3) + ' m³'
            + (map.cabinetVolumeError > .15 ? ' · attention : volume des coffrets approximé à plus de 15 %' : '')
            + (map.overlappingCabinets ? ' · attention : coffrets superposés, volumes réunis' : '') : '')
          + (343 / state.frequency / Math.max(...map.spacing) < 6 ? ' · attention : grille grossière pour cette fréquence' : '') : map.modes + ' modes';
        $('calculation-status').textContent = model + ' · ' + state.boxes.reduce((sum, b) => sum + (b.muted ? 0 : b.emitters.length), 0) + ' surface(s) émissive(s) · ' + (volume ? 'volume 3D' : mode === 'vertical' ? 'coupe verticale' : 'coupe horizontale') + ' · grille ' + grid + ' · maximum du ' + (volume ? 'volume' : 'plan') + ' = 0 dB';
      } catch (error) {
        if (request !== calculation) return;
        map = null;
        $('calculation-status').textContent = 'Calcul impossible : ' + error.message;
      }
      draw();
    }, delay);
  }
  function projection() {
    const r = state.room, c = Math.cos(yaw), s = Math.sin(yaw);
    const vertical = Math.sin(elevation) * projectionLength, height = Math.cos(elevation) * projectionLength;
    const scale = Math.min(780 / (r.x + r.y), 570 / (.42 * (r.x + r.y) + .86 * r.z)) * zoom;
    return {
      scale, height,
      point(x, y, z) {
        x -= r.x / 2; y -= r.y / 2; z -= r.z / 2;
        return [500 + pan[0] + (c * x - s * y) * scale, 355 + pan[1] + (vertical * (s * x + c * y) - height * z) * scale];
      },
      delta(dx, dy) {
        const horizontal = dx / scale, depth = Math.abs(vertical) < .02 ? 0 : dy / (vertical * scale);
        return [c * horizontal + s * depth, -s * horizontal + c * depth];
      },
      depth(x, y, z = 0) { return Math.cos(elevation) * (s * (x - r.x / 2) + c * (y - r.y / 2)) + Math.sin(elevation) * z; }
    };
  }
  function drawResponsePreview() {
    const plot = $('response-preview'), g = plot.getContext('2d'), b = editedBox();
    g.clearRect(0, 0, plot.width, plot.height); plot.hidden = !b;
    if (!b) return;
    const samples = Array.from({ length: 129 }, (_, i) => {
      const f = band.min * Math.pow(band.max / band.min, i / 128);
      return 20 * Math.log10(Math.max(1e-12, Math.hypot(...SubResponse.evaluate(b.driver, f))));
    });
    const limit = Math.max(12, Math.ceil(Math.max(...samples.map(Math.abs)) / 6) * 6);
    const x = fraction => 38 + fraction * 270, y = db => 12 + (limit - db) / (2 * limit) * 94;
    g.font = '11px Arial'; g.lineWidth = 1; g.textAlign = 'left';
    for (const db of [-limit, 0, limit]) {
      g.strokeStyle = db === 0 ? '#75806e' : '#303630'; g.beginPath(); g.moveTo(x(0), y(db)); g.lineTo(x(1), y(db)); g.stroke();
      g.fillStyle = '#b7c0b5'; g.fillText(String(db), 2, y(db) + 4);
    }
    for (const f of [band.min, 50, band.max]) {
      const fraction = Math.log(f / band.min) / Math.log(band.max / band.min);
      g.textAlign = f === band.min ? 'left' : f === band.max ? 'right' : 'center';
      g.fillText(f + ' Hz', x(fraction), 124);
    }
    g.strokeStyle = '#a5cf2d'; g.lineWidth = 2; g.beginPath();
    samples.forEach((db, i) => i ? g.lineTo(x(i / 128), y(db)) : g.moveTo(x(0), y(db))); g.stroke();
  }
  function drawMicrophoneCurve() {
    const plot = $('mic-plot'), g = plot.getContext('2d'), x = f => 65 + Math.log(f / band.min) / Math.log(band.max / band.min) * 905;
    const y = db => 25 - Math.max(-60, db) / 60 * 210;
    g.clearRect(0, 0, plot.width, plot.height); g.font = '14px Arial';
    for (let db = -60; db <= 0; db += 10) {
      g.strokeStyle = '#303930'; g.beginPath(); g.moveTo(65, y(db)); g.lineTo(970, y(db)); g.stroke();
      g.fillStyle = '#a7ada5'; g.fillText(db + ' dB', 8, y(db) + 5);
    }
    for (const f of [15, 20, 30, 40, 60, 80, 100, 150, 200]) {
      g.strokeStyle = '#263026'; g.beginPath(); g.moveTo(x(f), 25); g.lineTo(x(f), 235); g.stroke();
      g.fillStyle = '#a7ada5'; g.fillText(f + ' Hz', x(f) - 16, 260);
    }
    if (measuredCurve) {
      g.strokeStyle = measurementPreview ? '#eac65c' : '#63d7f0'; g.lineWidth = 2;
      g.setLineDash(measurementPreview ? [7, 5] : []); g.beginPath();
      measuredCurve.forEach((p, i) => i ? g.lineTo(x(p.frequency), y(p.db)) : g.moveTo(x(p.frequency), y(p.db)));
      g.stroke(); g.setLineDash([]);
      if (measurementPreview) {
        g.fillStyle = '#eac65c';
        measuredCurve.forEach(p => { g.beginPath(); g.arc(x(p.frequency), y(p.db), 3, 0, 2 * Math.PI); g.fill(); });
      }
    }
    g.strokeStyle = '#a5cf2d'; g.lineWidth = 1; g.setLineDash([5, 5]);
    g.beginPath(); g.moveTo(x(state.frequency), 25); g.lineTo(x(state.frequency), 235); g.stroke(); g.setLineDash([]);
  }
  function scheduleMeasurement() {
    const key = JSON.stringify([state.room, state.boxes, state.microphone]);
    const moving = drag && drag.microphone;
    if (!moving && key === measurementKey) { drawMicrophoneCurve(); return; }
    measurementKey = moving ? '' : key; clearTimeout(measurementTimer);
    $('mic-progress').hidden = true; $('mic-progress').value = 0;
    $('mic-calculate').disabled = true; $('mic-step').disabled = false; $('mic-parallel').disabled = false; measurementPhase = 'idle';
    const request = ++measurementRequest;
    measuredCurve = null; previewCurve = null; measurementPreview = false; $('mic-plot').dataset.preview = 'false';
    $('mic-response').hidden = !state.microphone.enabled; drawMicrophoneCurve();
    if (!state.microphone.enabled) { $('mic-status').textContent = 'Microphone désactivé.'; return; }
    if (!state.boxes.length) { $('mic-status').textContent = 'Ajoutez un subwoofer pour mesurer une réponse.'; return; }
    if (state.boxes.every(box => box.muted)) {
      $('mic-status').textContent = 'Tous les subs sont en sourdine : aucune carte ni réponse à afficher.';
      return;
    }
    if (moving) {
      $('mic-status').textContent = 'Déplacez le microphone, puis relâchez pour recalculer la réponse.';
      return;
    }
    measurementPhase = 'preview';
    $('mic-status').textContent = 'Aperçu provisoire en cours : 0 / ' + Acoustics.previewFrequencies.length + ' fréquences…';
    const snapshot = clone(state), cancelled = () => request !== measurementRequest;
    measurementTimer = setTimeout(async () => {
      try {
        await Acoustics.measureResponse(snapshot, snapshot.microphone, cancelled, () => {}, (curve, done, total) => {
          if (!cancelled()) {
            previewCurve = curve; measuredCurve = curve; measurementPreview = true; $('mic-plot').dataset.preview = 'true';
            $('mic-status').textContent = curve.length
              ? 'Aperçu provisoire : ' + done + ' / ' + total + ' fréquences · pics étroits non résolus.'
              : 'Aperçu : niveau nul aux fréquences déjà calculées, poursuite du calcul…';
            drawMicrophoneCurve();
          }
        }, { previewOnly: true, parallel: $('mic-parallel').checked });
        if (cancelled()) return;
        measurementPhase = 'ready'; $('mic-calculate').disabled = false;
        $('mic-status').textContent = previewCurve && previewCurve.length
          ? 'Aperçu prêt. Choisissez le pas et lancez le calcul de la réponse.'
          : 'Aperçu : niveau nul aux fréquences échantillonnées. Lancez le calcul pour vérifier la réponse.';
      } catch (error) {
        if (cancelled()) return;
        measurementPhase = 'idle'; measuredCurve = null; previewCurve = null;
        measurementPreview = false; $('mic-plot').dataset.preview = 'false';
        $('mic-status').textContent = 'Mesure impossible : ' + error.message;
      }
      drawMicrophoneCurve();
    }, 200);
  }
  $('mic-parallel').addEventListener('change', () => {
    if (measurementPhase === 'preview' || measurementPhase === 'idle') {
      measurementKey = '';
      scheduleMeasurement();
    }
  });
  $('mic-step').addEventListener('change', () => {
    const step = Number($('mic-step').value);
    if (!Number.isInteger(step) || step < 1 || step > 5) {
      $('mic-step').value = state.microphone.step === undefined ? 1 : state.microphone.step;
      showError('Microphone : le pas doit être un entier de 1 à 5 Hz.'); return;
    }
    state.microphone.step = step;
    if (measurementKey) measurementKey = JSON.stringify([state.room, state.boxes, state.microphone]);
    queuePersistence(); showError('');
    if (measurementPhase === 'done') {
      measuredCurve = previewCurve; measurementPreview = true; $('mic-plot').dataset.preview = 'true';
      measurementPhase = 'ready'; $('mic-progress').hidden = true; $('mic-progress').value = 0;
      $('mic-status').textContent = 'Aperçu prêt. Choisissez le pas et lancez le calcul de la réponse.';
      drawMicrophoneCurve();
    }
  });
  $('mic-calculate').addEventListener('click', async () => {
    if (measurementPhase !== 'ready' && measurementPhase !== 'done') return;
    const snapshot = clone(state), step = snapshot.microphone.step === undefined ? 1 : snapshot.microphone.step;
    const parallel = $('mic-parallel').checked, started = performance.now();
    const request = ++measurementRequest, cancelled = () => request !== measurementRequest;
    measurementPhase = 'final'; $('mic-calculate').disabled = true; $('mic-step').disabled = true; $('mic-parallel').disabled = true;
    $('mic-progress').max = Math.ceil((band.max - band.min) / step) + 1;
    $('mic-progress').value = 0; $('mic-progress').hidden = false;
    $('mic-status').textContent = 'Calcul final en cours : 0 / ' + $('mic-progress').max + ' fréquences…';
    try {
      const curve = await Acoustics.measureResponse(snapshot, snapshot.microphone, cancelled, (done, total) => {
        if (!cancelled()) {
          $('mic-status').textContent = 'Calcul final en cours : ' + done + ' / ' + total + ' fréquences…';
          $('mic-progress').max = total; $('mic-progress').value = done;
        }
      }, undefined, { step, parallel });
      if (cancelled()) return;
      measuredCurve = curve; measurementPreview = false; $('mic-plot').dataset.preview = 'false';
      measurementPhase = 'done';
      $('mic-status').textContent = curve.length + ' points · pas ' + step + ' Hz · maximum de la courbe = 0 dB · volumes finis 3D · coffrets rigides'
        + (parallel ? ' · calcul parallèle' : ' · calcul normal') + ' · durée : ' + ((performance.now() - started) / 1000).toFixed(1) + ' s';
    } catch (error) {
      if (cancelled()) return;
      measurementPhase = 'ready'; $('mic-progress').hidden = true; $('mic-progress').value = 0;
      measuredCurve = previewCurve; measurementPreview = true; $('mic-plot').dataset.preview = 'true';
      $('mic-status').textContent = 'Mesure impossible : ' + error.message;
    }
    $('mic-calculate').disabled = false; $('mic-step').disabled = false; $('mic-parallel').disabled = false; drawMicrophoneCurve();
  });
  function constrainMicrophone(start, target) {
    const at = f => ({ ...start, x: start.x + (target.x - start.x) * f, y: start.y + (target.y - start.y) * f, z: start.z + (target.z - start.z) * f });
    const valid = f => { const p = at(f); return RoomShape.inside(state.room, p.x, p.y, p.z); };
    const steps = Math.max(1, Math.ceil(Math.hypot(target.x - start.x, target.y - start.y, target.z - start.z) / .02));
    for (let step = 1; step <= steps; step++) {
      if (valid(step / steps)) continue;
      let low = (step - 1) / steps, high = step / steps;
      for (let i = 0; i < 28; i++) { const mid = (low + high) / 2; if (valid(mid)) low = mid; else high = mid; }
      return at(low);
    }
    return target;
  }
  function polygon(points, fill, stroke) {
    ctx.beginPath(); ctx.moveTo(points[0][0], points[0][1]);
    points.slice(1).forEach(p => ctx.lineTo(p[0], p[1])); ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
  }
  function line(a, b, color) {
    ctx.strokeStyle = color; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
  }
  function color(db, floor, reversed) {
    const stops = [[203, 233, 255], [78, 168, 225], [88, 189, 173], [237, 207, 86], [235, 61, 56]];
    const position = Math.max(0, Math.min(4, (db - floor) / -floor * 4));
    const t = reversed ? 4 - position : position, i = Math.min(3, Math.floor(t)), f = t - i;
    return 'rgb(' + stops[i].map((v, n) => Math.round(v + (stops[i + 1][n] - v) * f)).join(',') + ')';
  }
  function contains(poly, p) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
    }
    return inside;
  }
  let rotationGuide = null;
  const wrapAngle = angle => ((angle + 180) % 360 + 360) % 360 - 180;
  function drawRotationGuide(p) {
    rotationGuide = null;
    if (!sceneSelected || Assemblies.locked(state.boxes, selected)) return;
    const b = state.boxes[selected], center = p.point(b.x + b.w / 2, b.y + b.d / 2, b.z + b.h);
    const scale = p.scale;
    const radius = Math.max(Math.hypot(b.w, b.d) / 2 + .15, 75 / scale);
    const point = angle => {
      const a = angle * Math.PI / 180;
      return p.point(b.x + b.w / 2 + radius * Math.sin(a), b.y + b.d / 2 - radius * Math.cos(a), b.z + b.h);
    };
    const handle = point(b.angle);
    ctx.lineWidth = 5;
    line(center, handle, '#101711');
    ctx.lineWidth = 3; line(center, handle, '#f4ffa5');
    ctx.beginPath(); ctx.arc(...handle, 9, 0, Math.PI * 2); ctx.fillStyle = '#dcff82'; ctx.fill(); ctx.strokeStyle = '#15200c'; ctx.stroke();
    ctx.font = 'bold 16px Arial'; ctx.fillStyle = '#f4ffa5';
    ctx.fillText(I18n.text(b.angle + '° · crans de 15°'), center[0] + 12, center[1] - 14);
    rotationGuide = { center, handle };
  }
  function hitsRotationGuide(pos) {
    if (!rotationGuide) return false;
    if (Math.hypot(pos[0] - rotationGuide.handle[0], pos[1] - rotationGuide.handle[1]) <= 16) return true;
    const a = rotationGuide.center, b = rotationGuide.handle, dx = b[0] - a[0], dy = b[1] - a[1], lengthSquared = dx * dx + dy * dy;
    if (lengthSquared < 1e-6) return false;
    const t = ((pos[0] - a[0]) * dx + (pos[1] - a[1]) * dy) / lengthSquared;
    return t >= .2 && t <= 1 && Math.hypot(pos[0] - a[0] - t * dx, pos[1] - a[1] - t * dy) <= 6;
  }
  function rotationBearing(pos, center) {
    const delta = projection().delta(pos[0] - center[0], pos[1] - center[1]);
    return Math.atan2(delta[0], -delta[1]) * 180 / Math.PI;
  }
  function draw() {
    const r = state.room, p = projection(), pt = (x, y, z) => p.point(x, y, z);
    const colorFloor = $('heatmap-floor').valueAsNumber, reversed = $('heatmap-reverse').getAttribute('aria-pressed') === 'true';
    const opacity = $('volume-opacity').valueAsNumber / 100;
    $('cube-faces').style.transform = 'rotateX(' + -elevation * 180 / Math.PI + 'deg) rotateY(' + yaw * 180 / Math.PI + 'deg)';
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.lineWidth = 1;
    hitFaces = [];
    const facesToDraw = [];
    const xEdges = map && (map.xEdges || Array.from({ length: map.nx + 1 }, (_, i) => i * r.x / map.nx));
    const yEdges = map && (map.yEdges || Array.from({ length: (map.orientation === 'vertical' ? map.nx : map.ny) + 1 }, (_, i) => i * r.y / (map.orientation === 'vertical' ? map.nx : map.ny)));
    const zEdges = map && (map.zEdges || Array.from({ length: (map.orientation === 'vertical' ? map.ny : map.nz) + 1 }, (_, i) => i * r.z / (map.orientation === 'vertical' ? map.ny : map.nz)));
    ctx.globalAlpha = opacity;
    if (map && map.orientation === 'vertical') {
      const x = map.position, intervals = RoomShape.verticalIntervals(r, x), ceiling = RoomShape.ceiling(r, x);
      for (let k = 0; k < map.ny; k++) for (let j = 0; j < map.nx; j++) {
        const value = map.values[k * map.nx + j]; if (value === null) continue;
        const z = zEdges[k], Z = Math.min(zEdges[k + 1], ceiling);
        if (Z <= z) continue;
        const shade = color(value, colorFloor, reversed);
        for (const [low, high] of intervals) {
          const y = Math.max(yEdges[j], low), Y = Math.min(yEdges[j + 1], high);
          if (Y > y) polygon([pt(x, y, z), pt(x, Y, z), pt(x, Y, Z), pt(x, y, Z)], shade, shade);
        }
      }
    } else if (map && map.nz === 1) {
      for (let j = 0; j < map.ny; j++) for (let i = 0; i < map.nx; i++) {
        const x0 = xEdges[i], x1 = xEdges[i + 1], y0 = yEdges[j], y1 = yEdges[j + 1];
        const value = map.values[j * map.nx + i]; if (value === null) continue;
        const shade = color(value, colorFloor, reversed);
        for (const patch of RoomShape.patches(r, x0, y0, x1, y1, map.heights[0]))
          polygon(patch.map(([x, y]) => pt(x, y, map.heights[0])), shade, shade);
      }
    }
    ctx.globalAlpha = 1;
    if (map && map.nz > 1) {
      for (let k = 0; k < map.nz; k++) for (let j = 0; j < map.ny; j++) for (let i = 0; i < map.nx; i++) {
        const value = map.values[(k * map.ny + j) * map.nx + i]; if (value === null) continue;
        const x = xEdges[i], y = yEdges[j], z = zEdges[k], X = xEdges[i + 1], Y = yEdges[j + 1], Z = zEdges[k + 1];
        const dx = X - x, dy = Y - y, dz = Z - z;
        const faces = [];
        if (r.shape === 'polygon') for (const patch of RoomShape.patches(r, x, y, X, Y, z, Z)) {
          faces.push(patch.map(([a, b]) => pt(a, b, elevation >= 0 ? Math.min(Z, RoomShape.ceiling(r, a)) : z)));
          patch.forEach((a, index) => {
            const b = patch[(index + 1) % patch.length], length = Math.hypot(b[0] - a[0], b[1] - a[1]);
            if (length < 1e-10) return;
            const nx = (b[1] - a[1]) / length, ny = (a[0] - b[0]) / length, mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
            const cellEdge = Math.abs(mx - x) < 1e-10 || Math.abs(mx - X) < 1e-10 || Math.abs(my - y) < 1e-10 || Math.abs(my - Y) < 1e-10;
            if ((cellEdge || !RoomShape.inside(r, mx + nx * 1e-7, my + ny * 1e-7))
              && nx * Math.sin(yaw) + ny * Math.cos(yaw) >= 0)
              faces.push([pt(...a, z), pt(...b, z), pt(...b, Math.min(Z, RoomShape.ceiling(r, b[0]))), pt(...a, Math.min(Z, RoomShape.ceiling(r, a[0])))]);
          });
        }
        else for (const rectangle of RoomShape.rectangles(r, x, y, X, Y, z)) {
          const cuts = [rectangle[0], rectangle[2]];
          if (r.roof === 'gable' && rectangle[0] < r.x / 2 && rectangle[2] > r.x / 2) cuts.splice(1, 0, r.x / 2);
          for (let n = 1; n < cuts.length; n++) {
            const a = cuts[n - 1], b = cuts[n], lowY = rectangle[1], highY = rectangle[3];
            const topA = Math.min(Z, RoomShape.ceiling(r, a)), topB = Math.min(Z, RoomShape.ceiling(r, b));
            const nearX = Math.sin(yaw) >= 0 ? b : a, topX = Math.sin(yaw) >= 0 ? topB : topA, nearY = Math.cos(yaw) >= 0 ? highY : lowY;
            faces.push([pt(nearX, lowY, z), pt(nearX, highY, z), pt(nearX, highY, topX), pt(nearX, lowY, topX)],
              [pt(a, nearY, z), pt(b, nearY, z), pt(b, nearY, topB), pt(a, nearY, topA)],
              [pt(a, lowY, elevation >= 0 ? topA : z), pt(b, lowY, elevation >= 0 ? topB : z), pt(b, highY, elevation >= 0 ? topB : z), pt(a, highY, elevation >= 0 ? topA : z)]);
          }
        }
        facesToDraw.push({
          faces, depth: p.depth(x + dx / 2, y + dy / 2, z + dz / 2),
          shade: color(value, colorFloor, reversed), opacity
        });
      }
    }
    for (const [i, b] of state.boxes.entries()) {
      const faces = RoomGeometry.faces.map(face => RoomGeometry.faceCorners(b, face));
      const shades = sceneSelected && Assemblies.members(state.boxes, selected).includes(i) ? ['#6c812c', '#6c812c', '#4b5c21', '#4b5c21', '#a5cf2d', '#3b4920'] : ['#666d6a', '#666d6a', '#414944', '#414944', '#89938c', '#333b35'];
      faces.forEach((face, n) => {
        const depth = face.reduce((sum, v) => sum + p.depth(...v), 0) / 4;
        const disks = b.emitters.filter(e => e.face === RoomGeometry.faces[n]).map(e => RoomGeometry.disk(b, e, 48).map(v => pt(...v)));
        facesToDraw.push({ face: face.map(v => pt(...v)), depth, shade: shades[n], i, disks });
      });
    }
    facesToDraw.sort((a, b) => a.depth - b.depth);
    for (const item of facesToDraw) {
      if (item.faces) {
        ctx.globalAlpha = item.opacity;
        item.faces.forEach(face => polygon(face, item.shade));
        ctx.globalAlpha = 1;
        continue;
      }
      polygon(item.face, item.shade, '#171c17');
      item.disks.forEach(disk => polygon(disk, '#182020', '#e5f1d0'));
      hitFaces.push(item);
    }
    for (const [i, b] of state.boxes.entries()) {
      const label = pt(...RoomGeometry.world(b, 0, 0, b.h));
      ctx.fillStyle = '#fff'; ctx.font = 'bold 15px Arial'; ctx.fillText('S' + (i + 1), label[0] + 5, label[1] - 6);
    }
    if (sceneSelected && state.boxes[selected].arrayId) {
      const indices = Assemblies.members(state.boxes, selected);
      ctx.lineWidth = 2;
      for (let a = 0; a < indices.length; a++) for (let b = a + 1; b < indices.length; b++) {
        const first = state.boxes[indices[a]], second = state.boxes[indices[b]];
        if (Assemblies.contact(first, second))
          line(pt(...RoomGeometry.world(first, first.w / 2, first.d / 2, first.h / 2)), pt(...RoomGeometry.world(second, second.w / 2, second.d / 2, second.h / 2)), '#dcff82');
      }
    }
    const corners = RoomShape.polygon(r);
    ctx.lineWidth = 2;
    for (let i = 0; i < corners.length; i++) {
      const a = corners[i], b = corners[(i + 1) % corners.length];
      line(pt(a[0], a[1], 0), pt(b[0], b[1], 0), '#879187');
      line(pt(a[0], a[1], 0), pt(a[0], a[1], RoomShape.ceiling(r, a[0])), '#596359');
    }
    RoomShape.roofEdges(r).forEach(([a, b]) => line(pt(...a), pt(...b), '#879187'));
    ctx.fillStyle = '#e0e6dc'; ctx.font = '16px Arial';
    const origin = pt(0, 0, 0), xEnd = pt(r.x, 0, 0), yEnd = pt(0, r.y, 0), zEnd = pt(0, 0, r.z);
    ctx.fillText('0', origin[0] + 5, origin[1] + 18);
    ctx.fillText('X', xEnd[0] + 5, xEnd[1] + 18); ctx.fillText('Y', yEnd[0] + 5, yEnd[1] + 18); ctx.fillText('Z', zEnd[0] + 5, zEnd[1] - 8);
    drawRotationGuide(p);
    micHit = null;
    if (state.microphone.enabled) {
      const m = state.microphone, capsule = pt(m.x, m.y, m.z), base = pt(m.x, m.y, 0);
      ctx.lineWidth = 3; line(base, capsule, '#63d7f0');
      ctx.fillStyle = '#63d7f0'; ctx.strokeStyle = '#15272e'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(capsule[0], capsule[1], 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.font = 'bold 14px Arial'; ctx.fillText('MIC', capsule[0] + 13, capsule[1] - 8); micHit = capsule;
    }
    updatePlacement();
    $('selection-status').textContent = sceneSelected
      ? 'S' + (selected + 1) + (state.boxes[selected].arrayId ? ' · Array A' + state.boxes[selected].arrayId + ' (' + Assemblies.members(state.boxes, selected).length + ' subs)' : '') + (Assemblies.locked(state.boxes, selected) ? ' · verrouillé en place' : ' · déplaçable') + ' · hauteur du fond : ' + formatLength(state.boxes[selected].z, 'box-z') + ' · rotation : ' + state.boxes[selected].angle + '°'
      : storedSelected >= 0 ? 'Élément entreposé sélectionné.' : 'Aucun sub sélectionné. Cliquez sur un sub pour le déplacer, le verrouiller ou régler sa hauteur.';
  }
  function pointer(event) {
    const rect = canvas.getBoundingClientRect();
    return [(event.clientX - rect.left) * canvas.width / rect.width, (event.clientY - rect.top) * canvas.height / rect.height];
  }
  function hitBox(pos) {
    return hitFaces.slice().reverse().find(item => contains(item.face, pos));
  }
  canvas.addEventListener('dblclick', event => {
    if (event.button !== 0 || event.ctrlKey || !commit()) return;
    const hit = hitBox(pointer(event));
    if (!hit) return;
    selected = hit.i; sceneSelected = true; emitterSelected = 0; drag = null; lockChoices = false; pendingSubClick = null;
    if (!Assemblies.locked(state.boxes, selected)) document.querySelector('input[name="placement-tool"][value="move"]').checked = true;
    fill(); draw();
    event.preventDefault();
  });
  canvas.addEventListener('pointerdown', event => {
    if ((event.button !== 0 && event.button !== 1) || !commit()) return;
    canvas.focus({ preventScroll: true });
    const pos = pointer(event), hit = hitBox(pos);
    lockChoices = false;
    updatePlacement();
    pendingSubClick = event.button === 0 && !event.ctrlKey && hit ? { start: pos, index: hit.i } : null;
    let tool = event.button === 1 ? 'pan' : event.ctrlKey ? 'view' : document.querySelector('input[name="placement-tool"]:checked').value;
    const rotating = event.button === 0 && !event.ctrlKey && hitsRotationGuide(pos);
    if (event.button === 0 && !event.ctrlKey && tool !== 'pan' && micHit && Math.hypot(pos[0] - micHit[0], pos[1] - micHit[1]) <= 15) {
      if (tool === 'raise' && Math.abs(projection().height) < .05) { showError('Microphone : passez en vue Face, Gauche, Droite ou Perspective pour régler la hauteur à la souris.'); return; }
      sceneSelected = false; pendingSubClick = null;
      drag = { start: pos, tool: 'microphone', microphone: clone(state.microphone), vertical: tool === 'raise' || Math.abs(Math.sin(elevation)) < .02, heightOnly: tool === 'raise' };
      scheduleMeasurement();
      fillSceneList(); draw(); canvas.setPointerCapture(event.pointerId); return;
    }
    if (hit && event.button === 0 && !event.ctrlKey && !rotating
      && (!sceneSelected || selected !== hit.i || tool === 'view' || tool === 'pan')) {
      tool = 'move'; document.querySelector('input[name="placement-tool"][value="move"]').checked = true;
    }
    if (rotating) {
      pendingSubClick = null;
      drag = { start: pos, yaw, tool: 'rotate', boxes: clone(state.boxes), box: clone(state.boxes[selected]), center: rotationGuide.center,
        bearing: rotationBearing(pos, rotationGuide.center), accumulated: 0 };
      canvas.setPointerCapture(event.pointerId); event.preventDefault(); return;
    }
    if (tool === 'pan') {
      if (!hit && event.button === 0) { sceneSelected = false; fillSceneList(); draw(); }
      event.preventDefault();
      drag = { start: pos, yaw, elevation, pan: [...pan], tool, box: null, button: event.button };
      canvas.setPointerCapture(event.pointerId); return;
    }
    if (hit) {
      selected = hit.i; sceneSelected = true; emitterSelected = 0;
      fill(); draw();
      if (Assemblies.locked(state.boxes, selected)) tool = 'view';
    } else {
      sceneSelected = false; tool = 'view';
      document.querySelector('input[name="placement-tool"][value="view"]').checked = true;
      fillSceneList(); draw();
    }
    drag = { start: pos, yaw, elevation, tool, boxes: clone(state.boxes), box: hit && tool !== 'view' ? clone(state.boxes[selected]) : null };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    const pos = pointer(event);
    if (pendingSubClick && Math.hypot(pos[0] - pendingSubClick.start[0], pos[1] - pendingSubClick.start[1]) > 5) pendingSubClick = null;
    if (!drag) return;
    if (event.ctrlKey && !(drag.tool === 'pan' && drag.button === 1)) {
      pendingSubClick = null;
      if (drag.tool !== 'view') {
        const microphone = drag.microphone;
        drag = { start: drag.last || drag.start, yaw, elevation, tool: 'view', box: null };
        if (microphone) scheduleMeasurement();
      }
    }
    if (drag.box && drag.tool === 'move' && Boolean(event.shiftKey) !== Boolean(drag.heightModifier)) {
      drag.start = drag.last || drag.start; drag.box = clone(state.boxes[selected]); drag.boxes = clone(state.boxes);
      drag.heightModifier = event.shiftKey;
    }
    drag.last = pos;
    const dx = pos[0] - drag.start[0], dy = pos[1] - drag.start[1];
    if (drag.tool === 'pan') { pan = [drag.pan[0] + dx, drag.pan[1] + dy]; draw(); return; }
    if (drag.microphone) {
      const next = clone(drag.microphone), p = projection(), delta = p.delta(dx, dy);
      if (drag.vertical) { if (!drag.heightOnly) { next.x += delta[0]; next.y += delta[1]; } next.z -= dy / (p.scale * p.height); }
      else { next.x += delta[0]; next.y += delta[1]; }
      const placed = constrainMicrophone(drag.microphone, next);
      try {
        Acoustics.validate({ ...state, microphone: placed }, formatLength);
        state.microphone = placed; showError(''); fill(); schedule();
      } catch (error) { showError(error.message); }
      return;
    }
    if (!drag.box) {
      if (!event.ctrlKey) {
        drag.start = pos;
        if (drag.orbiting) drag = null;
        return;
      }
      yaw = drag.yaw + dx / 250;
      elevation = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, drag.elevation - dy / 250));
      drag.start = pos; drag.yaw = yaw; drag.elevation = elevation; drag.orbiting = true;
      draw(); return;
    }
    const delta = projection().delta(dx, dy), b = clone(drag.box), r = state.room;
    if (drag.tool === 'rotate') {
      const bearing = rotationBearing(pos, drag.center);
      drag.accumulated += wrapAngle(bearing - drag.bearing); drag.bearing = bearing;
      b.angle = wrapAngle(Math.round((drag.box.angle + drag.accumulated) / 15) * 15);
    }
    else if (drag.tool === 'raise' || drag.heightModifier) {
      const p = projection();
      const height = drag.heightModifier ? projectionLength : p.height;
      if (Math.abs(height) < .05) { showError('Passez en vue Face, Gauche, Droite ou Perspective pour régler la hauteur à la souris.'); return; }
      b.z = Math.max(0, Math.min(r.z - b.h, Math.round((drag.box.z - dy / (p.scale * height)) * 1000) / 1000));
    } else {
      b.x = Math.round((drag.box.x + delta[0]) * 1000) / 1000;
      b.y = Math.round((drag.box.y + delta[1]) * 1000) / 1000;
    }
    try {
      const horizontal = drag.tool === 'move' && !drag.heightModifier && (dx || dy);
      const placed = drag.tool === 'rotate' ? rotateTo(b.angle)
        : (horizontal ? Assemblies.move : Assemblies.place)(drag.boxes, selected, b, r, true);
      if (drag.tool === 'rotate' && Math.abs(wrapAngle(placed[selected].angle - b.angle)) > 1e-6) {
        showError('Rotation arrêtée : ce cran ferait sortir un sub de la pièce ou traverser le toit.'); return;
      }
      Acoustics.validate({ ...state, boxes: placed }, formatLength);
      state.boxes = placed;
    }
    catch (error) { showError(error.message); return; }
    const placed = state.boxes[selected]; showError('');
    writeLength('box-x', placed.x); writeLength('box-y', placed.y);
    writeLength('box-z', placed.z);
    $('box-angle').value = placed.angle;
    schedule();
  });
  function releaseDrag() {
    const microphone = drag && drag.microphone;
    drag = null;
    if (microphone) scheduleMeasurement();
  }
  canvas.addEventListener('pointerup', () => {
    releaseDrag();
    if (pendingSubClick) {
      selected = pendingSubClick.index; sceneSelected = true; emitterSelected = 0; lockChoices = true;
      fill(); draw();
    }
    pendingSubClick = null;
  });
  canvas.addEventListener('pointercancel', () => { releaseDrag(); pendingSubClick = null; });
  canvas.addEventListener('lostpointercapture', () => { releaseDrag(); pendingSubClick = null; });
  document.addEventListener('keyup', event => { if (event.key === 'Control' && drag && drag.tool === 'view') drag = null; });
  document.addEventListener('pointerdown', event => {
    if (event.target === canvas || $('sub-lock-actions').contains(event.target)) return;
    lockChoices = false; updatePlacement();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') { lockChoices = false; updatePlacement(); return; }
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Delete'].includes(event.key)
      || event.ctrlKey || event.altKey || event.metaKey || event.isComposing || drag
      || (event.target instanceof Element && event.target.closest('input:not([name="placement-tool"]), select, textarea, [contenteditable]:not([contenteditable="false"])'))
      || document.querySelector('dialog[open]') || !sceneSelected || Assemblies.locked(state.boxes, selected)) return;
    event.preventDefault();
    if (event.key === 'Delete') { if (!event.repeat) removeSelected(true); return; }
    if (!commit()) return;
    drag = null; pendingSubClick = null; lockChoices = false;
    const step = event.shiftKey ? .1 : .01, b = clone(state.boxes[selected]), c = Math.cos(yaw), s = Math.sin(yaw);
    const horizontal = event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0;
    const vertical = event.key === 'ArrowDown' ? step : event.key === 'ArrowUp' ? -step : 0;
    b.x += c * horizontal; b.y -= s * horizontal;
    if (Math.abs(Math.sin(elevation)) < .02 || document.querySelector('input[name="placement-tool"][value="raise"]').checked) b.z -= vertical;
    else { b.x += s * vertical * Math.sign(elevation); b.y += c * vertical * Math.sign(elevation); }
    try {
      const horizontal = b.x !== state.boxes[selected].x || b.y !== state.boxes[selected].y;
      const placed = (horizontal ? Assemblies.move : Assemblies.place)(state.boxes, selected, b, state.room, true);
      Acoustics.validate({ ...state, boxes: placed }, formatLength);
      state.boxes = placed; showError(''); fill(); schedule();
    } catch (error) { showError(error.message); }
  });
  function setLocked(next) {
    if (!sceneSelected || !commit()) return;
    drag = null; pendingSubClick = null; lockChoices = false;
    Assemblies.members(state.boxes, selected).forEach(i => { state.boxes[i].locked = next; });
    document.querySelector('input[name="placement-tool"][value="' + (next ? 'view' : 'move') + '"]').checked = true;
    fill(); draw(); canvas.focus({ preventScroll: true });
  }
  $('lock-sub').addEventListener('click', () => setLocked(true));
  $('unlock-sub').addEventListener('click', () => setLocked(false));
  $('mute-sub').addEventListener('click', () => {
    if (!sceneSelected || !state.boxes[selected] || !commit()) return;
    state.boxes[selected].muted = !state.boxes[selected].muted;
    fill(); schedule();
  });
  $('raise-sub').addEventListener('click', () => {
    if (!sceneSelected || Assemblies.locked(state.boxes, selected)) return;
    const active = !document.querySelector('input[name="placement-tool"][value="raise"]').checked;
    if (active && Math.abs(projection().height) < .05) $('view-front').click();
    document.querySelector('input[name="placement-tool"][value="' + (active ? 'raise' : 'move') + '"]').checked = true;
    drag = null; draw();
  });
  $('rotate-array').addEventListener('click', () => {
    if (!sceneSelected || Assemblies.members(state.boxes, selected).length < 2 || !commit()) return;
    try {
      const placed = rotateTo(wrapAngle(RoomGeometry.angle(state.boxes[selected]) + 90));
      Acoustics.validate({ ...state, boxes: placed }, formatLength);
      state.boxes = placed; drag = null; pendingSubClick = null; spacingArray = null;
      showError(''); fill(); schedule();
    } catch (error) { showError(error.message); }
  });
  $('tip-sub').addEventListener('click', () => {
    if (!sceneSelected || !commit()) return;
    try {
      const placed = Assemblies.tip(state.boxes, selected, state.room);
      Acoustics.validate({ ...state, boxes: placed }, formatLength);
      state.boxes = placed; drag = null; pendingSubClick = null; spacingArray = null;
      rotationPlacement = null;
      showError(''); fill(); schedule();
    } catch (error) { showError(error.message); }
  });
  $('sub-height').addEventListener('input', () => {
    if (!sceneSelected || Assemblies.locked(state.boxes, selected)) return;
    const height = $('sub-height').valueAsNumber;
    if (!commit()) { updatePlacement(); return; }
    $('box-z').value = displayLength(height, 'box-z');
    commit();
  });
  function applySpacing(gap) {
    if (!sceneSelected || !commit()) return;
    try {
      const plan = Assemblies.spacing(state.boxes, selected, state.room, $('array-axis').value);
      if (!plan) throw new Error('Cet alignement ne tient pas à cette position. Déplacez l’array ou choisissez un autre axe.');
      const boxes = plan.at(Math.min(gap, plan.max));
      Acoustics.validate({ ...state, boxes }, formatLength);
      state.boxes = boxes; drag = null; showError(''); fill(); schedule();
    } catch (error) { showError(error.message); updatePlacement(); }
  }
  $('array-spacing').addEventListener('input', () => applySpacing($('array-spacing').valueAsNumber));
  $('array-axis').addEventListener('change', () => applySpacing(0));
  $('mic-enabled').addEventListener('change', () => { if (!commit()) $('mic-enabled').checked = state.microphone.enabled; });
  $('mic-height').addEventListener('input', () => {
    $('mic-z').value = displayLength($('mic-height').valueAsNumber, 'mic-z');
    if (!commit()) updatePlacement();
  });
  function changeZoom(factor) {
    drag = null; zoom = Math.max(.35, Math.min(5, zoom * factor)); draw();
  }
  canvas.addEventListener('wheel', event => {
    event.preventDefault(); changeZoom(Math.exp(-Math.max(-100, Math.min(100, event.deltaY)) * .002));
  }, { passive: false });
  canvas.addEventListener('auxclick', event => { if (event.button === 1) event.preventDefault(); });
  $('zoom-in').addEventListener('click', () => changeZoom(1.2));
  $('zoom-out').addEventListener('click', () => changeZoom(1 / 1.2));
  const views = { iso: [-.55, defaultElevation], top: [0, Math.PI / 2], front: [0, 0],
    back: [Math.PI, 0], right: [-Math.PI / 2, 0], left: [Math.PI / 2, 0], bottom: [0, -Math.PI / 2] };
  document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => {
    drag = null; [yaw, elevation] = views[button.dataset.view]; pan = [0, 0]; showError(''); draw();
  }));
  for (const [id, direction] of [['cube-turn-left', -1], ['cube-turn-right', 1]]) $(id).addEventListener('click', () => {
    drag = null; yaw += direction * Math.PI / 4; draw();
  });
  $('view-reset').addEventListener('click', () => {
    drag = null; yaw = -.55; elevation = defaultElevation; zoom = 1; pan = [0, 0]; showError(''); draw();
  });
  document.querySelectorAll('input[name="placement-tool"]').forEach(input => {
    input.addEventListener('click', () => canvas.focus({ preventScroll: true }));
    input.addEventListener('change', () => { drag = null; draw(); canvas.focus({ preventScroll: true }); });
  });
  $('heatmap-mode').addEventListener('change', () => {
    const mode = heatmapMode(), volume = mode === 'volume';
    document.querySelector('.viewer-rails').classList.toggle('has-slice', !volume);
    $('slice-control').hidden = mode !== 'slice'; $('slice-slider-control').hidden = mode !== 'slice';
    $('vertical-slice-control').hidden = mode !== 'vertical';
    updatePlacement();
    $('heatmap-help').textContent = volume
      ? "Le champ est calculé dans tout le volume. Les cellules semi-transparentes se superposent à l'écran : utilisez la coupe pour lire les couleurs sans superposition."
      : mode === 'vertical' ? 'Coupe verticale avant-arrière à la position X choisie. Les niveaux sont relatifs au maximum de ce plan, et non au maximum du volume 3D.'
      : 'Coupe horizontale à la hauteur choisie. Les niveaux sont relatifs au maximum de ce plan, et non au maximum du volume 3D.';
    schedule();
  });
  $('slice-slider').addEventListener('input', () => {
    $('slice').value = displayLength($('slice-slider').valueAsNumber, 'slice');
    if (!commit(true)) { writeLength('slice', state.slice); syncSliceControls(); }
  });
  $('vertical-slice').addEventListener('input', () => {
    verticalSlice = $('vertical-slice').valueAsNumber;
    syncSliceControls(); schedule(0);
  });
  $('volume-opacity').addEventListener('input', () => {
    $('volume-opacity-value').textContent = $('volume-opacity').value + ' %';
    draw();
  });
  $('heatmap-floor').addEventListener('input', () => {
    const value = $('heatmap-floor').value.replace('-', '−') + ' dB';
    $('heatmap-floor-value').textContent = value;
    $('heatmap-floor-legend').textContent = value;
    document.querySelectorAll('.heatmap-scale-tick').forEach((tick, i) => {
      tick.textContent = String($('heatmap-floor').valueAsNumber * i / 4).replace('-', '−');
    });
    draw();
  });
  $('heatmap-reverse').addEventListener('click', () => {
    const reversed = $('heatmap-reverse').getAttribute('aria-pressed') !== 'true';
    $('heatmap-reverse').setAttribute('aria-pressed', String(reversed));
    $('heatmap-reverse').closest('.viewer').classList.toggle('heatmap-reversed', reversed);
    draw();
  });
  Object.keys(fields).concat(['frequency', 'slice']).forEach(id => $(id).addEventListener('input', commit));
  $('emitter-sd').addEventListener('input', commit);
  for (const id of ['room-shape', 'room-roof']) $(id).addEventListener('change', () => { updateShapeControls(); commit(); });
  ['emitter-face', 'emitter-diameter'].forEach(id => $(id).addEventListener('change', () => { if (commit()) fill(); }));
  $('emitter-select').addEventListener('change', () => {
    const next = Number($('emitter-select').value);
    if (!commit()) { $('emitter-select').value = emitterSelected; return; }
    emitterSelected = next; fill();
  });
  for (const kind of ['room', 'box']) $('draw-' + kind).addEventListener('click', () => {
    if (!commit()) return;
    DrawingEditors.open(kind, state, selected, system, fieldUnits, (next, adjustment) => {
      state = next; emitterSelected = 0; fill(); showError('');
      if (storedEditing) queuePersistence(); else schedule();
      if (adjustment) showRoomAdjustment(adjustment);
    }, kind === 'box' ? storedEditing : null);
  });
  $('edit-response').addEventListener('click', () => {
    if (!commit()) return;
    ResponseEditor.open(editedBox().driver, driver => {
      editedBox().driver = driver; fill(); if (storedEditing) queuePersistence(); else schedule();
    });
  });
  document.querySelectorAll('input[name="unit-system"]').forEach(input => input.addEventListener('change', () => {
    if (!input.checked) return;
    if (!commit()) { updateUnits(); return; }
    applyUnitSystem(input.value);
    saveUnitPreference();
  }));
  document.querySelectorAll('input[name="unit-system"]').forEach(input => input.addEventListener('click', () => {
    if (input.checked && input.value === system) saveUnitPreference();
  }));
  $('box-select').addEventListener('change', () => {
    const next = Number($('box-select').value);
    if (!commit()) { $('box-select').value = selected; return; }
    selected = next; sceneSelected = true; emitterSelected = 0; fill(); draw();
  });
  $('add').addEventListener('click', () => {
    if (!commit() || state.boxes.length >= Assemblies.maxBoxes) return;
    openSettings('sub', true);
  });
  function removeSelected(deselect = false) {
    if (!state.boxes[selected] || !commit()) return;
    state.boxes = Assemblies.detach(state.boxes, selected);
    state.boxes.splice(selected, 1); selected = Math.max(0, Math.min(selected, state.boxes.length - 1)); emitterSelected = 0;
    sceneSelected = !deselect && state.boxes.length > 0; lockChoices = false; drag = null; pendingSubClick = null;
    editSnapshot = null; $('sub-dialog').close(); fill(); schedule();
  }
  $('remove').addEventListener('click', () => removeSelected());
  $('store-sub').addEventListener('click', () => {
    if (!sceneSelected || !state.boxes[selected] || Assemblies.locked(state.boxes, selected) || !commit()) return;
    try {
      const next = clone(state), indices = Assemblies.members(next.boxes, selected);
      if (!next.storage) next.storage = [];
      next.storage.push(indices.map(i => next.boxes[i]));
      next.boxes = next.boxes.filter((_, i) => !indices.includes(i));
      Acoustics.validate(next, formatLength); state = next;
      selected = Math.max(0, Math.min(selected, state.boxes.length - 1)); emitterSelected = 0;
      storedSelected = state.storage.length - 1; sceneSelected = false;
      drag = null; pendingSubClick = null; lockChoices = false; spacingArray = null;
      showError(''); fill(); schedule();
    } catch (error) { showError(error.message); }
  });
  $('restore-sub').addEventListener('click', () => {
    if (storedSelected < 0 || !state.storage || !state.storage[storedSelected] || !commit()) return;
    try {
      const next = clone(state), first = next.boxes.length;
      next.boxes = Assemblies.restore(next.boxes, next.storage[storedSelected], next.room);
      next.storage.splice(storedSelected, 1);
      if (!next.storage.length) delete next.storage;
      Acoustics.validate(next, formatLength); state = next;
      selected = first; storedSelected = -1; emitterSelected = 0; sceneSelected = true;
      drag = null; pendingSubClick = null; lockChoices = false; spacingArray = null;
      showError(''); fill(); schedule();
    } catch (error) { showError(error.message); }
  });
  for (const [id, action] of [['duplicate-sub', 'duplicate'], ['attach-array', 'attach'], ['detach-array', 'detach']]) $(id).addEventListener('click', () => {
    if (!sceneSelected || !commit()) return;
    try {
      state.boxes = Assemblies[action](state.boxes, selected, state.room);
      if (action === 'duplicate') { selected = state.boxes.length - 1; emitterSelected = 0; }
      drag = null; showError(''); fill(); schedule();
    } catch (error) { showError(error.message); }
  });
  $('project-name').addEventListener('input', () => {
    if ($('project-name').value) state.name = $('project-name').value;
    else delete state.name;
    queuePersistence();
  });
  $('save').addEventListener('click', () => {
    if (!commit()) return;
    let filename = (state.name || '').trim().replace(/\.json$/i, '').replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g, '-').replace(/[. ]+$/, '');
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(filename)) filename = '_' + filename;
    if (!filename) filename = 'caissons-en-piece';
    const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = filename + '.json'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  $('open').addEventListener('click', () => $('load').click());
  $('load').addEventListener('change', async event => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      const next = readProject(await file.text());
      state = next; selected = 0; storedSelected = -1; sceneSelected = next.boxes.length > 0; emitterSelected = 0;
      drag = null; pendingSubClick = null; lockChoices = false; spacingArray = null; showRoomAdjustment(''); showError(''); fill(); schedule();
    } catch (error) { showError('Impossible d’ouvrir le projet : ' + error.message); }
    event.target.value = '';
  });
  document.addEventListener('languagechange', () => {
    if (!unitPreference) {
      const next = document.documentElement.lang === 'fr' ? 'metric' : 'imperial';
      pendingLanguageSystem = next === system ? null : next;
      if (pendingLanguageSystem && !commit())
        showError($('error').textContent + ' Les unités de la langue seront appliquées après correction des champs.');
    }
    draw(); drawMicrophoneCurve();
  });
  restoreUnitPreference();
  restoreLocalProject();
  lastSavedProject = JSON.stringify(state);
  updateUnits(); fill(); schedule(); initializing = false;
})();
