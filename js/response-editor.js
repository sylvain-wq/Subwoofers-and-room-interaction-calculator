(function (root) {
  'use strict';
  const $ = id => document.getElementById(id);
  const dialog = $('response-dialog'), canvas = $('response-plot'), ctx = canvas.getContext('2d');
  const clone = value => JSON.parse(JSON.stringify(value));
  const x = frequency => 60 + Math.log(frequency / 10) / Math.log(20) * 810;
  let driver, apply, pointIndex = 0, filterIndex = 0, gesture = null, limit = 12, session = 0;
  const y = db => 165 - db / limit * 135;
  const layer = () => document.querySelector('input[name="response-layer"]:checked').value;
  const defaultCrossover = () => ({ mode: 'off', high: { frequency: 30, type: 'butterworth', slope: 24 },
    low: { frequency: 80, type: 'butterworth', slope: 24 } });
  function slopeOptions(side, type, value) {
    const select = $('crossover-' + side + '-slope'), step = type === 'butterworth' ? 6 : 12;
    select.replaceChildren();
    for (let slope = step; slope <= 300; slope += step) {
      const option = document.createElement('option'); option.value = slope; option.textContent = slope + ' dB/oct';
      select.appendChild(option);
    }
    select.value = Math.min(300, Math.ceil(value / step) * step);
  }
  function error(message) { $('response-error').textContent = message; $('response-error').hidden = !message; }
  function pointOptions() {
    $('response-point').replaceChildren();
    driver.response.points.forEach((p, i) => {
      const option = document.createElement('option');
      option.value = i; option.textContent = (i + 1) + ' · ' + p.frequency + ' Hz · ' + p.db + ' dB';
      $('response-point').appendChild(option);
    });
    $('response-point').value = pointIndex;
    const p = driver.response.points[pointIndex], editable = driver.response.mode === 'curve' && !!p;
    $('response-frequency').value = p ? p.frequency : '';
    $('response-db').value = p ? p.db : '';
    $('response-frequency').disabled = $('response-db').disabled = $('response-point').disabled = !editable;
    $('response-remove-point').disabled = !editable || driver.response.points.length <= 2;
  }
  function fill() {
    const r = driver.response;
    $('response-mode').value = r.mode; $('response-eq').checked = r.eqEnabled;
    const crossover = r.crossover || defaultCrossover();
    $('crossover-mode').value = crossover.mode;
    for (const side of ['high', 'low']) {
      const edge = crossover[side];
      $('crossover-' + side).hidden = crossover.mode === 'off' || crossover.mode === (side === 'high' ? 'lowpass' : 'highpass');
      $('crossover-' + side + '-frequency').value = edge.frequency;
      $('crossover-' + side + '-type').value = edge.type;
      slopeOptions(side, edge.type, edge.slope);
    }
    pointOptions();
    $('response-filters').replaceChildren();
    r.filters.forEach((filter, i) => {
      const row = document.createElement('tr');
      row.dataset.index = i;
      const name = document.createElement('td'), select = document.createElement('button');
      select.type = 'button'; select.className = 'secondary'; select.textContent = (i + 1) + ' · PK';
      select.setAttribute('aria-label', 'Sélectionner le filtre ' + (i + 1));
      select.setAttribute('aria-pressed', String(i === filterIndex));
      select.addEventListener('click', () => {
        if (!read()) return;
        filterIndex = i; document.querySelector('input[name="response-layer"][value="filters"]').checked = true;
        fill(); draw();
      });
      name.appendChild(select); row.appendChild(name);
      for (const [key, title, min, max] of [['frequency', 'Fréquence', 10, 200], ['gain', 'Gain', -24, 24], ['q', 'Q', .1, 30]]) {
        const cell = document.createElement('td'), input = document.createElement('input');
        input.type = 'number'; input.step = 'any'; input.min = min; input.max = max; input.value = filter[key]; input.dataset.key = key;
        input.setAttribute('aria-label', title + ' du filtre ' + (i + 1));
        input.addEventListener('change', () => { if (read()) { fill(); draw(); } });
        cell.appendChild(input); row.appendChild(cell);
      }
      const cell = document.createElement('td'), remove = document.createElement('button');
      remove.type = 'button'; remove.className = 'secondary'; remove.textContent = '×';
      remove.setAttribute('aria-label', 'Supprimer le filtre ' + (i + 1));
      remove.addEventListener('click', () => change(r => { r.filters.splice(i, 1); filterIndex = Math.max(0, Math.min(filterIndex, r.filters.length - 1)); }));
      cell.appendChild(remove); row.appendChild(cell); $('response-filters').appendChild(row);
    });
    $('response-add-filter').disabled = r.filters.length >= 16;
    $('response-add-point').disabled = r.points.length >= 10000;
  }
  function read() {
    try {
      const next = clone(driver.response);
      next.mode = $('response-mode').value; next.eqEnabled = $('response-eq').checked;
      const mode = $('crossover-mode').value;
      if (mode !== 'off' || next.crossover) {
        next.crossover = { mode };
        for (const side of ['high', 'low']) next.crossover[side] = {
          frequency: $('crossover-' + side + '-frequency').valueAsNumber,
          type: $('crossover-' + side + '-type').value,
          slope: Number($('crossover-' + side + '-slope').value)
        };
      }
      if (driver.response.mode === 'curve' && next.points[pointIndex]) {
        next.points[pointIndex].frequency = $('response-frequency').valueAsNumber;
        next.points[pointIndex].db = $('response-db').valueAsNumber;
      }
      if (next.mode === 'curve' && !next.points.length) next.points = [{ frequency: 10, db: 0 }, { frequency: 200, db: 0 }];
      const activePoint = next.points[pointIndex];
      next.points.sort((a, b) => a.frequency - b.frequency);
      for (const row of $('response-filters').children) {
        for (const input of row.querySelectorAll('input')) next.filters[Number(row.dataset.index)][input.dataset.key] = input.valueAsNumber;
      }
      SubResponse.validate(next);
      driver.response = next;
      pointIndex = Math.max(0, next.points.indexOf(activePoint));
      error(''); return true;
    } catch (e) { error(e.message); return false; }
  }
  function change(action) {
    if (!read()) return;
    const next = clone(driver.response);
    try {
      action(next); SubResponse.validate(next);
      driver.response = next; error(''); fill(); draw();
    } catch (e) { error(e.message); }
  }
  function draw() {
    const samples = Array.from({ length: 401 }, (_, i) => {
      const f = 10 * Math.pow(20, i / 400);
      return [f, 20 * Math.log10(Math.max(1e-12, Math.hypot(...SubResponse.evaluate(driver, f, false)))),
        20 * Math.log10(Math.max(1e-12, Math.hypot(...SubResponse.evaluate(driver, f))))];
    });
    if (!gesture) limit = Math.max(12, Math.ceil(Math.max(...samples.flatMap(s => [Math.abs(s[1]), Math.abs(s[2])]),
      ...driver.response.points.map(p => Math.abs(p.db)), ...driver.response.filters.map(f => Math.abs(f.gain))) / 6) * 6);
    ctx.clearRect(0, 0, 900, 360); ctx.fillStyle = '#090c0a'; ctx.fillRect(0, 0, 900, 360);
    ctx.font = '14px Arial'; ctx.lineWidth = 1;
    for (const f of [10, 15, 20, 30, 40, 50, 60, 80, 100, 150, 200]) {
      ctx.strokeStyle = '#303630'; ctx.beginPath(); ctx.moveTo(x(f), 30); ctx.lineTo(x(f), 300); ctx.stroke();
      ctx.fillStyle = '#b7c0b5'; ctx.fillText(f, x(f) - 8, 325);
    }
    for (const db of [-limit, -limit / 2, 0, limit / 2, limit]) {
      ctx.strokeStyle = db === 0 ? '#75806e' : '#303630';
      ctx.beginPath(); ctx.moveTo(60, y(db)); ctx.lineTo(870, y(db)); ctx.stroke();
      ctx.fillStyle = '#b7c0b5'; ctx.fillText((db > 0 ? '+' : '') + db, 8, y(db) + 5);
    }
    ctx.fillText('dB', 10, 18); ctx.fillText('Hz', 870, 345);
    ctx.save(); ctx.beginPath(); ctx.rect(60, 30, 810, 270); ctx.clip();
    for (const [index, color] of [[1, '#75806e'], [2, '#f2f4ea']]) {
      ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.beginPath();
      samples.forEach((s, i) => i ? ctx.lineTo(x(s[0]), y(s[index])) : ctx.moveTo(x(s[0]), y(s[index])));
      ctx.stroke();
    }
    const points = layer() === 'points' ? (driver.response.mode === 'curve' ? driver.response.points : []) : driver.response.filters;
    points.forEach((p, i) => {
      if (p.frequency < 10 || p.frequency > 200) return;
      const active = i === (layer() === 'points' ? pointIndex : filterIndex);
      ctx.beginPath(); ctx.arc(x(p.frequency), y(layer() === 'points' ? p.db : p.gain), active ? 9 : 6, 0, Math.PI * 2);
      ctx.fillStyle = layer() === 'points' ? '#eecb49' : '#8d84ff'; ctx.fill();
      if (active) { ctx.strokeStyle = '#fff'; ctx.stroke(); }
    });
    ctx.restore();
  }
  for (const id of ['response-mode', 'response-eq', 'response-frequency', 'response-db']) $(id).addEventListener('change', () => {
    if (read()) { fill(); draw(); }
  });
  for (const side of ['high', 'low']) $('crossover-' + side + '-type').addEventListener('change', () => {
    const type = $('crossover-' + side + '-type').value, slope = Number($('crossover-' + side + '-slope').value);
    slopeOptions(side, type, slope);
    if (read()) { fill(); draw(); }
  });
  for (const id of ['crossover-mode', 'crossover-high-frequency', 'crossover-low-frequency', 'crossover-high-slope', 'crossover-low-slope'])
    $(id).addEventListener('change', () => { if (read()) { fill(); draw(); } });
  $('response-point').addEventListener('change', () => {
    const next = Number($('response-point').value);
    if (!read()) { $('response-point').value = pointIndex; return; }
    pointIndex = next; pointOptions(); draw();
  });
  document.querySelectorAll('input[name="response-layer"]').forEach(input => input.addEventListener('change', draw));
  $('response-add-point').addEventListener('click', () => change(r => {
    if (r.mode !== 'curve') {
      r.points = [{ frequency: 10, db: 20 * Math.log10(Math.hypot(...SubResponse.evaluate(driver, 10, false))) },
        { frequency: 200, db: 20 * Math.log10(Math.hypot(...SubResponse.evaluate(driver, 200, false))) }];
    }
    let frequency = 50;
    while (r.points.some(p => Math.abs(p.frequency - frequency) < .001)) frequency += 1;
    r.points.push({ frequency, db: SubResponse.curveDb(r.points, frequency) });
    r.points.sort((a, b) => a.frequency - b.frequency);
    pointIndex = r.points.findIndex(p => p.frequency === frequency); r.mode = 'curve';
    document.querySelector('input[name="response-layer"][value="points"]').checked = true;
  }));
  $('response-remove-point').addEventListener('click', () => change(r => {
    if (r.points.length <= 2) throw new Error('La courbe doit conserver au moins deux points.');
    r.points.splice(pointIndex, 1); pointIndex = Math.min(pointIndex, r.points.length - 1);
  }));
  $('response-add-filter').addEventListener('click', () => change(r => {
    r.filters.push({ frequency: 50, gain: 0, q: 1 }); filterIndex = r.filters.length - 1;
    document.querySelector('input[name="response-layer"][value="filters"]').checked = true;
  }));
  $('response-reset').addEventListener('click', () => {
    driver.response = SubResponse.flat(); pointIndex = filterIndex = 0; gesture = null; error(''); fill(); draw();
  });
  $('response-import').addEventListener('click', () => $('response-file').click());
  $('response-file').addEventListener('change', async () => {
    const file = $('response-file').files[0], current = session;
    if (!file) return;
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error('CSV trop volumineux (maximum 2 Mo).');
      const points = SubResponse.parseCsv(await file.text());
      if (current !== session || !dialog.open) return;
      if (!read()) return;
      driver.response.points = points; driver.response.mode = 'curve'; pointIndex = 0;
      document.querySelector('input[name="response-layer"][value="points"]').checked = true;
      error(''); fill(); draw();
    } catch (e) { if (current === session && dialog.open) error('Import impossible : ' + e.message); }
    finally { if (current === session) $('response-file').value = ''; }
  });
  function coordinates(event) {
    const rect = canvas.getBoundingClientRect();
    return [(event.clientX - rect.left) * 900 / rect.width, (event.clientY - rect.top) * 360 / rect.height];
  }
  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !read()) return;
    const [px, py] = coordinates(event), points = layer() === 'points' ? (driver.response.mode === 'curve' ? driver.response.points : []) : driver.response.filters;
    let nearest = -1, distance = 18;
    points.forEach((p, i) => {
      const d = Math.hypot(x(p.frequency) - px, y(layer() === 'points' ? p.db : p.gain) - py);
      if (d < distance) { distance = d; nearest = i; }
    });
    if (nearest < 0) return;
    if (layer() === 'points') pointIndex = nearest; else filterIndex = nearest;
    gesture = { layer: layer(), index: nearest }; fill(); draw(); canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (!gesture) return;
    const [px, py] = coordinates(event), next = clone(driver.response);
    const frequency = Math.round(10 * Math.pow(20, Math.max(0, Math.min(1, (px - 60) / 810))) * 10) / 10;
    const db = Math.round(Math.max(-120, Math.min(120, (165 - py) / 135 * limit)) * 10) / 10;
    if (gesture.layer === 'points') {
      const p = next.points[gesture.index]; p.frequency = frequency; p.db = db;
      next.points.sort((a, b) => a.frequency - b.frequency);
      pointIndex = next.points.indexOf(p);
    } else {
      next.filters[gesture.index].frequency = frequency;
      next.filters[gesture.index].gain = Math.max(-24, Math.min(24, db));
    }
    try {
      SubResponse.validate(next); driver.response = next;
      if (gesture.layer === 'points') gesture.index = pointIndex;
      error(''); fill(); draw();
    } catch (e) { error(e.message); }
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, () => { gesture = null; if (dialog.open) draw(); });
  function close() { session++; gesture = null; dialog.close(); }
  $('response-cancel').addEventListener('click', close);
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  $('response-apply').addEventListener('click', () => {
    if (!read()) return;
    const result = clone(driver); close(); apply(result);
  });
  root.ResponseEditor = {
    open(value, callback) {
      session++; driver = clone(value); apply = callback; pointIndex = filterIndex = 0; gesture = null;
      if (!driver.response) driver.response = { ...SubResponse.flat(), mode: 'sealed' };
      SubResponse.validate(driver.response);
      error(''); fill(); draw(); dialog.showModal();
    }
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
