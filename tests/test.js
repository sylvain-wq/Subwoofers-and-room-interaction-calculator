(function () {
  'use strict';
  const lines = [], results = document.getElementById('results');
  let failures = 0;
  function test(name, fn) {
    try { fn(); lines.push('OK : ' + name); }
    catch (error) { failures++; lines.push('ÉCHEC : ' + name + ' — ' + error.message); }
  }
  function assert(value, message) { if (!value) throw new Error(message); }
  function near(a, b, epsilon) { return Math.abs(a - b) <= epsilon; }
  async function testAsync(name, fn) {
    try { await fn(); lines.push('OK : ' + name); }
    catch (error) { failures++; lines.push('ÉCHEC : ' + name + ' — ' + error.message); }
  }
  function scene() {
    return { version: 1, room: { x: 4, y: 5, z: 2.6, q: 20 }, frequency: 50, slice: 1.2,
      boxes: [{ w: .5, d: .5, h: .5, x: 1.75, y: 0, z: 0, driver: { x: .25, z: .25, fc: 35, q: .71, gain: 0, delay: 0, invert: false } }] };
  }
  function rigidScene() {
    const s = scene(); s.version = 2;
    s.room = RoomShape.normalize({ x: 3, y: 3, z: 2.4, q: 20 });
    s.boxes[0].x = 1.25; s.boxes[0].y = .25;
    s.boxes[0].driver.response = SubResponse.flat();
    s.boxes[0].emitters = [{ face: 'front', x: .25, z: .25, diameter: 12 }];
    return s;
  }
  test('Sd : surface acoustique facultative, encombrement nominal et valeurs invalides', () => {
    const s = rigidScene(), box = s.boxes[0], e = box.emitters[0];
    const total = () => RoomGeometry.sourceSamples(box).reduce((sum, p) => sum + p.weight, 0);
    const nominal = Math.PI * (.3048 / 2) ** 2 * 10000;
    assert(near(total(), 1, 1e-12), 'repli sur le diamètre nominal incorrect');
    e.sd = 530; Acoustics.validate(s);
    assert(near(total(), 530 / nominal, 1e-12), 'Sd non utilisé pour le débit acoustique');
    for (const sd of [0, -1, null, '', '530', NaN, Infinity, nominal + 1]) {
      e.sd = sd; let rejected = false; try { Acoustics.validate(s); } catch (error) { rejected = /Sd/.test(error.message); }
      assert(rejected, 'Sd invalide accepté : ' + sd);
    }
    e.sd = 100; e.x = .1;
    let rejected = false; try { Acoustics.validate(s); } catch (error) { rejected = /centre horizontal/.test(error.message); }
    assert(rejected, 'petit Sd autorisant un diamètre nominal hors de la face');
  });
  test('disque raffiné : directivité du piston circulaire sur toute la bande', () => {
    const box = rigidScene().boxes[0]; Object.assign(box, { w: 1, d: 1, h: 1, x: .5, y: .5 });
    const e = box.emitters[0]; e.x = .5; e.z = .5;
    function piston(u) {
      let sum = 1, term = 1;
      for (let m = 1; m < 16; m++) { term *= -u * u / (4 * m * (m + 1)); sum += term; }
      return sum;
    }
    for (const diameter of [2, 12, 18, 30]) for (const sd of [undefined, Math.PI * (diameter * .0254 / 2) ** 2 * 10000 * .7]) {
      e.diameter = diameter;
      if (sd === undefined) delete e.sd; else e.sd = sd;
      const samples = RoomGeometry.sourceSamples(box), total = samples.reduce((sum, p) => sum + p.weight, 0);
      const radius = sd === undefined ? diameter * .0254 / 2 : Math.sqrt(sd / (10000 * Math.PI));
      for (const frequency of [15, 100, 200]) for (const theta of [0, Math.PI / 4, Math.PI / 2]) {
        const k = 2 * Math.PI * frequency / 343, u = k * radius * Math.sin(theta);
        const actual = samples.reduce((sum, p) => sum + p.weight * Math.cos(k * Math.sin(theta) * (RoomGeometry.local(box, p.point)[0] - e.x)), 0) / total;
        assert(near(actual, piston(u), 1e-7), 'quadrature imprécise pour ' + diameter + ' po à ' + frequency + ' Hz');
      }
    }
  });
  test('coffrets rigides : volume d’air, empilement et union des chevauchements', () => {
    const s = rigidScene(), box = s.boxes[0], volume = s.room.x * s.room.y * s.room.z;
    let mesh = NumericalAcoustics.grid(s.room, s.boxes);
    assert(near(mesh.occupiedVolume, .125, 1e-10) && near(mesh.airVolume, volume - .125, 1e-9), 'volume du coffret non retiré exactement');
    s.boxes.push({ ...box, z: .5 }); mesh = NumericalAcoustics.grid(s.room, s.boxes);
    assert(near(mesh.occupiedVolume, .25, 1e-10) && !mesh.overlap, 'contact des coffrets empilés compté comme une intersection');
    s.boxes[1] = { ...box, x: box.x + .25 }; mesh = NumericalAcoustics.grid(s.room, s.boxes);
    assert(near(mesh.occupiedVolume, .1875, 1e-10) && mesh.overlap, 'intersection soustraite deux fois');
  });
  test('coffrets rigides : flux nul des parois et réciprocité sur grille non uniforme', () => {
    const s = rigidScene(), mesh = NumericalAcoustics.grid(s.room, s.boxes);
    assert(mesh.edges[0].some((v, i, a) => i > 1 && Math.abs((v - a[i - 1]) - (a[i - 1] - a[i - 2])) > .01), 'raffinement local absent');
    mesh.cells.forEach((_, i) => {
      let constant = mesh.stiffness[i] * Math.sqrt(mesh.volumes[i]);
      for (let d = 0; d < 6; d++) {
        const other = mesh.neighbors[6 * i + d]; if (other < 0) continue;
        const reverse = d % 2 ? d - 1 : d + 1;
        assert(mesh.neighbors[6 * other + reverse] === i && near(mesh.weights[6 * i + d], mesh.weights[6 * other + reverse], 1e-10), 'couplage non réciproque');
        constant -= mesh.weights[6 * i + d] * Math.sqrt(mesh.volumes[other]);
      }
      assert(Math.abs(constant) < 1e-10, 'pression constante générant un flux aux parois');
    });
  });
  test('coffret tourné : masque solide et aucune liaison traversante', () => {
    const s = rigidScene(), box = s.boxes[0]; box.angle = 45;
    const mesh = NumericalAcoustics.grid(s.room, s.boxes);
    assert(mesh.volumeError < .15 && mesh.occupiedVolume > 0, 'volume tourné trop mal représenté');
    mesh.positions.forEach((point, i) => {
      assert(!RoomGeometry.containsPoint(box, point), 'cellule d’air dans le solide');
      for (let d = 0; d < 6; d++) {
        const other = mesh.neighbors[6 * i + d];
        assert(other < 0 || !RoomGeometry.crossesBox(box, point, mesh.positions[other]), 'transmission au travers du coffret');
      }
    });
    test('coupe verticale : intervalles dans un contour concave', () => {
      const room = RoomShape.normalize({ x: 4, y: 4, z: 2.4, q: 20, shape: 'polygon',
        vertices: [[0, 0], [4, 0], [4, 1], [1, 1], [1, 3], [4, 3], [4, 4], [0, 4]] });
      RoomShape.validate(room);
      assert(JSON.stringify(RoomShape.verticalIntervals(room, 2)) === '[[0,1],[3,4]]', 'coupe passant dans le retrait');
      assert(JSON.stringify(RoomShape.verticalIntervals(room, .5)) === '[[0,4]]', 'coupe continue incorrecte');
    });
    const center = RoomGeometry.world(box, .25, .25, .25);
    assert(RoomGeometry.crossesBox(box, [0, center[1], center[2]], [3, center[1], center[2]]), 'intersection du coffret tourné ignorée');
  });
  test('réponse scellée : amplitude Qtc à Fc et inversion', () => {
    const d = scene().boxes[0].driver;
    const a = Acoustics.response(d, d.fc);
    assert(near(Math.hypot(...a), d.q, 1e-12), 'amplitude à Fc incorrecte');
    d.invert = true;
    const b = Acoustics.response(d, d.fc);
    assert(near(a[0], -b[0], 1e-12) && near(a[1], -b[1], 1e-12), 'inversion incorrecte');
  });
  test('fréquences limites et validation', () => {
    const s = scene();
    for (const f of [15, 100, 200]) { s.frequency = f; Acoustics.validate(s); assert(ModalReference.calculate(s).values.length === 768, 'grille incorrecte'); }
    for (const f of [14, 201, 199.5]) {
      s.frequency = f; let rejected = false; try { Acoustics.validate(s); } catch (_) { rejected = true; }
      assert(rejected, 'fréquence invalide acceptée : ' + f);
    }
  });
  test('limite des caissons : 16 acceptés, duplication et 17 rejetés', () => {
    const s = rigidScene(), base = s.boxes[0];
    s.room = RoomShape.normalize({ x: 5, y: 5, z: 2.4, q: 20 });
    s.boxes = Array.from({ length: 15 }, (_, i) => ({ ...JSON.parse(JSON.stringify(base)), x: .25 + i % 5 * .8, y: .25 + Math.floor(i / 5) * .8 }));
    s.boxes = Assemblies.duplicate(s.boxes, 0, s.room);
    assert(s.boxes.length === 16, 'seizième caisson non dupliqué');
    Acoustics.validate(s);
    let duplicateError = false, validationError = false;
    try { Assemblies.duplicate(s.boxes, 0, s.room); } catch (e) { duplicateError = /16 subs/.test(e.message); }
    s.boxes.push(JSON.parse(JSON.stringify(s.boxes[0])));
    try { Acoustics.validate(s); } catch (e) { validationError = /0 à 16/.test(e.message); }
    assert(duplicateError && validationError, 'dix-septième caisson accepté');
  });
  test('modes : résonance axiale à 200 Hz incluse dans le calcul', () => {
    const s = scene(), point = { x: 1.715, y: 0, z: .25 };
    s.room = { x: 3.43, y: 2.17, z: 1.93, q: 100 }; s.frequency = 200;
    s.boxes[0].x = 0; s.boxes[0].driver.response = SubResponse.flat();
    const resonant = ModalReference.pressure(s, point);
    s.room.q = 2;
    const damped = ModalReference.pressure(s, point);
    assert(Math.hypot(resonant.re, resonant.im) > 5 * Math.hypot(damped.re, damped.im), 'mode axial (4,0,0) à 200 Hz absent');
  });
  test('pièce vide : projet valide, aucune carte acoustique inventée', () => {
    const s = scene(); s.boxes = [];
    Acoustics.validate(s);
    for (const calculate of [Acoustics.calculate, Acoustics.calculateVolume]) {
      let rejected = false; try { calculate(s); } catch (error) { rejected = /Ajoutez un subwoofer/.test(error.message); }
      assert(rejected, 'calcul sans source présenté comme une carte valide');
    }
  });
  test('micro : pression ponctuelle complexe cohérente avec le champ et les sources', () => {
    const s = scene(), map = ModalReference.calculate(s), a = { x: .5 * 4 / 32, y: .5 * 5 / 24, z: s.slice };
    const b = { x: 16.5 * 4 / 32, y: 12.5 * 5 / 24, z: s.slice };
    const pa = ModalReference.pressure(s, a), pb = ModalReference.pressure(s, b);
    assert(map.values[0] > -30 && map.values[12 * 32 + 16] > -30, 'points de comparaison écrêtés');
    assert(near(20 * Math.log10(Math.hypot(pa.re, pa.im) / Math.hypot(pb.re, pb.im)), map.values[0] - map.values[12 * 32 + 16], 1e-9), 'pression calculée depuis des couleurs normalisées');
    s.boxes.push(JSON.parse(JSON.stringify(s.boxes[0])));
    const twice = ModalReference.pressure(s, a);
    assert(near(twice.re, 2 * pa.re, 1e-10) && near(twice.im, 2 * pa.im, 1e-10), 'somme complexe des subs incorrecte');
    s.boxes[1].driver.invert = true;
    const cancelled = ModalReference.pressure(s, a);
    assert(Math.hypot(cancelled.re, cancelled.im) < 1e-12, 'polarité ignorée au microphone');
  });
  test('micro : recentrage dans un L et sous le toit sans déplacer une position valable', () => {
    const room = RoomShape.normalize({ x: 4, y: 5, z: 2.6, q: 20, shape: 'l', notchX: 2, notchY: 2, roof: 'gable', eaveZ: 1 });
    const m = { enabled: true, x: 3.5, y: 4.5, z: 2.4 };
    const placed = RoomShape.placeMicrophone(room, [], m);
    assert(placed.enabled && RoomShape.inside(room, placed.x, placed.y, placed.z) && placed.z < m.z, 'micro laissé dans le retrait ou au-dessus du toit');
    assert(JSON.stringify(RoomShape.placeMicrophone(room, [], placed)) === JSON.stringify(placed), 'position valable modifiée');
    const flat = RoomShape.placeMicrophone({ ...room, roof: 'flat' }, [], m);
    assert(flat.z === m.z, 'hauteur abaissée sans nécessité');
  });
  test('micro : emplacement libre malgré un centre occupé, les rotations et un passage étroit', () => {
    const room = RoomShape.normalize({ x: 4, y: 5, z: 2.6, q: 20 });
    const m = { enabled: true, x: 10, y: 10, z: 1.2 };
    const rotated = { x: 1.5, y: 2, z: 0, w: 1, d: 1, h: .5, angle: 45 };
    const placed = RoomShape.placeMicrophone(room, [rotated], m);
    assert(RoomShape.inside(room, placed.x, placed.y, placed.z) && Math.abs(placed.x - 2) + Math.abs(placed.y - 2.5) > Math.SQRT1_2, 'micro placé sur le caisson tourné');
    const narrow = RoomShape.normalize({ ...room, x: 2, y: 2 });
    const boxes = [{ ...rotated, x: 0, y: 0, w: .2, d: 2, angle: 0, arrayId: 1 }, { ...rotated, x: .201, y: 0, w: 1.799, d: 2, angle: 0, arrayId: 1 }];
    const inGap = RoomShape.placeMicrophone(narrow, boxes, m);
    assert(inGap.x > .2 && inGap.x < .201 && inGap.y > 0 && inGap.y < 2, 'passage libre manqué par la recherche');
  });
  test('micro : absence réelle de place signalée sans modifier les objets', () => {
    const room = RoomShape.normalize({ x: 2, y: 2, z: 2, q: 20 });
    const boxes = [{ x: 0, y: 0, z: 0, w: 1, d: 2, h: .5 }, { x: 1, y: 0, z: 0, w: 1, d: 2, h: .5 }];
    const m = { enabled: true, x: 1, y: 1, z: 1.2 }, before = JSON.stringify([boxes, m]);
    let failed = false;
    try { RoomShape.placeMicrophone(room, boxes, m); } catch (error) { failed = /aucun emplacement au sol libre/.test(error.message); }
    assert(failed && JSON.stringify([boxes, m]) === before, 'échec masqué ou objets déplacés');
  });
  test('micro : validation de la capsule, du retrait et du toit', () => {
    const s = scene(); s.room = RoomShape.normalize({ ...s.room, shape: 'l', notchX: 2, notchY: 2, roof: 'gable', eaveZ: 1.8 });
    for (const point of [{ x: 3, y: 4, z: 1 }, { x: .1, y: 1, z: 2.5 }, { x: -1, y: 1, z: 1 }]) {
      s.microphone = { ...point, enabled: true };
      let failed = false; try { Acoustics.validate(s); } catch (error) { failed = /Microphone/.test(error.message); }
      assert(failed, 'micro hors pièce accepté');
    }
    s.microphone = { enabled: false, x: 3, y: 4, z: 1 }; Acoustics.validate(s);
    s.microphone.enabled = 'on';
    let failed = false; try { Acoustics.validate(s); } catch (error) { failed = /Microphone/.test(error.message); }
    assert(failed, 'état micro invalide accepté');
  });
  test('réponse plate par défaut : gain, retard et polarité restent appliqués', () => {
    const d = scene().boxes[0].driver; d.response = SubResponse.flat();
    for (const f of [15, 35, 100, 200]) {
      const h = Acoustics.response(d, f);
      assert(near(h[0], 1, 1e-12) && near(h[1], 0, 1e-12), 'base non plate');
    }
    d.gain = 6; d.delay = 5; d.invert = true;
    const h = Acoustics.response(d, 50), scale = Math.pow(10, .3);
    assert(near(h[0], 0, 1e-12) && near(h[1], scale, 1e-12), 'gain, retard ou polarité ignorés');
  });
  test('courbe : interpolation logarithmique en dB et prolongement constant', () => {
    const d = scene().boxes[0].driver;
    d.response = { ...SubResponse.flat(), mode: 'curve', points: [{ frequency: 20, db: -12 }, { frequency: 80, db: 0 }] };
    for (const [f, db] of [[10, -12], [20, -12], [40, -6], [80, 0], [100, 0]]) {
      assert(near(20 * Math.log10(Math.hypot(...Acoustics.response(d, f))), db, 1e-10), 'interpolation incorrecte à ' + f);
    }
  });
  test('PEQ : gain central, largeur Q, phase et désactivation', () => {
    const d = scene().boxes[0].driver; d.response = SubResponse.flat();
    const filter = { frequency: 50, gain: 12, q: 1 }; d.response.filters.push(filter);
    assert(near(20 * Math.log10(Math.hypot(...Acoustics.response(d, 50))), 12, 1e-10), 'gain central PEQ incorrect');
    const broad = Acoustics.response(d, 30);
    assert(Math.abs(broad[1]) > .01, 'phase PEQ ignorée');
    filter.q = 10;
    assert(Math.hypot(...Acoustics.response(d, 30)) < Math.hypot(...broad), 'Q ne réduit pas la largeur');
    filter.gain = -12;
    assert(near(20 * Math.log10(Math.hypot(...Acoustics.response(d, 50))), -12, 1e-10), 'atténuation centrale incorrecte');
    d.response.eqEnabled = false;
    assert(near(Acoustics.response(d, 30)[0], 1, 1e-12) && Acoustics.response(d, 30)[1] === 0, 'PEQ désactivé encore appliqué');
  });
  test('crossovers : coupures, phase, pente 300 et passe-bande indépendant', () => {
    const d = scene().boxes[0].driver;
    const high = { frequency: 40, type: 'butterworth', slope: 6 }, low = { frequency: 80, type: 'butterworth', slope: 6 };
    d.response = { ...SubResponse.flat(), crossover: { mode: 'lowpass', high, low } };
    const h = frequency => SubResponse.evaluate(d, frequency), db = frequency => 20 * Math.log10(Math.hypot(...h(frequency)));
    assert(near(db(80), -10 * Math.log10(2), 1e-10) && near(h(80)[0], .5, 1e-12) && near(h(80)[1], -.5, 1e-12),
      'coupure ou phase Butterworth incorrecte');
    low.type = 'linkwitz-riley'; low.slope = 12;
    assert(near(db(80), -20 * Math.log10(2), 1e-10) && near(h(80)[0], 0, 1e-12) && near(h(80)[1], -.5, 1e-12),
      'coupure ou phase Linkwitz-Riley incorrecte');
    for (const [type, step, cutoff] of [['butterworth', 6, -10 * Math.log10(2)], ['linkwitz-riley', 12, -20 * Math.log10(2)]]) {
      for (let slope = step; slope <= 300; slope += step) {
        low.type = type; low.slope = slope;
        assert(near(db(80), cutoff, 1e-9) && h(10).every(Number.isFinite) && h(200).every(Number.isFinite),
          'coupure ou stabilité incorrecte : ' + type + ' ' + slope);
      }
    }
    for (const type of ['butterworth', 'linkwitz-riley']) {
      low.type = type; low.slope = 300; high.type = type; high.slope = 300;
      d.response.crossover.mode = 'lowpass';
      assert(near(db(160), -1000 * Math.log10(2), .01), 'pente passe-bas 300 incorrecte');
      d.response.crossover.mode = 'highpass';
      assert(near(db(20), -1000 * Math.log10(2), .01), 'pente passe-haut 300 incorrecte');
    }
    high.type = 'butterworth'; high.slope = 12; low.type = 'linkwitz-riley'; low.slope = 24;
    d.response.crossover.mode = 'bandpass';
    const band = h(60);
    d.response.crossover.mode = 'highpass'; const hp = h(60);
    d.response.crossover.mode = 'lowpass'; const lp = h(60);
    assert(near(band[0], hp[0] * lp[0] - hp[1] * lp[1], 1e-12)
      && near(band[1], hp[0] * lp[1] + hp[1] * lp[0], 1e-12), 'passe-bande ou phase non composé');
    d.response.crossover.mode = 'bandpass'; d.response.eqEnabled = false;
    assert(near(h(60)[0], band[0], 1e-12) && near(h(60)[1], band[1], 1e-12), 'désactivation PEQ retirant le crossover');
    assert(SubResponse.evaluate(d, 60, false)[0] === 1, 'courbe de base incluant le crossover');
    for (const invalid of [
      { ...d.response.crossover, mode: 'bandpass', high: { ...high, frequency: 100 } },
      { ...d.response.crossover, low: { ...low, slope: 18 } },
      { ...d.response.crossover, high: { ...high, frequency: 201 } }
    ]) {
      let failed = false; try { SubResponse.validate({ ...d.response, crossover: invalid }); } catch (error) { failed = true; }
      assert(failed, 'crossover invalide accepté');
    }
  });
  test('CSV : entête, colonnes inversées, décimales et tri', () => {
    const expected = [{ frequency: 15, db: -3.5 }, { frequency: 100, db: 0 }];
    for (const text of ['Frequency (Hz),dB\n100,0\n15,-3.5', '\uFEFF"dB";"Fréquence (Hz)"\r\n0;100\r\n-3,5;15\r\n', 'Hz\tdB\n15\t-3.5\n100\t0']) {
      assert(JSON.stringify(SubResponse.parseCsv(text)) === JSON.stringify(expected), 'CSV valide rejeté ou mal interprété');
    }
    for (const text of ['15,-3\n100,0', 'Hz,dB\n15,-3\n15,0', 'Hz,dB\n15,\n100,0', 'Hz,dB\n15,NaN\n100,0', 'Hz,dB\n0,-3\n100,0', 'Hz,dB\n15,-3\n100,0,1']) {
      let failed = false; try { SubResponse.parseCsv(text); } catch (_) { failed = true; }
      assert(failed, 'CSV invalide accepté : ' + text);
    }
  });
  test('réponse : validation des projets et influence sur plusieurs subs', () => {
    const s = scene(); s.boxes[0].driver.response = SubResponse.flat();
    const second = JSON.parse(JSON.stringify(s.boxes[0])); second.x = 0; s.boxes.push(second);
    const before = ModalReference.calculate(s).values;
    second.driver.response = { ...SubResponse.flat(), mode: 'curve', points: [{ frequency: 15, db: -12 }, { frequency: 100, db: -12 }] };
    assert(ModalReference.calculate(s).values.some((v, i) => Math.abs(v - before[i]) > 1), 'courbe sans effet dans la pièce');
    second.driver.response.filters = [{ frequency: 50, gain: 0, q: 0 }];
    let failed = false; try { Acoustics.validate(s); } catch (_) { failed = true; }
    assert(failed, 'Q invalide accepté dans un projet');
  });
  test('symétrie latérale et normalisation', () => {
    const map = ModalReference.calculate(scene());
    for (let j = 0; j < map.ny; j++) for (let i = 0; i < map.nx; i++)
      assert(near(map.values[j * map.nx + i], map.values[j * map.nx + map.nx - 1 - i], 1e-8), 'symétrie incorrecte');
    assert(near(Math.max(...map.values), 0, 1e-10), 'maximum non normalisé');
    assert(Math.min(...map.values) >= -60, 'limite des données non respectée');
  });
  test('volume : champ calculé en hauteur et normalisation globale', () => {
    const s = scene(); s.frequency = 80;
    const map = ModalReference.calculateVolume(s), layerSize = map.nx * map.ny;
    assert(map.nz > 1 && map.values.length === layerSize * map.nz && map.values.every(Number.isFinite), 'volume incomplet');
    assert(map.heights[0] > 0 && map.heights[map.nz - 1] < s.room.z, 'centres des cellules hors pièce');
    assert(near(map.heights[0], s.room.z / map.nz / 2, 1e-12) && near(map.heights[map.nz - 1], s.room.z - s.room.z / map.nz / 2, 1e-12), 'volume non couvert du sol au plafond');
    const maxima = map.heights.map((_, k) => Math.max(...map.values.slice(k * layerSize, (k + 1) * layerSize)));
    assert(near(Math.max(...map.values), 0, 1e-12) && maxima.some(v => v < -.5), 'normalisation indépendante par couche au lieu du volume');
    assert(map.values.slice(0, layerSize).some((v, i) => Math.abs(v - map.values[5 * layerSize + i]) > 1), 'une seule coupe répétée en hauteur');
    s.slice = 2.4;
    assert(ModalReference.calculateVolume(s).values.every((v, i) => near(v, map.values[i], 1e-12)), 'volume dépendant de la hauteur de coupe');
  });
  test('volume : limites de fréquence et symétrie spatiale', () => {
    const s = scene();
    for (const frequency of [15, 100, 200]) {
      s.frequency = frequency; const map = ModalReference.calculateVolume(s);
      assert(map.values.every(v => Number.isFinite(v) && v >= -60 && v <= 0), 'niveau volumique invalide');
      for (let k = 0; k < map.nz; k++) for (let j = 0; j < map.ny; j++) for (let i = 0; i < map.nx; i++)
        assert(near(map.values[(k * map.ny + j) * map.nx + i], map.values[(k * map.ny + j) * map.nx + map.nx - 1 - i], 1e-8), 'symétrie volumique incorrecte');
    }
  });
  test('annulation de deux sources opposées', () => {
    const s = scene(), second = JSON.parse(JSON.stringify(s.boxes[0]));
    second.driver.invert = true; s.boxes.push(second);
    let rejected = false; try { ModalReference.calculate(s); } catch (error) { rejected = /Champ nul/.test(error.message); }
    assert(rejected, 'annulation non signalée');
    rejected = false; try { ModalReference.calculateVolume(s); } catch (error) { rejected = /Champ nul/.test(error.message); }
    assert(rejected, 'annulation volumique non signalée');
  });
  test('le retard modifie les interférences de sources distinctes', () => {
    const s = scene(), second = JSON.parse(JSON.stringify(s.boxes[0]));
    second.x = 0; s.boxes.push(second);
    const original = ModalReference.calculate(s).values;
    second.driver.delay = 10;
    const delayed = ModalReference.calculate(s).values;
    assert(original.some((v, i) => Math.abs(v - delayed[i]) > 1), 'aucune variation de la carte');
  });
  test('caisson et source hors limites rejetés', () => {
    const s = scene(); s.boxes[0].x = 4;
    let rejected = false; try { Acoustics.validate(s); } catch (_) { rejected = true; }
    assert(rejected, 'caisson hors pièce accepté');
    s.boxes[0].x = 0; s.boxes[0].driver.z = .6; rejected = false;
    try { Acoustics.validate(s); } catch (_) { rejected = true; }
    assert(rejected, 'source hors face acceptée');
  });
  test('calcul aux dimensions maximales de pièce', () => {
    const s = scene(); s.room.x = 15; s.room.y = 15; s.room.z = 8; s.frequency = 200;
    const map = ModalReference.calculateVolume(s);
    assert(map.modes > 0 && map.values.every(Number.isFinite), 'résultat incomplet ou non fini');
  });
  test('disques : diamètres extrêmes, bords, chevauchements et minimum', () => {
    const s = scene(), b = s.boxes[0];
    b.w = 1; b.h = 1; b.y = .3;
    b.emitters = [{ face: 'front', x: .5, z: .5, diameter: 30 }];
    Acoustics.validate(s);
    b.emitters = [{ face: 'front', x: .0254, z: .0254, diameter: 2 }];
    Acoustics.validate(s);
    function rejects(change) {
      const next = JSON.parse(JSON.stringify(s)); change(next.boxes[0]);
      let failed = false; try { Acoustics.validate(next); } catch (_) { failed = true; }
      assert(failed, 'configuration invalide acceptée');
    }
    rejects(box => { box.emitters[0].x = .025; });
    rejects(box => { box.emitters[0].diameter = 31; });
    rejects(box => { box.emitters = []; });
    rejects(box => { box.emitters.push({ face: 'front', x: .05, z: .0254, diameter: 2 }); });
    b.emitters.push({ face: 'front', x: .0762, z: .0254, diameter: 2 });
    Acoustics.validate(s);
    b.emitters.push({ face: 'back', x: .0254, z: .0254, diameter: 2 });
    Acoustics.validate(s);
  });
  test('rotation : coordonnées des sources et limites du caisson', () => {
    const s = scene(), b = s.boxes[0];
    b.y = .5; b.d = .8; b.angle = 90;
    b.emitters = [{ face: 'front', x: .25, z: .25, diameter: 12 }];
    Acoustics.validate(s);
    const point = RoomGeometry.facePoint(b, 'front', .25, .25);
    assert(near(point[0], b.x + b.w / 2 + b.d / 2, 1e-12) && near(point[1], b.y + b.d / 2, 1e-12), 'la source ne suit pas la rotation');
    b.x = 0;
    let failed = false; try { Acoustics.validate(s); } catch (_) { failed = true; }
    assert(failed, 'rotation traversant le mur acceptée');
    RoomGeometry.clampPosition(b, s.room); Acoustics.validate(s);
    for (const face of RoomGeometry.faces) for (const p of RoomGeometry.faceCorners(b, face))
      assert(p[0] >= -1e-10 && p[0] <= s.room.x + 1e-10 && p[1] >= -1e-10 && p[1] <= s.room.y + 1e-10, 'coin hors pièce après repositionnement');
  });
  test('basculement : transformation rigide des six faces et retour après quatre tours', () => {
    const room = RoomShape.normalize({ x: 10, y: 10, z: 8, q: 20 }), base = rigidScene().boxes[0], angle = 37;
    const ux = Math.cos(angle * Math.PI / 180), uy = Math.sin(angle * Math.PI / 180);
    const roll = ([x, y, z]) => {
      const u = ux * x + uy * y, v = -uy * x + ux * y;
      return [ux * z - uy * v, uy * z + ux * v, -u];
    };
    const close = (a, b) => a.every((v, i) => near(v, b[i], 1e-9));
    const center = b => RoomGeometry.world(b, b.w / 2, b.d / 2, b.h / 2);
    const difference = (a, b) => a.map((v, i) => v - b[i]);
    for (const delta of [0, 90, 180, -90]) {
      const make = (x, y, z, yaw) => ({ ...JSON.parse(JSON.stringify(base)), w: .8, d: .6, h: 1,
        x, y, z, angle: yaw, arrayId: 5, emitters: RoomGeometry.faces.map(face => ({ face, x: .16, z: .19, diameter: 2, sd: 10 })) });
      const boxes = [make(4, 4, 3, angle), make(5, 4, 3.5, ((angle + delta + 180) % 360 + 360) % 360 - 180)];
      const original = JSON.stringify(boxes), tipped = Assemblies.tip(boxes, 0, room);
      Acoustics.validate({ version: 2, room, frequency: 50, slice: 1.2, boxes: tipped });
      assert(JSON.stringify(boxes) === original, 'basculement modifiant les originaux');
      assert(close(difference(center(tipped[1]), center(tipped[0])), roll(difference(center(boxes[1]), center(boxes[0])))), 'géométrie de l’array déformée à ' + delta + '°');
      for (let i = 0; i < boxes.length; i++) {
        const before = boxes[i], after = tipped[i];
        assert(after.arrayId === 5 && JSON.stringify(after.driver) === JSON.stringify(before.driver), 'réponse ou array perdu');
        before.emitters.forEach((e, j) => {
          const next = after.emitters[j], oldPoint = RoomGeometry.facePoint(before, e.face, e.x, e.z), newPoint = RoomGeometry.facePoint(after, next.face, next.x, next.z);
          assert(close(difference(newPoint, center(after)), roll(difference(oldPoint, center(before))))
            && close(RoomGeometry.faceNormal(after, next.face), roll(RoomGeometry.faceNormal(before, e.face)))
            && next.diameter === e.diameter && next.sd === e.sd, 'haut-parleur déplacé ou face incorrecte : ' + delta + '° ' + e.face);
        });
      }
      let turned = tipped;
      for (let n = 0; n < 3; n++) turned = Assemblies.tip(turned, 0, room);
      boxes.forEach((b, i) => {
        for (const key of ['w', 'd', 'h', 'x', 'y', 'z', 'angle']) assert(near(turned[i][key], b[key], 1e-8), 'retour incomplet : ' + key);
        b.emitters.forEach((e, j) => {
          const next = turned[i].emitters[j];
          assert(next.face === e.face && near(next.x, e.x, 1e-9) && near(next.z, e.z, 1e-9), 'haut-parleur non restauré');
        });
      });
    }
  });
  test('basculement : ajustement aux limites et refus sans mutation', () => {
    const room = RoomShape.normalize({ x: 4, y: 4, z: 2.6, q: 20 });
    const b = { ...rigidScene().boxes[0], w: .8, d: .5, h: 1.2, x: 0, y: 0, z: 0, angle: 0,
      emitters: [{ face: 'front', x: .25, z: .25, diameter: 2 }] };
    const wall = Assemblies.tip([b], 0, room)[0];
    assert(RoomShape.containsBox(room, wall) && near(wall.x, 0, 1e-9) && near(wall.z, .2, 1e-9), 'ajustement au mur ou conservation de hauteur incorrects');
    const floor = Assemblies.tip([{ ...b, h: .5 }], 0, room)[0];
    assert(RoomShape.containsBox(room, floor) && near(floor.z, 0, 1e-9), 'ajustement au sol absent');
    const elevated = { ...b, w: 1.2, h: .8, x: 1, y: 1, z: 1.8 };
    const ceiling = Assemblies.tip([elevated], 0, room)[0];
    assert(RoomShape.containsBox(room, ceiling) && near(ceiling.z + ceiling.h, room.z, 1e-8), 'ajustement au plafond absent');
    const roof = RoomShape.normalize({ ...room, roof: 'gable', eaveZ: 1.5 });
    const pitched = Assemblies.tip([{ ...b, w: 1.2, h: .8, x: 0, y: .5, z: .6 }], 0, roof)[0];
    assert(RoomShape.containsBox(roof, pitched), 'ajustement au toit incliné absent');
    const reject = (boxes, targetRoom, message) => {
      const before = JSON.stringify(boxes); let error;
      try { Assemblies.tip(boxes, 0, targetRoom); } catch (caught) { error = caught; }
      assert(error && message.test(error.message) && JSON.stringify(boxes) === before, 'échec non explicite ou modification partielle');
    };
    reject([{ ...b, locked: true }], room, /verrouillé/);
    reject([{ ...b, arrayId: 3 }, { ...b, x: 1, angle: 23, arrayId: 3 }], room, /parallèles ou perpendiculaires/);
    reject([{ ...b, w: 2.8, h: .5 }], room, /ne tient pas/);
  });
  test('surfaces émissives : six faces, aire, rotation et sources multiples', () => {
    const s = scene(), b = s.boxes[0]; b.y = .6;
    b.emitters = [{ face: 'front', x: .25, z: .25, diameter: 12 }];
    const original = ModalReference.calculate(s).values;
    const samples = RoomGeometry.sourceSamples(b);
    assert(near(samples.reduce((sum, p) => sum + p.weight, 0), 1, 1e-12), 'aire de référence incorrecte');
    assert(samples.every(p => near(p.point[1], b.y, 1e-12)), 'échantillons hors de la surface');
    b.angle = 90;
    const rotated = ModalReference.calculate(s).values;
    assert(original.some((v, i) => Math.abs(v - rotated[i]) > .1), 'rotation sans effet acoustique');
    b.emitters.push({ face: 'back', x: .25, z: .25, diameter: 6 });
    const multiple = ModalReference.calculate(s).values;
    assert(rotated.some((v, i) => Math.abs(v - multiple[i]) > .1), 'deuxième disque ignoré');
    for (const face of RoomGeometry.faces) {
      b.emitters = [{ face, x: .25, z: .25, diameter: 2 }]; Acoustics.validate(s);
      const center = RoomGeometry.facePoint(b, face, .25, .25);
      assert(center.every(Number.isFinite) && ModalReference.calculate(s).values.every(Number.isFinite), 'face non calculée');
    }
  });
  test('pièce en L : retrait, caisson tourné traversant le coin et toit à deux pans', () => {
    const room = RoomShape.normalize({ x: 4, y: 4, z: 3, q: 20, shape: 'l', notchX: 2, notchY: 2, roof: 'gable', eaveZ: 1.5 });
    RoomShape.validate(room);
    assert(RoomShape.polygon(room).length === 6 && !RoomShape.inside(room, 3, 3, .1), 'retrait du L absent');
    const b = { ...scene().boxes[0], w: 2, d: .4, x: .95, y: 1.75, angle: -45 };
    assert(RoomShape.footprint(b).every(p => RoomShape.inside({ ...room, roof: 'flat' }, ...p)), 'cas de franchissement mal construit');
    assert(!RoomShape.containsBox({ ...room, roof: 'flat' }, b), 'caisson traversant le coin rentrant accepté');
    assert(near(RoomShape.ceiling(room, 0), 1.5, 1e-12) && RoomShape.ceiling(room, 2) === 3, 'pentes du toit incorrectes');
    const small = { ...scene().boxes[0], x: 0, y: 0, z: 1.1 };
    assert(!RoomShape.containsBox(room, small), 'caisson traversant le pan du toit accepté');
    small.x = 1.75;
    assert(RoomShape.containsBox(room, small), 'caisson sous le faîtage rejeté');
  });
  test('contour : murs indépendants, creux du L, coins obliques et origine', () => {
    const r = RoomShape.normalize(scene().room);
    const wall = RoomShape.moveBoundary(r, 1, [1, 2], false);
    assert(wall.room.shape === 'rectangle' && wall.room.x === 5 && wall.room.y === 5, 'mur déplacé tangentiellement ou côté opposé modifié');
    const left = RoomShape.moveBoundary(r, 3, [-1, 0], false);
    assert(left.offset[0] === -1 && left.room.x === 5, 'agrandissement vers les coordonnées négatives impossible');
    const l = RoomShape.preset(r, 'l'), inner = RoomShape.moveBoundary(l, 3, [-.4, 0], false);
    assert(near(inner.room.notchX, l.notchX + .4, 1e-10) && inner.room.x === l.x && inner.room.y === l.y, 'creux du L redimensionnant toute la pièce');
    const angled = RoomShape.moveBoundary(r, 2, [-.7, -.4], true).room;
    assert(angled.shape === 'polygon' && JSON.stringify(angled.vertices.slice(0, 2)) === '[[0,0],[4,0]]'
      && angled.vertices[3][0] === 0 && angled.vertices[3][1] === 5, 'un coin entraînant les autres');
    const scaled = RoomShape.resize(angled, 8, 10);
    assert(near(scaled.vertices[2][0], 6.6, 1e-10) && near(scaled.vertices[2][1], 9.2, 1e-10), 'cotes hors tout désynchronisées du contour');
    for (const vertices of [[[0, 0], [4, 5], [0, 5], [4, 0]], [[0, 0], [4, 0], [2, 0], [4, 5], [0, 5]],
      [[0, 0], [4, 0], [4, 5], [0, 5], [0, 0]], [[0, 0], [NaN, 0], [4, 5], [0, 5]]]) {
      let failed = false; try { RoomShape.fromPolygon(r, vertices); } catch (_) { failed = true; }
      assert(failed, 'croisement, chevauchement, fermeture dupliquée ou coordonnée invalide accepté');
    }
  });
  test('contour : séparation des murs droits, obliques, rentrants et de fermeture', () => {
    const r = RoomShape.normalize(scene().room);
    const surface = room => RoomShape.triangles(room).reduce((sum, [a, b, c]) =>
      sum + Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2, 0);
    for (const room of [r, RoomShape.preset(r, 'l'), RoomShape.preset(r, 'v'), RoomShape.moveBoundary(r, 2, [-.7, -.4], true).room,
      { ...r, shape: 'polygon', vertices: RoomShape.polygon(r).slice().reverse() }]) {
      const points = RoomShape.polygon(room), before = JSON.stringify(room);
      for (const index of [0, 2, points.length - 1]) {
        const next = RoomShape.splitEdge(room, index, .25), inserted = next.vertices[index + 1], a = points[index], b = points[(index + 1) % points.length];
        RoomShape.validate(next);
        assert(next.vertices.length === points.length + 1 && inserted.every((v, axis) => near(v, a[axis] + (b[axis] - a[axis]) * .25, 1e-10)), 'point non placé sur le mur cliqué');
        assert(JSON.stringify(next.vertices.filter((_, i) => i !== index + 1)) === JSON.stringify(points), 'autres coins déplacés');
        assert(next.x === room.x && next.y === room.y && next.z === room.z && next.roof === room.roof
          && near(surface(next), surface(room), 1e-9) && JSON.stringify(room) === before, 'surface, dimensions, toit ou original modifiés');
      }
    }
  });
  test('contour : séparation refusée près des coins et au-delà de 32 coins', () => {
    const r = RoomShape.normalize(scene().room), dense = { ...r, shape: 'polygon', vertices: Array.from({ length: 32 }, (_, i) => {
      const t = i % 8 / 8;
      return [[r.x * t, 0], [r.x, r.y * t], [r.x * (1 - t), r.y], [0, r.y * (1 - t)]][Math.floor(i / 8)];
    }) };
    RoomShape.validate(dense);
    for (const [room, index, fraction, message] of [[r, 0, 0, /entre deux coins/], [r, 0, .01, /100 mm/], [dense, 0, .5, /32 coins/]]) {
      const before = JSON.stringify(room); let rejected = false;
      try { RoomShape.splitEdge(room, index, fraction); } catch (e) { rejected = message.test(e.message); }
      assert(rejected && JSON.stringify(room) === before, 'séparation invalide acceptée ou contour original modifié');
    }
  });
  test('polygone concave : empreinte complète, découpage exact et micro intérieur', () => {
    const r = RoomShape.preset(RoomShape.normalize({ ...scene().room, shape: 'l', notchX: 2, notchY: 2 }), 'polygon');
    const b = { ...scene().boxes[0], w: 2, d: .4, x: .95, y: 2.75, angle: -45 };
    assert(RoomShape.footprint(b).every(p => RoomShape.inside(r, ...p)) && !RoomShape.containsBox(r, b), 'côtés traversant le coin rentrant acceptés');
    const v = RoomShape.preset(RoomShape.normalize({ ...scene().room, x: 4, y: 4 }), 'v');
    const patches = RoomShape.patches(v, 0, 0, 4, 4, 0);
    const area = patches.reduce((sum, p) => sum + Math.abs(p.reduce((a, b, i) => { const c = p[(i + 1) % p.length]; return a + b[0] * c[1] - b[1] * c[0]; }, 0)) / 2, 0);
    assert(near(area, 5.4, 1e-9) && !RoomShape.inside(v, 2, 3), 'encoche en V peinte comme un rectangle');
    const mic = RoomShape.placeMicrophone(v, [], { enabled: true, x: 2, y: 3, z: 1.1 });
    assert(RoomShape.inside(v, mic.x, mic.y, mic.z), 'centre du rectangle utilisé hors du V');
    const roof = { ...v, roof: 'gable', eaveZ: 1.5 };
    assert(RoomShape.ridge(roof).every(edge => edge.every(p => RoomShape.inside(roof, ...p))), 'faîtage traversant le vide');
  });
  test('polygone : recentrage des arrays et espacement limité au premier mur', () => {
    const v = RoomShape.preset(RoomShape.normalize(scene().room), 'v');
    const first = { ...scene().boxes[0], w: .3, d: .3, h: .3, x: 0, y: 0, angle: 0, arrayId: 7 };
    const boxes = [first, { ...first, x: .3 }], before = JSON.stringify(boxes), placed = Assemblies.relocate(boxes, v).boxes;
    assert(placed.every(b => b.arrayId === 7 && RoomShape.containsBox(v, b)) && near(placed[1].x - placed[0].x, .3, 1e-9)
      && JSON.stringify(boxes) === before, 'array détaché, déformé ou hors du V');
    const room = RoomShape.fromPolygon(v, [[0, 0], [6, 0], [6, 4], [4, 4], [4, 1], [3.5, 1], [3.5, 4], [2.5, 4], [2.5, 1], [2, 1], [2, 4], [0, 4]]).room;
    const array = [{ ...first, x: 2.7, y: 2 }, { ...first, x: 3, y: 2 }];
    const spacing = Assemblies.spacing(array, 0, room, 'x');
    const far = [{ ...array[0], x: 1.2 }, { ...array[1], x: 4.5 }];
    const crossing = [{ ...array[0], x: 2.2 }, { ...array[1], x: 3.5 }];
    assert(spacing && near(spacing.max, .4, 1e-7) && spacing.at(spacing.max).every(b => RoomShape.containsBox(room, b))
      && far.every(b => RoomShape.containsBox(room, b)) && crossing.some(b => !RoomShape.containsBox(room, b)), 'curseur sautant un mur pour atteindre une autre branche');
  });
  test('arrays : duplication profonde, contacts et assemblage solidaire', () => {
    const room = RoomShape.normalize(scene().room), b = { ...scene().boxes[0], x: .3, y: .2, angle: 90 };
    let boxes = Assemblies.duplicate([b], 0, room);
    assert(Assemblies.contact(...boxes) && near(boxes[1].y, .7, 1e-12), 'copie non adjacente suivant sa rotation');
    boxes[1].driver.gain = -6;
    assert(boxes[0].driver.gain === 0, 'données de la copie partagées');
    boxes = Assemblies.attach(boxes, 0);
    assert(boxes[0].arrayId === boxes[1].arrayId, 'array absent');
    const moved = Assemblies.place(boxes, 0, { ...boxes[0], x: 1, z: .5, angle: 0 }, room);
    assert(near(moved[1].x - moved[0].x, .5, 1e-12) && near(moved[1].y, moved[0].y, 1e-12) && moved[1].z === .5, 'transformation non rigide');
    const stacked = { ...moved[0], z: 1 };
    assert(Assemblies.contact(moved[0], stacked) && !Assemblies.contact(moved[0], { ...moved[0] }), 'contact vertical ou chevauchement mal détecté');
    assert(Assemblies.detach(boxes, 0).every(box => box.arrayId === undefined), 'dernier membre resté dans un array');
  });
  test('entreposage : validation indépendante de la pièce et limite distincte', () => {
    const s = rigidScene(), box = JSON.parse(JSON.stringify(s.boxes[0]));
    s.room = RoomShape.normalize({ x: 2, y: 2, z: 1.8, q: 20 }); s.boxes = [];
    box.x = 2.5;
    s.storage = Array.from({ length: 20 }, () => [JSON.parse(JSON.stringify(box))]);
    Acoustics.validate(s);
    for (const storage of [null, {}, [[]], [[box, { ...box, arrayId: 2 }]], [[{ ...box, x: NaN }]]]) {
      s.storage = storage;
      let rejected = false; try { Acoustics.validate(s); } catch (error) { rejected = true; }
      assert(rejected, 'données entreposées invalides acceptées');
    }
  });
  test('entreposage : retour au sol, array intact, conflits et espace insuffisant', () => {
    const s = rigidScene(), base = s.boxes[0];
    s.room = RoomShape.normalize({ x: 4, y: 4, z: 2.4, q: 20 });
    const active = [{ ...JSON.parse(JSON.stringify(base)), x: .2, y: .2, arrayId: 1 }];
    const group = [{ ...JSON.parse(JSON.stringify(base)), x: 2, y: 2, z: .5, arrayId: 1 },
      { ...JSON.parse(JSON.stringify(base)), x: 2, y: 2, z: 1, arrayId: 1 }];
    const before = JSON.stringify([active, group]), result = Assemblies.restore(active, group, s.room), placed = result.slice(1);
    assert(placed.length === 2 && placed[0].arrayId === placed[1].arrayId && placed[0].arrayId !== active[0].arrayId
      && near(placed[0].z, 0, 1e-10) && near(placed[1].z, .5, 1e-10)
      && !placed.some(b => Assemblies.collides(b, active[0])) && JSON.stringify([active, group]) === before,
    'retour de l’array invalide ou modification des originaux');
    Acoustics.validate({ ...s, boxes: result });
    const full = [{ ...base, w: 2, d: 2, h: 1, x: 0, y: 0, z: 0 }], smallRoom = RoomShape.normalize({ x: 2, y: 2, z: 2.4, q: 20 });
    let noSpace = false, limit = false;
    try { Assemblies.restore(full, [base], smallRoom); } catch (e) { noSpace = /Aucun emplacement libre/.test(e.message); }
    try { Assemblies.restore(Array(15).fill(base), group, s.room); } catch (e) { limit = /maximum 16/.test(e.message); }
    assert(noSpace && limit, 'absence de place ou limite ignorée');
  });
  test('arrays : contraintes communes, toit, verrouillage et absence de traversée du L', () => {
    const room = RoomShape.normalize({ x: 4, y: 4, z: 3, q: 20, shape: 'l', notchX: 2, notchY: 2, roof: 'flat' });
    const b = { ...scene().boxes[0], x: 2.75, y: .75, angle: 0 };
    const stopped = Assemblies.place([b], 0, { ...b, x: .75, y: 2.75 }, room, true)[0];
    assert(stopped.x > .75 && stopped.y < 2.75 && RoomShape.containsBox(room, stopped), 'traversée du coin interdit');
    let boxes = Assemblies.attach(Assemblies.duplicate([{ ...b, x: .3, y: .2 }], 0, room), 0);
    const moved = Assemblies.place(boxes, 0, { ...boxes[0], x: 10, z: 10 }, room, true);
    assert(moved.every(box => RoomShape.containsBox(room, box)) && near(moved[1].x - moved[0].x, .5, 1e-8), 'array coupé ou sorti de la pièce');
    boxes[1].locked = true;
    let rejected = false; try { Assemblies.place(boxes, 0, { ...boxes[0], x: 1 }, room); } catch (_) { rejected = true; }
    assert(rejected, 'membre verrouillé déplacé');
    boxes = [{ ...b, x: .3, y: .2, arrayId: 1 }, { ...b, x: .3, y: .2, z: .5, arrayId: 1 }];
    const roof = { ...room, shape: 'rectangle', roof: 'gable', eaveZ: 1.5 };
    const raised = Assemblies.place(boxes, 0, { ...boxes[0], z: 5 }, roof, true);
    assert(raised.every(box => RoomShape.containsBox(roof, box)) && near(raised[1].z - raised[0].z, .5, 1e-8), 'array traversant le toit');
  });
  test('déplacement : projection au mur le plus proche et glissement sans retour au départ', () => {
    const r = RoomShape.normalize(scene().room), b = { ...scene().boxes[0], x: 0, y: 1, w: .8, d: .4, angle: 0 };
    const moved = Assemblies.place([b], 0, { ...b, x: -4, y: 4 }, r, true)[0];
    assert(near(moved.x, 0, 1e-9) && near(moved.y, 4, 1e-9) && RoomShape.containsBox(r, moved), 'glissement extérieur ramené au point de départ');
    const corner = Assemblies.place([b], 0, { ...b, x: 10, y: 10 }, r, true)[0];
    assert(near(corner.x, 3.2, 1e-9) && near(corner.y, 4.6, 1e-9), 'position la plus proche du pointeur non atteinte');
    const polygon = RoomShape.fromPolygon(r, [[0, 0], [4, 0], [3, 5], [0, 5]]).room;
    const diagonal = Assemblies.place([{ ...b, x: 2, y: 2 }], 0, { ...b, x: 10, y: 3 }, polygon, true)[0];
    assert(RoomShape.containsBox(polygon, diagonal) && near(diagonal.x + .2 * diagonal.y, 3.12, 1e-8), 'mur oblique ignoré');
  });
  test('rotation : dégagement automatique, contact réversible et métadonnées conservées', () => {
    const r = RoomShape.normalize(scene().room), b = { ...scene().boxes[0], x: 0, y: 1, w: .8, d: .4, angle: 0 };
    const original = JSON.stringify(b), rotate = Assemblies.rotation([b], 0, r);
    for (const angle of [15, 45, 90, 135, 180, -165, -45, 0]) {
      const current = [{ ...b, driver: { ...b.driver, gain: -3 } }], placed = rotate(angle, current)[0];
      assert(RoomShape.containsBox(r, placed) && near(Math.min(...RoomShape.footprint(placed).map(p => p[0])), 0, 1e-9), 'rotation ne restant pas au contact du mur');
      assert(near(placed.y, b.y, 1e-9) && placed.z === b.z && placed.driver.gain === -3, 'dérive tangentielle, hauteur ou réponse modifiée');
      if (!angle) assert(near(placed.x, b.x, 1e-9), 'retour perpendiculaire ne recollant pas au mur');
    }
    const atCorner = Assemblies.rotation([{ ...b, y: 0 }], 0, r)(45)[0], points = RoomShape.footprint(atCorner);
    assert(RoomShape.containsBox(r, atCorner) && near(Math.min(...points.map(p => p[0])), 0, 1e-9)
      && near(Math.min(...points.map(p => p[1])), 0, 1e-9) && JSON.stringify(b) === original, 'coin non compensé ou source modifiée');
  });
  test('rotation : array rigide, mur oblique, toit et échec explicite sans place', () => {
    const r = RoomShape.normalize(scene().room), b = { ...scene().boxes[0], x: 0, y: 1, angle: 0, arrayId: 7 };
    const boxes = [b, { ...b, y: 1.5 }], rotate = Assemblies.rotation(boxes, 0, r), placed = rotate(45);
    assert(placed.every(p => p.arrayId === 7 && RoomShape.containsBox(r, p))
      && near(Math.hypot(placed[1].x - placed[0].x, placed[1].y - placed[0].y), .5, 1e-9), 'array détaché ou déformé');
    const polygon = RoomShape.fromPolygon(r, [[0, 0], [4, 0], [3, 5], [0, 5]]).room;
    const against = { ...b, x: 3.4, y: 0 };
    const turned = Assemblies.rotation([against], 0, polygon)(30)[0];
    assert(RoomShape.containsBox(polygon, turned), 'mur oblique non compensé');
    const l = { ...r, shape: 'l', notchX: 2, notchY: 2 }, inner = { ...b, x: 1.5, y: 3.5 }, inRecess = Assemblies.rotation([inner], 0, l);
    assert(near(Math.max(...RoomShape.footprint(inRecess(45)[0]).map(p => p[0])), 2, 1e-9)
      && near(inRecess(0)[0].x, inner.x, 1e-9), 'contact du creux du L perdu');
    const roof = { ...r, roof: 'gable', eaveZ: 1, z: 2 }, high = { ...b, x: 1.5, z: 1.25 };
    const belowRoof = Assemblies.rotation([high], 0, roof)(45)[0];
    assert(RoomShape.containsBox(roof, belowRoof) && belowRoof.z === high.z, 'compensation traversant le toit ou changeant la hauteur');
    const large = { ...b, w: 2.8, d: 2.8, x: 0, y: 0 }, small = { ...r, x: 3, y: 3 };
    let failed = false; try { Assemblies.rotation([large], 0, small)(45); } catch (e) { failed = /Rotation arrêtée/.test(e.message); }
    assert(failed && large.angle === 0, 'rotation impossible masquée ou état initial modifié');
  });
  test('limites : chaque arrêt contre un mur reste valide et permet de repartir', () => {
    const s = scene();
    s.room = RoomShape.normalize({ x: 5.714, y: 5.172, z: 2.4384, q: 20, shape: 'l', notchX: 1.8288, notchY: 2.286 });
    const original = { ...s.boxes[0], x: .3, y: .2, angle: 0 };
    for (const target of [{ x: 10 }, { x: -10 }, { y: 10 }, { y: -10 }, { z: 10 }, { z: -10 }]) {
      s.boxes = Assemblies.place([original], 0, { ...original, ...target }, s.room, true);
      Acoustics.validate(s);
      Acoustics.validate(JSON.parse(JSON.stringify(s)));
      const bounds = RoomGeometry.bounds(s.boxes[0], s.room);
      assert(s.boxes[0].x <= bounds.maxX + RoomShape.tolerance && s.boxes[0].y <= bounds.maxY + RoomShape.tolerance, 'dépassement accepté par la géométrie');
      s.boxes = Assemblies.place(s.boxes, 0, original, s.room, true);
      Acoustics.validate(s);
      assert(near(s.boxes[0].x, original.x, 1e-8) && near(s.boxes[0].y, original.y, 1e-8) && near(s.boxes[0].z, 0, 1e-8), 'départ du mur bloqué');
    }
    const outside = { ...original, y: s.room.y - original.d + 5e-10 };
    assert(!RoomShape.containsBox(s.room, outside), 'tolérance de déplacement plus permissive que la validation');
  });
  test('limites : caisson tourné et array restent valides aux coins et sous le toit', () => {
    const s = scene();
    s.room = RoomShape.normalize({ x: 5.714, y: 5.172, z: 2.4384, q: 20, shape: 'l', notchX: 1.8288, notchY: 2.286, roof: 'gable', eaveZ: 1.8 });
    const original = { ...s.boxes[0], x: 1, y: .5, angle: 37 };
    for (const boxes of [[original], Assemblies.attach(Assemblies.duplicate([original], 0, s.room), 0)]) {
      for (const target of [{ x: 10, y: 10 }, { x: -10, y: -10 }, { z: 10 }]) {
        s.boxes = Assemblies.place(boxes, 0, { ...boxes[0], ...target }, s.room, true);
        Acoustics.validate(s);
        s.boxes = Assemblies.place(s.boxes, 0, boxes[0], s.room, true);
        Acoustics.validate(s);
        assert(near(s.boxes[0].x, boxes[0].x, 1e-8) && near(s.boxes[0].y, boxes[0].y, 1e-8) && near(s.boxes[0].z, boxes[0].z, 1e-8), 'caisson tourné ou array bloqué au contact');
      }
    }
  });
  test('redimensionnement : recentrage rigide des arrays verrouillés sans déplacer les subs valides', () => {
    const s = scene(); s.room = RoomShape.normalize({ ...s.room, x: 3, y: 3 });
    const b = s.boxes[0];
    s.boxes = [{ ...b, x: 3.8, y: 4, arrayId: 7, locked: true }, { ...b, x: 4.3, y: 4, arrayId: 7, locked: true }, { ...b, x: .2, y: .2, angle: 37 }];
    const before = JSON.stringify(s.boxes), placed = Assemblies.relocate(s.boxes, s.room);
    assert(before === JSON.stringify(s.boxes), 'données initiales modifiées');
    s.boxes = placed.boxes; Acoustics.validate(s);
    assert(placed.message && s.boxes[0].arrayId === 7 && s.boxes[1].locked && near(s.boxes[1].x - s.boxes[0].x, .5, 1e-10), 'array déplacé non rigidement ou déverrouillé');
    assert(s.boxes[2].x === .2 && s.boxes[2].y === .2, 'caisson déjà valide déplacé');
    assert(s.boxes.every((box, i) => s.boxes.slice(0, i).every(other => !Assemblies.collides(box, other))), 'chevauchement malgré de la place');
  });
  test('redimensionnement : L ajusté exactement, toit et détachement uniquement si nécessaire', () => {
    const s = scene(), b = s.boxes[0];
    s.room = RoomShape.normalize({ x: 2, y: 2, z: 2, q: 20, shape: 'l', notchX: 1, notchY: 1 });
    s.boxes = [[0, 0], [.5, 0], [1, 0], [1.5, 0], [0, .5], [0, 1], [0, 1.5]].map(([x, y]) => ({ ...b, x: x + 3, y: y + 3, arrayId: 2 }));
    s.boxes = Assemblies.relocate(s.boxes, s.room).boxes; Acoustics.validate(s);
    assert(s.boxes.every(box => box.arrayId === 2) && near(s.boxes[3].x - s.boxes[0].x, 1.5, 1e-10), 'array en L détaché alors qu’il tient exactement');
    s.room = RoomShape.normalize({ x: 3, y: 3, z: 2.2, q: 20, roof: 'gable', eaveZ: 1 });
    s.boxes = [{ ...b, x: 4, y: 4, z: 1.5, angle: 37, arrayId: 3 }, { ...b, x: 4, y: 4, z: 2, angle: 37, arrayId: 3 }];
    s.boxes = Assemblies.relocate(s.boxes, s.room).boxes; Acoustics.validate(s);
    assert(s.boxes[0].arrayId === 3 && s.boxes[0].z < 1.5 && near(s.boxes[1].z - s.boxes[0].z, .5, 1e-10), 'array non abaissé solidairement sous le toit');
    s.room = RoomShape.normalize({ x: 2, y: 2, z: 2, q: 20 });
    s.boxes = Array.from({ length: 5 }, (_, i) => ({ ...b, x: 3 + i * .5, y: 3, arrayId: 4 }));
    const detached = Assemblies.relocate(s.boxes, s.room); s.boxes = detached.boxes; Acoustics.validate(s);
    assert(s.boxes.every(box => !box.arrayId) && /détaché/.test(detached.message), 'array trop long conservé ou détachement non signalé');
    const impossible = [{ ...b, w: 3 }], before = JSON.stringify(impossible);
    let failed = false; try { Assemblies.relocate(impossible, s.room); } catch (error) { failed = /même séparé/.test(error.message); }
    assert(failed && before === JSON.stringify(impossible), 'caisson impossible accepté ou données modifiées');
  });
  test('déplacement horizontal : retour au sol avant le toit et array abaissé solidairement', () => {
    const room = RoomShape.normalize({ ...scene().room, roof: 'gable', eaveZ: 1.2 }), b = { ...scene().boxes[0], y: 1, z: 1.7 };
    const before = JSON.stringify(b), moved = Assemblies.move([b], 0, { ...b, x: 0 }, room, true)[0];
    assert(moved.x === 0 && moved.z === 0 && JSON.stringify(b) === before, 'hauteur conservée, toit bloquant le sol ou original modifié');
    const array = [{ ...b, z: .7, arrayId: 7 }, { ...b, z: 1.2, arrayId: 7 }];
    const placed = Assemblies.move(array, 1, { ...array[1], x: 2.5 }, room, true);
    assert(near(placed[0].z, 0, 1e-12) && near(placed[1].z, .5, 1e-12) && placed.every(box => box.x === 2.5 && box.arrayId === 7), 'array non abaissé par sa base ou déformé');
    let failed = false;
    try { Assemblies.move([b, { ...b, x: 0, z: 0 }], 0, { ...b, x: -.2 }, room); } catch (e) { failed = /dépasse/.test(e.message); }
    assert(failed, 'position numérique hors pièce corrigée par empilage au lieu d’être rejetée');
  });
  test('duplication : copie au sol depuis une hauteur libre et pas de recherche en hauteur', () => {
    const room = RoomShape.normalize(scene().room), b = { ...scene().boxes[0], x: .5, y: .5, z: 1.2, arrayId: 7, locked: true };
    const copied = Assemblies.duplicate([b], 0, room);
    assert(copied[1].z === 0 && !copied[1].locked && copied[1].arrayId === undefined && b.z === 1.2, 'copie en hauteur ou encore attachée/verrouillée');
    let failed = false;
    try { Assemblies.duplicate([{ ...b, x: 0, y: 0, z: 0, w: 2, d: 2 }, b], 1, { ...room, x: 2, y: 2 }); }
    catch (e) { failed = /Aucun emplacement libre/.test(e.message); }
    assert(failed, 'copie créée en hauteur quand le sol est occupé');
  });
  test('empilage : centrage depuis une hauteur libre, retour au sol et manque de place explicite', () => {
    const room = RoomShape.normalize(scene().room), b = scene().boxes[0];
    const base = { ...b, x: 1, y: 1, w: 1, d: 1, h: 1, angle: -20 };
    const original = { ...b, x: .1, y: .1, z: 0, angle: 30 };
    const stacked = Assemblies.stack([base, { ...original, x: 1.2, y: 1.1, z: 1.8 }], 1, room);
    assert(stacked[1].x === 1.25 && stacked[1].y === 1.25 && stacked[1].z === 1 && stacked[1].angle === 30 && !stacked[1].arrayId, 'centrage ou attachement incorrect');
    const pulled = Assemblies.stack([base, { ...stacked[1], x: 3, y: 3 }], 1, room);
    assert(pulled[1].z === 0, 'sub hors de son support resté en hauteur');
    const floating = { ...b, x: 3, y: 3, z: .7 };
    assert(Assemblies.stack([base, floating], 1, room)[1].z === 0, 'hauteur libre conservée après déplacement');
    let failed = false;
    try { Assemblies.stack([{ ...base, h: 2.3 }, { ...original, x: 1.2, y: 1.1 }], 1, room); }
    catch (error) { failed = /Empilage impossible/.test(error.message); }
    assert(failed, 'empilage traversant le plafond accepté');
  });
  test('espacement : maximum géométrique réel selon X, Y, Z et conservation de l’array', () => {
    const room = RoomShape.normalize({ x: 4, y: 4, z: 3, q: 20, shape: 'l', notchX: 2, notchY: 2, roof: 'gable', eaveZ: 1.5 });
    const b = { ...scene().boxes[0], x: .5, y: .5, angle: 30, arrayId: 1 };
    const boxes = [b, { ...b, x: 1.2 }];
    for (const axis of ['x', 'y', 'z']) {
      const plan = Assemblies.spacing(boxes, 0, room, axis);
      assert(plan && plan.max > 0, 'axe refusé malgré une place disponible');
      const placed = plan.at(plan.max);
      assert(placed.every(box => RoomShape.containsBox(room, box) && box.arrayId === 1 && box.angle === 30), 'array hors pièce, séparé ou tourné');
      const exceeded = placed.map(box => ({ ...box }));
      if (axis === 'z') exceeded[1].z += .01;
      else { exceeded[0][axis] -= .005; exceeded[1][axis] += .005; }
      assert(exceeded.some(box => !RoomShape.containsBox(room, box)), 'maximum arbitraire au lieu de la limite réelle');
    }
  });
  function memoryStorage() {
    const values = new Map();
    return { getItem: key => values.has(key) ? values.get(key) : null, setItem: (key, value) => values.set(key, String(value)), removeItem: key => values.delete(key) };
  }
  const fixtureStores = new Map();
  let fixtureId = 0;
  window.testStorageFor = id => fixtureStores.get(id);
  const applicationMarkup = fetch('../index.html').then(response => {
    if (!response.ok) throw new Error('Application de test indisponible : ' + response.status);
    return response.text();
  });
  async function loadApplication(target, storage, reference = false) {
    if (target.dataset.storageId) fixtureStores.delete(target.dataset.storageId);
    const id = String(++fixtureId); target.dataset.storageId = id; fixtureStores.set(id, storage);
    const markup = await applicationMarkup;
    await new Promise(resolve => {
      target.addEventListener('load', resolve, { once: true });
      const page = reference ? markup.replace('<script src="js/app.js', '<script>Object.assign(Acoustics,parent.ModalReference);</script><script src="js/app.js') : markup;
      target.srcdoc = page.replace('<head>', '<head><base href="' + new URL('../', location.href).href + '"><script>Object.defineProperty(window,"localStorage",{value:parent.testStorageFor("' + id + '")});</script>');
    });
  }
  const frame = document.getElementById('app');
  frame.addEventListener('load', () => {
    if (!frame.contentDocument.getElementById('scene')) return;
    const doc = frame.contentDocument, win = frame.contentWindow;
    const el = id => doc.getElementById(id);
    const input = (id, value) => { el(id).value = value; el(id).dispatchEvent(new win.Event('input', { bubbles: true })); };
    const changeUnit = value => { const radio = doc.querySelector('input[name="unit-system"][value="' + (value === 'mm' ? 'metric' : 'imperial') + '"]'); radio.checked = true; radio.dispatchEvent(new win.Event('change', { bubbles: true })); };
    const fieldUnit = (id, value) => { el(id + '-unit').value = value; el(id + '-unit').dispatchEvent(new win.Event('change', { bubbles: true })); };
    const change = (id, value) => { el(id).value = value; el(id).dispatchEvent(new win.Event('change', { bubbles: true })); };
    const heatmapMode = value => {
      const radio = doc.querySelector('input[name="heatmap-mode"][value="' + value + '"]');
      radio.checked = true; radio.dispatchEvent(new win.Event('change', { bubbles: true }));
    };
    const key = (name, options = {}, target = el('scene')) => {
      const event = new win.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...options });
      target.dispatchEvent(event); return event;
    };
    function pointer(canvas, type, x, y, options = {}) {
      const rect = canvas.getBoundingClientRect();
      canvas.setPointerCapture = () => {};
      canvas.dispatchEvent(new win.PointerEvent(type, { bubbles: true, button: 0, pointerId: 1, clientX: rect.left + x * rect.width / canvas.width, clientY: rect.top + y * rect.height / canvas.height, ...options }));
    }
    test('interface : anglais par défaut et français disponible', () => {
      assert(!el('cabinet-obstacles'), 'ancien choix de modèle encore présent');
      assert(doc.documentElement.lang === 'en' && el('language-toggle').textContent === 'Français', 'anglais non sélectionné par défaut');
      const github = el('github-link');
      assert(github.href === 'https://github.com/sylvain-wq/Subwoofers-and-room-interaction-calculator'
        && github.target === '_blank' && github.relList.contains('noopener') && github.relList.contains('noreferrer')
        && github.getAttribute('aria-label') === 'Project GitHub repository (opens in a new tab)', 'lien GitHub incorrect ou non traduit');
      assert(/hold CTRL \+ mouse/.test(doc.querySelector('input[value="view"]').parentElement.textContent), 'geste de rotation non expliqué');
      assert(el('rotate-array').textContent === 'Rotate array by 90°' && /response preview/.test(el('response-preview').getAttribute('aria-label')), 'nouveaux contrôles non traduits');
      assert(el('mic-calculate').textContent === 'Calculate precision response', 'libellé anglais incorrect');
      assert(el('mic-parallel').checked, 'calcul parallèle non activé par défaut');
      win.I18n.setLanguage('fr');
      assert(doc.documentElement.lang === 'fr' && el('language-toggle').textContent === 'English', 'français indisponible');
      assert(el('mic-calculate').textContent === 'Calculer la réponse de précision', 'libellé français incorrect');
      assert(github.getAttribute('aria-label') === 'Dépôt GitHub du projet (nouvel onglet)', 'accessibilité du lien GitHub non rétablie en français');
    });
    test('scène : pièce unique de 12 × 15 × 8 pieds et liste S1', () => {
      assert(near(Number(el('room-x').value), 3657.6, 1e-8) && Number(el('room-y').value) === 4572 && Number(el('room-z').value) === 2438.4, 'dimensions par défaut incorrectes');
      assert(el('sub-list').children.length === 1 && el('sub-list').querySelector('.sub-card').getAttribute('aria-label') === 'Sélectionner S1', 'liste S1 absente');
      assert(el('box-select').options[0].textContent === 'S1', 'nom du sub incorrect');
      el('edit-room').click();
      assert(el('room-dialog').open && !el('sub-dialog').open, 'modification de pièce hors fenêtre');
      input('room-x', 3800); el('room-cancel').click();
      assert(near(Number(el('room-x').value), 3657.6, 1e-8), 'annulation de la pièce sans effet');
      el('edit-room').click(); input('room-x', 4000); input('room-y', 5000); input('room-z', 2600); el('room-apply').click();
      assert(!el('room-dialog').open && Number(el('room-x').value) === 4000, 'pièce non appliquée');
    });
    test('scène : création et édition par icône dans une fenêtre annulable', () => {
      el('add').click();
      assert(el('sub-dialog').open && el('sub-dialog-title').textContent === 'Créer S2', 'création sans fenêtre');
      el('sub-cancel').click();
      assert(el('sub-list').children.length === 1 && el('box-select').options.length === 1, 'sub annulé conservé');
      el('sub-list').querySelector('button canvas').dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
      assert(!el('sub-dialog').open && !el('sub-placement').hidden && el('sub-list').querySelector('.sub-card').getAttribute('aria-current') === 'true', 'icône sans sélection rapide');
      assert(el('sub-list').querySelector('canvas').getBoundingClientRect().width <= 36, 'icône de sélection trop grande');
      el('sub-list').querySelector('[data-edit-sub]').click();
      assert(el('sub-dialog').open && el('sub-dialog-title').textContent === 'Modifier S1', 'bouton de modification inaccessible');
      input('driver-gain', -5); el('sub-cancel').click();
      assert(Number(el('driver-gain').value) === 0, 'modification annulée conservée');
      el('sub-list').querySelector('[data-edit-sub]').click();
      input('driver-fc', 0); el('sub-apply').click();
      assert(el('sub-dialog').open && !el('sub-dialog').querySelector('.config-error').hidden, 'erreur de fenêtre non affichée');
      el('sub-dialog').dispatchEvent(new win.Event('cancel', { cancelable: true }));
      assert(!el('sub-dialog').open && Number(el('driver-fc').value) === 35 && el('error').hidden, 'annulation Échap non restaurée');
      el('add').click(); el('sub-apply').click();
      assert(el('sub-list').children.length === 2 && el('box-select').options[1].textContent === 'S2', 'création non appliquée');
      el('sub-list').querySelector('.sub-card').click();
      assert(el('box-select').value === '0' && !el('sub-dialog').open, 'mauvais sub sélectionné dans la liste');
      el('sub-list').children[1].querySelector('.sub-card').click();
      assert(el('box-select').value === '1' && !el('sub-dialog').open, 'S2 non sélectionnable rapidement');
      el('sub-list').children[1].querySelector('[data-edit-sub]').click(); el('remove').click();
      assert(!el('sub-dialog').open && el('sub-list').children.length === 1, 'suppression non appliquée');
    });
    test('interface : volume 3D affiché par défaut', () => {
      assert(doc.querySelector('input[name="heatmap-mode"]:checked').value === 'volume'
        && doc.querySelectorAll('input[name="heatmap-mode"]').length === 3
        && el('slice-control').hidden && !el('opacity-control').hidden, 'la coupe est encore le mode par défaut');
      const scene = doc.querySelector('.canvas-wrap').getBoundingClientRect(), camera = doc.querySelector('.camera-overlay').getBoundingClientRect();
      assert(camera.left >= scene.left && camera.top >= scene.top && camera.right <= scene.right && camera.bottom <= scene.bottom
        && scene.right - camera.right < 12 && scene.bottom - camera.bottom < 12, 'navigation hors du coin inférieur droit de la vue');
    });
    test('carte : boutons radio et réglages à droite de l’échelle', () => {
      const previousWidth = frame.width, radios = [...doc.querySelectorAll('input[name="heatmap-mode"]')];
      try {
        assert(radios.map(r => r.value).join(',') === 'volume,slice,vertical'
          && radios.every(r => r.closest('label')), 'choix de carte non accessibles');
        for (const width of [1200, 390]) {
          frame.width = width;
          const ramp = doc.querySelector('.heatmap-scale-ramp').getBoundingClientRect();
          const label = el('heatmap-floor').parentElement.getBoundingClientRect(), reverse = el('heatmap-reverse').getBoundingClientRect();
          const slider = el('heatmap-floor').getBoundingClientRect(), style = win.getComputedStyle(el('heatmap-floor'));
          assert(label.left > ramp.right && reverse.top >= Math.max(ramp.bottom, label.bottom)
            && label.right <= win.innerWidth && reverse.right <= win.innerWidth
            && slider.height > slider.width && style.writingMode === 'vertical-lr' && style.direction === 'rtl',
          'réglages mal placés ou hors écran à ' + width + ' px');
        }
        win.I18n.setLanguage('en');
        assert(radios[0].parentElement.textContent.trim() === '3D volume'
          && radios[2].parentElement.textContent.trim() === 'Vertical slice', 'choix non traduits');
      } finally { frame.width = previousWidth; win.I18n.setLanguage('fr'); }
    });
    test('éditeur réponse : base plate, points, PEQ et annulation de la fenêtre du sub', () => {
      const preview = el('response-preview').toDataURL();
      assert(el('driver-preset').value === 'Base plate (0 dB)', 'nouveau sub non plat');
      el('sub-list').querySelector('[data-edit-sub]').click(); el('edit-response').click();
      assert(el('response-dialog').open && el('response-mode').value === 'flat', 'éditeur non ouvert à plat');
      el('response-add-point').click();
      assert(el('response-point').options.length === 3 && el('response-mode').value === 'curve', 'point non ajouté');
      change('response-frequency', 50); change('response-db', 6);
      const plot = el('response-plot'), px = 60 + Math.log(5) / Math.log(20) * 810;
      pointer(plot, 'pointerdown', px, 165 - 6 / 12 * 135);
      pointer(plot, 'pointermove', px, 165 - 3 / 12 * 135); pointer(plot, 'pointerup', px, 165 - 3 / 12 * 135);
      assert(Number(el('response-db').value) === 3, 'point non déplaçable');
      el('response-add-filter').click();
      const gain = el('response-filters').querySelector('input[data-key="gain"]');
      gain.value = 6; gain.dispatchEvent(new win.Event('change', { bubbles: true }));
      assert(el('response-filters').children.length === 1 && el('response-error').hidden, 'PEQ non éditable');
      el('response-apply').click();
      assert(!el('response-dialog').open && el('driver-preset').value === 'Courbe personnalisée' && /1 filtre/.test(el('response-summary').textContent), 'réponse non appliquée');
      assert(el('response-preview').toDataURL() !== preview, 'aperçu non actualisé après application');
      el('sub-cancel').click();
      assert(el('driver-preset').value === 'Base plate (0 dB)' && el('response-preview').toDataURL() === preview, 'annulation du sub sans effet sur la réponse ou son aperçu');
      el('edit-response').click(); el('response-add-filter').click(); el('response-cancel').click();
      assert(/0 filtre/.test(el('response-summary').textContent), 'annulation de la réponse sans effet');
    });
    test('éditeur réponse : PEQ personnalisé, aperçu du bypass et remise à plat', () => {
      const preview = el('response-preview').toDataURL();
      el('edit-response').click(); el('response-add-filter').click();
      const gain = el('response-filters').querySelector('[data-key="gain"]');
      gain.value = 6; gain.dispatchEvent(new win.Event('change', { bubbles: true }));
      el('response-apply').click();
      assert(el('driver-preset').value === 'Courbe personnalisée' && el('response-preview').toDataURL() !== preview, 'PEQ seul non reconnu ou aperçu inchangé');
      el('edit-response').click();
      assert(el('response-mode').value === 'flat', 'PEQ convertissant la base acoustique');
      el('response-eq').checked = false; el('response-apply').click();
      assert(el('driver-preset').value === 'Courbe personnalisée' && el('response-preview').toDataURL() === preview, 'bypass non respecté dans l’aperçu ou configuration perdue');
      el('edit-response').click(); el('response-reset').click(); el('response-apply').click();
      assert(el('driver-preset').value === 'Base plate (0 dB)' && el('response-preview').toDataURL() === preview, 'remise à plat sans effet');
    });
    async function testPlacementAndMusic(savedProject, upload) {
      await testAsync('interface arrays : rotation rapide de 90°, élévation solidaire et limites', async () => {
        const backup = await savedProject(), configured = JSON.parse(JSON.stringify(backup));
        configured.room = RoomShape.normalize({ x: 4, y: 5, z: 2.6, q: 20 });
        configured.microphone.enabled = false;
        const box = { ...configured.boxes[0], w: .5, d: .5, h: .5, x: 1, y: 1, z: .3, angle: 0, locked: false, arrayId: 1,
          emitters: [{ face: 'front', x: .25, z: .25, diameter: 12 }] };
        configured.boxes = [box, { ...JSON.parse(JSON.stringify(box)), x: 1.5 }];
        try {
          await upload(JSON.stringify(configured)); change('box-select', 0);
          assert(!el('rotate-array').hidden && !el('rotate-array').disabled, 'rotation rapide absente');
          el('rotate-array').click();
          let result = await savedProject();
          assert(result.boxes.every(b => b.angle === 90 && near(b.z, .3, 1e-8)) && near(result.boxes[1].y, 1.5, 1e-8) && el('array-axis').value === 'y', 'rotation du groupe ou axe incorrect');
          input('sub-height', .7);
          result = await savedProject();
          assert(result.boxes.every(b => near(b.z, .7, 1e-8)), 'élévation du groupe après rotation impossible');
          el('lock-sub').click(); el('rotate-array').click();
          assert(el('rotate-array').disabled && Number(el('box-angle').value) === 90, 'rotation rapide d’un groupe verrouillé');
          el('unlock-sub').click(); el('detach-array').click();
          assert(el('rotate-array').hidden, 'rotation array visible sur un sub isolé');
          configured.room.x = 2;
          configured.boxes.forEach((b, i) => { b.d = 1.2; b.x = .25; b.y = .25 + i * 1.2; });
          await upload(JSON.stringify(configured)); change('box-select', 0);
          assert(el('error').hidden && !el('rotate-array').disabled, 'configuration de rotation impossible non chargée');
          el('rotate-array').click();
          assert(!el('error').hidden && Number(el('box-angle').value) === 0, 'rotation impossible acceptée ou échec silencieux');
        } finally { await upload(JSON.stringify(backup)); }
      });
      await testAsync('interface : rotation au mur réversible et déplacement extérieur sans rebond', async () => {
        const backup = await savedProject(), configured = JSON.parse(JSON.stringify(backup));
        configured.room = RoomShape.normalize({ x: 4, y: 5, z: 2.6, q: 20 });
        configured.microphone.enabled = false;
        configured.boxes = [{ ...configured.boxes[0], x: 0, y: 1, z: 0, w: .8, d: .5, h: .5, angle: 0, locked: false,
          emitters: [{ face: 'front', diameter: 2, x: .4, z: .25 }] }];
        delete configured.boxes[0].arrayId;
        try {
          changeUnit('mm'); await upload(JSON.stringify(configured));
          el('sub-list').querySelector('[data-edit-sub]').click();
          for (const angle of [45, 90, 0, -45, 0]) {
            input('box-angle', angle);
            assert(el('error').hidden && Number(el('box-angle').value) === angle, 'angle au mur rejeté');
            const s = await savedProject(); Acoustics.validate(s);
            assert(near(Math.min(...RoomShape.footprint(s.boxes[0]).map(p => p[0])), 0, 1e-8), 'rotation perdant le contact ou champs non synchronisés');
          }
          assert(near(Number(el('box-x').value), 0, 1e-6) && Number(el('box-y').value) === 1000, 'dérive après aller-retour');
          el('sub-apply').click(); el('view-top').click();
          const scale = 780 / 9, vertical = Math.hypot(.42, .86), x = 500 + (.4 - 2) * scale, y = 355 + (1.25 - 2.5) * vertical * scale;
          pointer(el('scene'), 'pointerdown', x, y); pointer(el('scene'), 'pointermove', x - 1000, y + 80); pointer(el('scene'), 'pointerup', x - 1000, y + 80);
          const moved = await savedProject();
          assert(el('error').hidden && near(moved.boxes[0].x, 0, 1e-8) && moved.boxes[0].y > 1.5, 'sub revenu au point initial au lieu de suivre le mur');
          for (const angle of [45, 0]) {
            const current = (await savedProject()).boxes[0], radius = 75 / scale;
            const point = a => [500 + (current.x + .4 + radius * Math.sin(a * Math.PI / 180) - 2) * scale,
              355 + (current.y + .25 - radius * Math.cos(a * Math.PI / 180) - 2.5) * vertical * scale];
            pointer(el('scene'), 'pointerdown', ...point(current.angle)); pointer(el('scene'), 'pointermove', ...point(angle)); pointer(el('scene'), 'pointerup', ...point(angle));
            const placed = (await savedProject()).boxes[0];
            assert(el('error').hidden && placed.angle === angle && near(Math.min(...RoomShape.footprint(placed).map(p => p[0])), 0, 1e-8),
              'rotation souris au mur rejetée ou contact perdu entre deux gestes');
          }
        } finally {
          if (el('sub-dialog').open) el('sub-cancel').click();
          await upload(JSON.stringify(backup)); el('view-reset').click();
        }
      });
      await testAsync('éditeur : contour asymétrique identique à la vue plafond sans modifier le projet', async () => {
        const backup = await savedProject(), configured = JSON.parse(JSON.stringify(backup));
        configured.room = RoomShape.normalize({ x: 4, y: 5, z: 2.6, q: 20, roof: 'gable', eaveZ: 1.8,
          shape: 'polygon', vertices: [[0, 0], [4, 0], [4, 2], [.7, 2.1], [.7, 5], [0, 5]] });
        configured.boxes = []; configured.microphone = { enabled: false, x: .3, y: 1, z: 1.2 };
        try {
          await upload(JSON.stringify(configured)); changeUnit('mm');
          const before = await savedProject();
          const sceneCanvas = el('scene'), sceneContext = sceneCanvas.getContext('2d'), originalMove = sceneContext.moveTo, originalLine = sceneContext.lineTo;
          const segments = []; let start;
          sceneContext.moveTo = function (x, y) { start = [x, y]; return originalMove.call(this, x, y); };
          sceneContext.lineTo = function (x, y) { if (start) segments.push([start, [x, y]]); start = [x, y]; return originalLine.call(this, x, y); };
          try { el('view-top').click(); } finally { sceneContext.moveTo = originalMove; sceneContext.lineTo = originalLine; }
          el('edit-room').click(); el('draw-room').click();
          const context = el('drawing-plan').getContext('2d'), originalArc = context.arc, handles = [];
          context.arc = function (x, y, ...args) { handles.push([x, y]); return originalArc.call(this, x, y, ...args); };
          try { change('drawing-shape', 'polygon'); } finally { context.arc = originalArc; }
          const vertices = configured.room.vertices, planScale = Math.min(440 / 4, 340 / 5), planX = (650 - 4 * planScale) / 2, planY = (500 - 5 * planScale) / 2;
          const viewScale = Math.min(780 / 9, 570 / (.42 * 9 + .86 * 2.6)), vertical = Math.hypot(.42, .86);
          const close = (a, b) => near(a[0], b[0], 1e-6) && near(a[1], b[1], 1e-6);
          assert(handles.length === vertices.length, 'poignées du contour absentes');
          const projected = handles.map(p => [500 + ((p[0] - planX) / planScale - 2) * viewScale,
            355 + vertical * ((p[1] - planY) / planScale - 2.5) * viewScale]);
          projected.forEach((point, i) => {
            const next = projected[(i + 1) % projected.length];
            assert(segments.some(([a, b]) => close(a, point) && close(b, next)), 'mur inversé entre le plan et la vue plafond');
          });
          el('drawing-apply').click(); el('room-apply').click();
          const after = await savedProject();
          assert(Object.keys(before.room).length === Object.keys(after.room).length
            && Object.keys(before.room).every(key => JSON.stringify(before.room[key]) === JSON.stringify(after.room[key])),
          'ouverture du plan modifiant les coordonnées');
        } finally {
          if (el('drawing-dialog').open) el('drawing-cancel').click();
          if (el('room-dialog').open) el('room-cancel').click();
          await upload(JSON.stringify(backup)); el('view-reset').click();
        }
      });
      await testAsync('éditeur : arêtes cotées, coin indépendant, croisement rejeté et JSON polygonal', async () => {
        const backup = await savedProject();
        try {
          changeUnit('mm'); el('edit-room').click(); el('draw-room').click();
          const plan = el('drawing-plan'), context = plan.getContext('2d'), fillText = context.fillText, labels = [];
          context.fillText = function (text, ...args) { labels.push(text); return fillText.call(this, text, ...args); };
          try { change('drawing-shape', 'l'); } finally { context.fillText = fillText; }
          assert(labels.filter(text => /^[\d.]+ mm$/.test(text)).length === 6 && !el('drawing-overall').open, 'longueurs des six arêtes absentes ou cotes latérales dépliées');
          change('drawing-shape', 'rectangle');
          const width = Number(el('drawing-w').value) / 1000, depth = Number(el('drawing-d').value) / 1000;
          const scale = Math.min(440 / width, 340 / depth), x = (650 - width * scale) / 2, y = (500 - depth * scale) / 2;
          pointer(plan, 'pointerdown', x + width * scale, y + depth * scale);
          pointer(plan, 'pointermove', x + (width - .4) * scale, y + (depth - .3) * scale);
          pointer(plan, 'pointerup', x + (width - .4) * scale, y + (depth - .3) * scale);
          assert(el('drawing-shape').value === 'polygon' && el('drawing-error').hidden, 'coin indépendant indisponible');
          pointer(plan, 'pointerdown', x + (width - .4) * scale, y + (depth - .3) * scale);
          pointer(plan, 'pointermove', x - scale, y + depth * scale / 2);
          assert(!el('drawing-error').hidden, 'mur croisé accepté');
          pointer(plan, 'pointerup', x - scale, y + depth * scale / 2);
          el('drawing-apply').click(); el('room-apply').click();
          const saved = await savedProject();
          assert(saved.room.shape === 'polygon' && near(saved.room.vertices[2][0], width - .4, .0011)
            && saved.room.vertices[1][0] === width && saved.room.vertices[3][1] === depth, 'autres coins déplacés ou dernier contour valide perdu');
          await upload(JSON.stringify(saved));
          assert(JSON.stringify((await savedProject()).room) === JSON.stringify(saved.room), 'contour perdu au rechargement');
          el('edit-room').click(); el('draw-room').click();
          input('drawing-w', 0); change('drawing-shape', 'v');
          assert(!el('drawing-error').hidden, 'préréglage invalide sans message');
          input('drawing-w', width * 1000); change('drawing-shape', 'v');
          assert(el('drawing-shape').value === 'polygon', 'préréglage V absent');
          el('drawing-cancel').click(); el('room-cancel').click();
          assert(JSON.stringify((await savedProject()).room) === JSON.stringify(saved.room), 'annulation du V sans effet');
        } finally {
          if (el('drawing-dialog').open) el('drawing-cancel').click();
          if (el('room-dialog').open) el('room-cancel').click();
          await upload(JSON.stringify(backup));
        }
      });
      await testAsync('éditeur : séparer une arête, déplacer le nouveau coin, annuler et conserver le JSON', async () => {
        const backup = await savedProject(), configured = { ...backup, room: RoomShape.normalize(scene().room), boxes: scene().boxes,
          microphone: { enabled: false, x: 2, y: 2.5, z: 1.2 } };
        configured.boxes[0].y = 2;
        try {
          await upload(JSON.stringify(configured)); changeUnit('mm');
          el('edit-room').click(); el('draw-room').click();
          const plan = el('drawing-plan'), button = el('drawing-split'), scale = 68, x = 189, y = 80;
          const click = (px, py) => { pointer(plan, 'pointerdown', px, py); pointer(plan, 'pointerup', px, py); };
          button.click(); button.click();
          assert(button.getAttribute('aria-pressed') === 'false', 'outil non annulable par son bouton');
          button.click(); el('language-toggle').click();
          assert(button.textContent === 'Split an edge' && /Click an edge/.test(el('drawing-size').textContent), 'outil non traduit en anglais');
          el('language-toggle').click();
          click(325, 250);
          assert(!el('drawing-error').hidden && button.getAttribute('aria-pressed') === 'true', 'clic hors mur consommant l’outil');
          click(x + .02 * scale, y);
          assert(/100 mm/.test(el('drawing-error').textContent), 'petite arête acceptée');
          button.click();
          assert(el('drawing-error').hidden && button.getAttribute('aria-pressed') === 'false', 'annulation conservant l’erreur du clic rejeté');
          button.click();
          click(x + 1.4 * scale, y + 3);
          assert(el('drawing-error').hidden && button.getAttribute('aria-pressed') === 'false' && el('drawing-shape').value === 'polygon', 'séparation non appliquée ou outil encore actif');
          el('drawing-apply').click(); el('room-apply').click();
          const split = await savedProject();
          assert(split.room.vertices.length === 5 && near(split.room.vertices[1][0], 1.4, 1e-9) && split.room.vertices[1][1] === 0, 'clic non projeté sur le mur ou point non sauvegardé');
          el('edit-room').click(); el('draw-room').click();
          pointer(plan, 'pointerdown', x + 1.4 * scale, y);
          pointer(plan, 'pointermove', x + 1.4 * scale, y + .5 * scale); pointer(plan, 'pointerup', x + 1.4 * scale, y + .5 * scale);
          el('drawing-apply').click(); el('room-apply').click();
          const moved = await savedProject();
          assert(near(moved.room.vertices[1][1], .5, 1e-9)
            && JSON.stringify(moved.room.vertices.filter((_, i) => i !== 1)) === JSON.stringify(RoomShape.polygon(configured.room)), 'nouveau coin non indépendant');
          await upload(JSON.stringify(moved));
          assert(JSON.stringify((await savedProject()).room) === JSON.stringify(moved.room), 'coin perdu au rechargement');
          el('edit-room').click(); el('draw-room').click(); button.click();
          click(x, y + 2.5 * scale);
          assert(el('drawing-error').hidden && button.getAttribute('aria-pressed') === 'false', 'mur de fermeture non séparable');
          el('drawing-cancel').click(); el('room-cancel').click();
          assert(JSON.stringify((await savedProject()).room) === JSON.stringify(moved.room), 'annulation conservant le coin ajouté');
        } finally {
          if (el('drawing-dialog').open) el('drawing-cancel').click();
          if (el('room-dialog').open) el('room-cancel').click();
          if (doc.documentElement.lang !== 'fr') el('language-toggle').click();
          await upload(JSON.stringify(backup));
        }
      });
      await testAsync('éditeur : déplacement du mur Y minimum et conservation des positions relatives', async () => {
        const backup = await savedProject(), configured = { ...backup, room: RoomShape.normalize(scene().room), boxes: scene().boxes,
          microphone: { enabled: false, x: 2, y: 2.5, z: 1.2 } };
        configured.boxes[0].y = 2;
        try {
          await upload(JSON.stringify(configured)); changeUnit('mm');
          el('edit-room').click(); el('draw-room').click();
          const plan = el('drawing-plan'), context = plan.getContext('2d'), arc = context.arc, handles = [];
          pointer(plan, 'pointerdown', 325, 80);
          context.arc = function (x, y, ...args) { handles.push([x, y]); return arc.call(this, x, y, ...args); };
          try { pointer(plan, 'pointermove', 325, 114); } finally { context.arc = arc; }
          assert(handles.length === 4 && near(handles[0][1], 114, .01), 'mur décalé dans le mauvais sens pendant le glissement');
          pointer(plan, 'pointerup', 325, 114);
          el('drawing-apply').click(); el('room-apply').click();
          const saved = await savedProject();
          assert(near(saved.room.y, 4.5, 1e-9) && near(saved.boxes[0].y, 1.5, 1e-9)
            && near(saved.microphone.y, 2, 1e-9), 'coordonnées relatives non conservées après déplacement du mur');
        } finally {
          if (el('drawing-dialog').open) el('drawing-cancel').click();
          if (el('room-dialog').open) el('room-cancel').click();
          await upload(JSON.stringify(backup));
        }
      });
      await testAsync('pièce : subs près des murs recentrés, champs synchronisés et annulation complète', async () => {
        const backup = await savedProject(), configured = JSON.parse(JSON.stringify(backup));
        configured.room = RoomShape.normalize({ x: 4, y: 5, z: 2.6, q: 20, notchX: 2, notchY: 2 });
        const b = { ...configured.boxes[0], w: .5, d: .5, h: .5, x: 2.9, y: 4.3, z: 0, angle: 0, arrayId: 7, locked: true,
          emitters: [{ face: 'front', x: .25, z: .25, diameter: 12 }] };
        configured.boxes = [b, { ...b, x: 3.4 }];
        configured.microphone = { enabled: false, x: 1, y: 1, z: 1.2 };
        try {
          await upload(JSON.stringify(configured));
          el('edit-room').click(); change('room-shape', 'l');
          const moved = await savedProject(); Acoustics.validate(moved);
          assert(el('error').hidden && moved.boxes.every(box => box.arrayId === 7 && box.locked) && !doc.querySelector('#room-dialog [data-room-adjustment]').hidden, 'L bloqué ou array détaché');
          input('frequency', 52);
          assert(JSON.stringify((await savedProject()).boxes) === JSON.stringify(moved.boxes), 'anciens champs rétablissant des positions hors pièce');
          el('room-cancel').click();
          assert(JSON.stringify(await savedProject()) === JSON.stringify(configured), 'annulation ne restaurant pas les subs ou arrays');
          el('edit-room').click(); el('draw-room').click(); input('drawing-w', 3000); el('drawing-apply').click();
          const drawn = await savedProject(); Acoustics.validate(drawn);
          assert(!el('drawing-dialog').open && drawn.room.x === 3 && drawn.boxes.every(box => box.arrayId === 7), 'dessin bloqué par un caisson près du mur');
          el('room-cancel').click();
          assert(JSON.stringify(await savedProject()) === JSON.stringify(configured), 'annulation du dessin incomplète');
        } finally {
          if (el('drawing-dialog').open) el('drawing-cancel').click();
          if (el('room-dialog').open) el('room-cancel').click();
          await upload(JSON.stringify(backup));
        }
      });
      await testAsync('placement : création et copie au sol, hauteur réajustable et reset numérique/clavier', async () => {
        const backup = await savedProject(), configured = JSON.parse(JSON.stringify(backup));
        configured.room = RoomShape.normalize({ x: 4, y: 4, z: 2.6, q: 20 });
        configured.boxes = [{ ...configured.boxes[0], x: 1, y: 1, z: .8, angle: 0, w: .5, d: .5, h: .5, locked: false,
          emitters: [{ face: 'front', x: .25, z: .25, diameter: 12 }] }];
        delete configured.boxes[0].arrayId; configured.microphone.enabled = false;
        try {
          await upload(JSON.stringify(configured)); changeUnit('mm');
          el('add').click();
          assert(Number(el('box-z').value) === 0, 'création héritant de la hauteur sélectionnée');
          el('sub-cancel').click(); el('duplicate-sub').click();
          const copied = await savedProject();
          assert(copied.boxes[1].z === 0 && copied.boxes[0].z === .8, 'copie en hauteur ou original abaissé');
          el('remove').click(); input('box-x', 1200);
          assert(Number(el('box-z').value) === 0 && el('error').hidden, 'déplacement X ne remettant pas au sol');
          input('box-z', 800);
          assert(Number(el('box-z').value) === 800, 'réglage volontaire de hauteur supprimé');
          input('box-y', 1200);
          assert(Number(el('box-z').value) === 0, 'déplacement Y conservant la hauteur');
          input('sub-height', .8); el('view-top').click(); key('ArrowRight');
          assert(Number(el('box-z').value) === 0 && el('error').hidden, 'clavier conservant la hauteur du curseur');
          input('sub-height', .8); el('view-front').click(); key('ArrowUp');
          assert(near(Number(el('box-z').value), 810, 1e-6), 'réajustement vertical au clavier perdu');
        } finally {
          if (el('sub-dialog').open) el('sub-cancel').click();
          await upload(JSON.stringify(backup)); el('view-reset').click();
        }
      });
      await testAsync('gestes : empilage depuis une hauteur libre, retour au sol et reset après Maj', async () => {
        const backup = await savedProject(), configured = JSON.parse(JSON.stringify(backup));
        configured.room = RoomShape.normalize({ x: 4, y: 4, z: 2.6, q: 20 });
        const b = { ...configured.boxes[0], w: .5, d: .5, h: .5, x: 2, y: 2, z: 0, angle: 0, locked: false,
          emitters: [{ face: 'front', x: .25, z: .25, diameter: 12 }] };
        delete b.arrayId; configured.boxes = [b, { ...b, x: .5, z: .9 }];
        configured.microphone.enabled = false;
        const canvas = el('scene'), scale = 780 / 8, vertical = Math.hypot(.42, .86);
        const point = (x, y) => [500 + (x - 2) * scale, 355 + (y - 2) * vertical * scale];
        try {
          await upload(JSON.stringify(configured)); el('view-reset').click(); el('view-top').click();
          doc.querySelector('input[name="placement-tool"][value="view"]').checked = true;
          pointer(canvas, 'pointerdown', ...point(.75, 2.25));
          assert(doc.querySelector('input[name="placement-tool"][value="move"]').checked, 'clic restant en navigation de caméra');
          pointer(canvas, 'pointermove', ...point(2.25, 2.25));
          let placed = (await savedProject()).boxes[1];
          assert(placed.x === 2 && placed.y === 2 && placed.z === .5 && !placed.arrayId, 'empilage non centré ou attaché automatiquement');
          pointer(canvas, 'pointermove', ...point(3.25, 2.25)); pointer(canvas, 'pointerup', ...point(3.25, 2.25));
          placed = (await savedProject()).boxes[1];
          assert(placed.z === 0 && placed.x === 3, 'sortie du support sans retour au plancher');
          const [x, y] = point(3.25, 2.25);
          pointer(canvas, 'pointerdown', x, y);
          pointer(canvas, 'pointermove', x, y - 50, { shiftKey: true });
          const raised = (await savedProject()).boxes[1];
          assert(raised.z > .5 && raised.x === 3 && raised.y === 2, 'Maj déplaçant horizontalement ou sans hauteur en vue de dessus');
          pointer(canvas, 'pointermove', x + 10, y - 50);
          const released = await savedProject();
          assert(released.boxes[1].z === 0 && released.boxes[1].x > raised.x, 'hauteur non remise au sol après relâchement de Maj');
          pointer(canvas, 'pointermove', x + 50, y - 70, { ctrlKey: true, shiftKey: true });
          pointer(canvas, 'pointerup', x + 50, y - 70);
          assert(JSON.stringify((await savedProject()).boxes) === JSON.stringify(released.boxes), 'Ctrl + Maj déplaçant les subs au lieu de la vue');
          el('view-top').click();
          pointer(canvas, 'dblclick', ...point(released.boxes[1].x + .25, 2.25));
          assert(doc.querySelector('input[name="placement-tool"][value="move"]').checked, 'double clic quittant le placement intégré');
          pointer(canvas, 'pointerdown', ...point(2.25, 2.25)); pointer(canvas, 'pointerup', ...point(2.25, 2.25));
          assert(doc.querySelector('input[name="placement-tool"][value="move"]').checked, 'nouvelle sélection restant en rotation');
          pointer(canvas, 'pointerdown', 5, 5); pointer(canvas, 'pointerup', 5, 5);
          assert(el('sub-placement').hidden, 'clic vide sans désélection');
        } finally { await upload(JSON.stringify(backup)); el('view-reset').click(); }
      });
      await testAsync('array : curseur d’espacement borné, alignement vertical et JSON conservé', async () => {
        const backup = await savedProject(), configured = JSON.parse(JSON.stringify(backup));
        configured.room = RoomShape.normalize({ x: 4, y: 4, z: 2.6, q: 20 });
        const b = { ...configured.boxes[0], w: .5, d: .5, h: .5, x: .5, y: .5, z: 0, angle: 0, arrayId: 9, locked: false,
          emitters: [{ face: 'front', x: .25, z: .25, diameter: 12 }] };
        configured.boxes = [b, { ...b, x: 1 }]; configured.microphone.enabled = false;
        try {
          await upload(JSON.stringify(configured));
          heatmapMode('vertical');
          assert(!el('sub-height-control').hidden && !el('vertical-slice-control').hidden, 'hauteur de l’array absente en coupe');
          input('sub-height', .2);
          const raised = await savedProject();
          assert(raised.boxes.every(box => near(box.z, .2, 1e-8)), 'curseur ne monte pas tout l’array en coupe');
          input('sub-height', 0); heatmapMode('volume');
          assert(!el('array-spacing-controls').hidden && el('array-axis').value === 'x', 'curseur absent ou mauvais axe initial');
          input('array-spacing', .2);
          let placed = await savedProject();
          assert(near(placed.boxes[1].x - placed.boxes[0].x - .5, .2, 1e-8), 'distance libre non appliquée');
          change('array-axis', 'z'); input('array-spacing', el('array-spacing').max);
          placed = await savedProject(); Acoustics.validate(placed);
          assert(near(placed.boxes[1].z + .5, 2.6, .0011) && placed.boxes[0].x === placed.boxes[1].x && placed.boxes.every(box => box.arrayId === 9), 'limite verticale ou centrage incorrect');
          await upload(JSON.stringify(placed));
          assert(JSON.stringify((await savedProject()).boxes) === JSON.stringify(placed.boxes), 'espacement perdu à la réouverture');
          el('lock-sub').click(); assert(el('array-spacing').disabled && el('array-axis').disabled, 'espacement modifiable malgré le verrouillage');
        } finally { heatmapMode('volume'); await upload(JSON.stringify(backup)); }
      });
      await testAsync('musique : volume indépendant, erreur explicite et traduction des commandes', async () => {
        const before = await savedProject(), audio = el('ambient-audio'), play = audio.play, volume = audio.volume;
        try {
          assert(audio.preload === 'none' && audio.loop && audio.paused, 'musique chargée ou démarrée automatiquement');
          input('ambient-volume', 37);
          assert(near(audio.volume, .37, 1e-10) && el('ambient-volume-value').value === '37 %', 'volume sans effet sur le lecteur');
          key('ArrowRight', {}, el('ambient-toggle')); key('Delete', {}, el('ambient-toggle'));
          audio.play = () => Promise.reject(new Error('Test audio'));
          el('ambient-toggle').click(); await new Promise(resolve => win.setTimeout(resolve, 0));
          assert(!el('ambient-error').hidden && /Lecture audio impossible/.test(el('ambient-error').textContent) && el('ambient-toggle').getAttribute('aria-pressed') === 'false', 'échec de lecture masqué ou fausse lecture active');
          win.I18n.setLanguage('en');
          assert(el('ambient-toggle').textContent === '▶ Play' && /Audio playback failed/.test(el('ambient-error').textContent), 'commandes ou erreur non traduites');
          assert(JSON.stringify(await savedProject()) === JSON.stringify(before), 'musique modifiant le projet');
        } finally {
          audio.play = play; audio.volume = volume; win.I18n.setLanguage('fr');
          el('ambient-error').textContent = ''; el('ambient-error').hidden = true;
        }
      });
    }
    test('éditeur réponse : poignée PEQ, désactivation et remise à plat', () => {
      el('edit-response').click(); el('response-add-filter').click();
      const plot = el('response-plot'), px = f => 60 + Math.log(f / 10) / Math.log(20) * 810;
      pointer(plot, 'pointerdown', px(50), 165);
      pointer(plot, 'pointermove', px(60), 165 - 6 / 12 * 135); pointer(plot, 'pointerup', px(60), 165 - 6 / 12 * 135);
      assert(Number(el('response-filters').querySelector('[data-key="frequency"]').value) === 60
        && Number(el('response-filters').querySelector('[data-key="gain"]').value) === 6, 'poignée PEQ sans effet');
      el('response-eq').checked = false; el('response-eq').dispatchEvent(new win.Event('change', { bubbles: true }));
      assert(el('response-filters').children.length === 1, 'désactivation ayant effacé les filtres');
      el('response-reset').click();
      assert(el('response-filters').children.length === 0 && el('response-mode').value === 'flat' && el('response-eq').checked, 'remise à plat incomplète');
      el('response-cancel').click();
    });
    test('interface arrays : dupliquer, attacher, déplacer, tourner, verrouiller et détacher', () => {
      el('duplicate-sub').click();
      assert(el('box-select').options.length === 2 && el('box-select').value === '1', 'duplication rapide absente');
      el('attach-array').click();
      assert(/Array A/.test(el('selection-status').textContent) && !el('detach-array').disabled, 'array non attaché');
      el('view-top').click(); key('ArrowRight'); change('box-select', 0);
      assert(near(Number(el('box-x').value), 310, 1e-6), 'clavier sans effet sur tout le groupe');
      key('ArrowLeft'); change('box-select', 1); el('view-reset').click();
      el('draw-box').click();
      assert(el('drawing-w').disabled, 'redimensionnement isolé possible dans un array');
      el('drawing-cancel').click();
      input('box-x', 900); change('box-select', 0);
      assert(near(Number(el('box-x').value), 400, 1e-6), 'translation du groupe non propagée');
      input('box-z', 200); input('box-angle', 90); change('box-select', 1);
      assert(near(Number(el('box-z').value), 200, 1e-6) && near(Number(el('box-y').value), 700, 1e-6) && Number(el('box-angle').value) === 90, 'hauteur ou rotation du groupe non propagée');
      el('lock-sub').click(); change('box-select', 0);
      assert(el('box-x').disabled && el('sub-placement').hidden, 'verrouillage non propagé');
      el('unlock-sub').click(); input('box-angle', 0); change('box-select', 1);
      el('detach-array').click();
      assert(el('detach-array').disabled && !/Array A/.test(el('selection-status').textContent), 'array non détaché');
      el('remove').click(); input('box-x', 300); input('box-y', 200); input('box-z', 0);
      assert(el('box-select').options.length === 1 && el('error').hidden, 'restauration après array incorrecte');
    });
    test('interface pièce : L et toit combinables, contrôles et annulation', () => {
      el('edit-room').click(); change('room-shape', 'l'); change('room-roof', 'gable');
      input('room-notch-x', 2000); input('room-notch-y', 2000); input('room-eave', 1800);
      assert(!el('notch-controls').hidden && !el('eave-control').hidden && /Pièce en L/.test(el('room-name').textContent) && el('error').hidden, 'forme non appliquée en prévisualisation');
      input('room-notch-x', 3900);
      assert(!el('room-dialog').querySelector('.config-error').hidden, 'branche trop étroite acceptée');
      el('room-cancel').click();
      assert(el('room-shape').value === 'rectangle' && el('room-roof').value === 'flat' && el('error').hidden, 'annulation de la géométrie sans effet');
    });
    test('interface : atteindre un coin puis repartir sans bloquer la scène', () => {
      const canvas = el('scene'), scale = 780 / 9, vertical = Math.hypot(.42, .86);
      el('view-top').click();
      doc.querySelector('input[name="placement-tool"][value="move"]').checked = true;
      const x = 500 + (.55 - 2) * scale, y = 355 + (.45 - 2.5) * vertical * scale;
      pointer(canvas, 'pointerdown', x, y); pointer(canvas, 'pointermove', x, y + 1000); pointer(canvas, 'pointerup', x, y + 1000);
      assert(near(Number(el('box-y').value), 4500, 1e-6) && el('error').hidden, 'arrêt au mur invalide');
      input('frequency', 60);
      assert(el('error').hidden && el('frequency-value').textContent === '60 Hz', 'configuration refusée après contact avec le mur');
      const atWall = 355 + (Number(el('box-y').value) / 1000 + .25 - 2.5) * vertical * scale;
      pointer(canvas, 'pointerdown', x, atWall); pointer(canvas, 'pointermove', x, atWall - 60); pointer(canvas, 'pointerup', x, atWall - 60);
      assert(Number(el('box-y').value) < 4400 && el('error').hidden, 'impossible de repartir du mur');
      pointer(canvas, 'pointerdown', 5, 5); pointer(canvas, 'pointerup', 5, 5);
      assert(el('sub-placement').hidden, 'désélection bloquée après déplacement');
      el('sub-list').querySelector('[data-edit-sub]').click();
      assert(el('sub-dialog').open, 'paramètres inaccessibles après contact avec le mur');
      el('sub-cancel').click(); input('box-y', 200); input('frequency', 50); el('view-reset').click();
      doc.querySelector('input[name="placement-tool"][value="move"]').checked = true;
    });
    test('interface : les paramètres restent accessibles pour corriger une position invalide', () => {
      input('box-y', 4500.000001);
      assert(!el('error').hidden, 'position hors limites acceptée');
      el('sub-list').querySelector('[data-edit-sub]').click();
      assert(el('sub-dialog').open && el('box-y').value === '4500.000001' && !el('sub-dialog').querySelector('.config-error').hidden, 'correction bloquée ou saisie invalide perdue');
      input('box-y', 200); el('sub-apply').click();
      assert(!el('sub-dialog').open && el('error').hidden, 'position corrigée refusée');
      input('room-x', 1000); el('edit-room').click();
      assert(el('room-dialog').open && el('room-x').value === '1000', 'paramètres de pièce inaccessibles ou saisie perdue');
      input('room-x', 4000); el('room-apply').click();
      assert(!el('room-dialog').open && el('error').hidden, 'pièce corrigée refusée');
    });
    test('interface : conversion de toutes les longueurs et aller-retour', () => {
      const expected = { 'room-x': 4000, 'room-y': 5000, 'room-z': 2600, 'box-w': 500, 'box-d': 500, 'box-h': 500, 'box-x': 300, 'box-y': 200, 'box-z': 0, 'driver-x': 250, 'driver-z': 250, 'slice': 1200 };
      for (const [id, value] of Object.entries(expected)) assert(near(Number(el(id).value), value, 1e-8), id + ' en mm');
      changeUnit('in');
      for (const [id, value] of Object.entries(expected)) assert(near(Number(el(id).value), value / 25.4, 1e-7), id + ' en pouces');
      assert(Array.from(doc.querySelectorAll('main .length-input select')).every(e => e.value === 'in' && e.options.length === 2), 'sélecteurs en pouces');
      input('box-w', 20); assert(el('error').hidden, 'saisie en pouces rejetée');
      for (let i = 0; i < 10; i++) { changeUnit('mm'); changeUnit('in'); }
      changeUnit('mm');
      assert(near(Number(el('box-w').value), 508, 1e-8), 'conversion ou dérive après aller-retours');
      input('box-w', 500);
      assert(el('error').hidden, 'retour à la dimension initiale');
    });
    test('interface : mètres et millimètres indépendants par champ', () => {
      fieldUnit('room-x', 'm'); fieldUnit('room-y', 'm'); fieldUnit('slice', 'm');
      assert(Number(el('room-x').value) === 4 && Number(el('room-y').value) === 5 && Number(el('slice').value) === 1.2, 'conversion en mètres');
      assert(Number(el('box-w').value) === 500 && el('box-w-unit').value === 'mm', 'unité des caissons modifiée');
      input('room-x', 4.2); input('box-w', 510);
      assert(el('error').hidden, 'saisie mixte métrique rejetée');
      fieldUnit('room-x', 'mm'); fieldUnit('box-w', 'm');
      assert(Number(el('room-x').value) === 4200 && Number(el('box-w').value) === .51, 'saisie mixte mal convertie');
      input('room-x', 4000); input('box-w', .5);
      fieldUnit('box-w', 'mm'); fieldUnit('room-y', 'mm'); fieldUnit('slice', 'mm');
    });
    test('interface : pieds et pouces indépendants par champ', () => {
      changeUnit('in');
      fieldUnit('room-x', 'ft'); fieldUnit('room-y', 'ft'); fieldUnit('slice', 'ft');
      assert(near(Number(el('room-x').value), 4 / .3048, 1e-8), 'conversion en pieds');
      assert(el('box-w-unit').value === 'in' && near(Number(el('box-w').value), .5 / .0254, 1e-8), 'pouces des caissons modifiés');
      input('room-x', 14); input('box-w', 20); input('slice', 4);
      assert(el('error').hidden, 'saisie mixte anglaise rejetée');
      fieldUnit('box-w', 'ft');
      assert(near(Number(el('box-w').value), 20 / 12, 1e-8), 'pouces vers pieds');
      changeUnit('mm');
      assert(near(Number(el('room-x').value), 4267.2, 1e-8) && Number(el('box-w').value) === 508 && Number(el('slice').value) === 1219.2, 'conversion des mesures mixtes');
      input('room-x', 4000); input('box-w', 500); input('slice', 1200);
    });
    test('interface : changement d’unité bloqué en cas de saisie invalide', () => {
      input('box-w', 50);
      assert(!el('error').hidden && /100 mm/.test(el('error').textContent), 'erreur ou bornes en mm absentes');
      changeUnit('in');
      assert(doc.querySelector('input[name="unit-system"][value="metric"]').checked && Number(el('box-w').value) === 50, 'saisie invalide perdue');
      fieldUnit('box-w', 'm');
      assert(el('box-w-unit').value === 'mm' && Number(el('box-w').value) === 50, 'changement local invalide accepté');
      input('box-w', 500);
      fieldUnit('box-w', 'm'); input('box-w', .05);
      assert(!el('error').hidden && /0.1 m/.test(el('error').textContent), 'bornes dans la mauvaise unité');
      input('box-w', .5); fieldUnit('box-w', 'mm');
    });
    test('interface : ajout, sélection, limites et correction', () => {
      assert(el('box-select').options.length === 1, 'état initial');
      el('add').click(); assert(el('box-select').options.length === 2, 'ajout');
      input('driver-fc', 0); assert(!el('error').hidden, 'erreur non affichée');
      input('driver-fc', 45); assert(el('error').hidden, 'erreur non effacée');
      input('frequency', 100); assert(el('frequency-value').textContent === '100 Hz', 'fréquence 100 Hz');
      input('frequency', 200);
      assert(el('frequency-value').textContent === '200 Hz' && el('error').hidden, 'fréquence 200 Hz inaccessible');
      const scale = doc.querySelector('.frequency-scale'), lastTick = scale.lastElementChild.getBoundingClientRect();
      assert(near(lastTick.left + lastTick.width / 2, scale.getBoundingClientRect().right, 1), 'graduation 200 Hz hors curseur');
      el('remove').click(); assert(el('box-select').options.length === 1, 'suppression');
    });
    test('interface : déplacement horizontal à la souris en pouces', () => {
      changeUnit('in');
      const canvas = el('scene'), rect = canvas.getBoundingClientRect();
      const r = { x: 4, y: 5, z: 2.6 }, yaw = -.55, c = Math.cos(yaw), s = Math.sin(yaw);
      const scale = Math.min(780 / (r.x + r.y), 570 / (.42 * (r.x + r.y) + .86 * r.z));
      const x = .55 - r.x / 2, y = .45 - r.y / 2, z = .5 - r.z / 2;
      const px = 500 + (c * x - s * y) * scale, py = 355 + (.42 * (s * x + c * y) - .86 * z) * scale;
      const clientX = rect.left + px * rect.width / canvas.width, clientY = rect.top + py * rect.height / canvas.height;
      canvas.setPointerCapture = () => {};
      function event(type, dx, dy) { canvas.dispatchEvent(new win.PointerEvent(type, { bubbles: true, button: 0, pointerId: 1, clientX: clientX + dx, clientY: clientY + dy })); }
      const before = Number(el('box-x').value);
      event('pointerdown', 0, 0); event('pointermove', 25, 0); event('pointerup', 25, 0);
      assert(Number(el('box-x').value) !== before, 'le caisson ne bouge pas');
      assert(el('error').hidden, 'déplacement invalide');
    });
    test('interface : saisie en pouces', () => {
      const before = Number(el('box-x').value);
      input('box-x', before + 1);
      assert(el('error').hidden, 'position en pouces rejetée');
      changeUnit('mm');
      assert(near(Number(el('box-x').value), (before + 1) * 25.4, 1e-6), 'position incorrectement convertie');
    });
    test('éditeur pièce : dessin, cotes indépendantes, annulation et application', () => {
      el('draw-room').click(); assert(el('drawing-dialog').open, 'fenêtre non ouverte');
      const plan = el('drawing-plan');
      pointer(plan, 'pointerdown', 461, 250); pointer(plan, 'pointermove', 529, 250); pointer(plan, 'pointerup', 529, 250);
      assert(Number(el('drawing-w').value) === 5000 && Number(el('drawing-d').value) === 5000, 'mur droit non déplacé indépendamment');
      assert(Number(el('room-x').value) === 4000, 'édition appliquée trop tôt');
      el('drawing-cancel').click(); assert(Number(el('room-x').value) === 4000, 'annulation sans effet');
      el('draw-room').click(); change('drawing-w-unit', 'm'); input('drawing-w', 4.1);
      el('drawing-apply').click();
      assert(!el('drawing-dialog').open && Number(el('room-x').value) === 4100, 'cote en mètres non appliquée');
      input('room-x', 4000);
    });
    test('éditeur caisson : disques, placement souris, chevauchement et annulation', () => {
      el('draw-box').click();
      assert(el('drawing-diameter').options.length === 29, 'diamètres de 2 à 30 indisponibles');
      change('drawing-diameter', 2);
      const face = el('drawing-face');
      pointer(face, 'pointerdown', 325, 220); pointer(face, 'pointermove', 389, 220); pointer(face, 'pointerup', 389, 220);
      assert(near(Number(el('drawing-u').value), 350, 1e-7), 'source non déplacée');
      el('drawing-add').click(); assert(el('drawing-emitter').options.length === 2, 'deuxième disque absent');
      input('drawing-u', 350); input('drawing-v', 250);
      el('drawing-apply').click();
      assert(el('drawing-dialog').open && /chevauchement/.test(el('drawing-error').textContent), 'chevauchement accepté');
      input('drawing-u', 100); input('drawing-v', 100);
      el('drawing-apply').click();
      assert(!el('drawing-dialog').open && el('emitter-select').options.length === 2, 'sources non appliquées');
      el('draw-box').click(); el('drawing-remove').click(); el('drawing-remove').click();
      assert(el('drawing-emitter').options.length === 1 && el('drawing-remove').disabled, 'dernier disque supprimé');
      el('drawing-cancel').click(); assert(el('emitter-select').options.length === 2, 'annulation du caisson sans effet');
    });
    test('éditeur caisson : plan et 30 pouces, face et limites', () => {
      el('draw-box').click();
      const plan = el('drawing-plan');
      pointer(plan, 'pointerdown', 90, 430); pointer(plan, 'pointermove', 440, 80); pointer(plan, 'pointerup', 440, 80);
      assert(Number(el('drawing-w').value) === 1000 && Number(el('drawing-d').value) === 1000, 'dessin du caisson ignoré');
      el('drawing-remove').click();
      change('drawing-face-select', 'top'); change('drawing-diameter', 30);
      input('drawing-u', 500); input('drawing-v', 500);
      el('drawing-apply').click();
      assert(!el('drawing-dialog').open && Number(el('box-w').value) === 1000 && el('emitter-face').value === 'top', 'caisson de 30 pouces non appliqué');
      el('draw-box').click(); input('drawing-w', 500); el('drawing-apply').click();
      assert(el('drawing-dialog').open && !el('drawing-error').hidden, 'disque dépassant du caisson accepté');
      input('drawing-w', -1);
      pointer(el('drawing-face'), 'pointerdown', 325, 220);
      assert(!el('drawing-error').hidden, 'dimensions négatives non signalées');
      el('drawing-cancel').click();
    });
    test('positionnement : rotation souris et conservation des sources', () => {
      input('box-x', 1200); input('box-y', 1200);
      const canvas = el('scene'), c = Math.cos(-.55), s = Math.sin(-.55), scale = 780 / 9;
      const radius = Math.max(Math.hypot(1, 1) / 2 + .15, 75 / scale);
      const point = angle => {
        const x = 1.7 + radius * Math.sin(angle * Math.PI / 180) - 2, y = 1.7 - radius * Math.cos(angle * Math.PI / 180) - 2.5;
        return [500 + (c * x - s * y) * scale, 355 + (.42 * (s * x + c * y) - .86 * (.5 - 1.3)) * scale];
      };
      pointer(canvas, 'pointerdown', ...point(0)); pointer(canvas, 'pointermove', ...point(90)); pointer(canvas, 'pointerup', ...point(90));
      assert(Number(el('box-angle').value) === 90 && el('error').hidden, 'rotation à 90° non appliquée');
      assert(el('emitter-select').options.length === 1 && el('emitter-diameter').value === '30', 'source perdue en rotation');
    });
    test('positionnement : poignée de rotation avec crans de 15° et passage à 180°', () => {
      const canvas = el('scene'), c = Math.cos(-.55), s = Math.sin(-.55), scale = 780 / 9;
      const radius = Math.max(Math.hypot(1, 1) / 2 + .15, 75 / scale);
      function ringPoint(angle) {
        const a = angle * Math.PI / 180, x = 1.7 + radius * Math.sin(a) - 2, y = 1.7 - radius * Math.cos(a) - 2.5;
        return [500 + (c * x - s * y) * scale, 355 + (.42 * (s * x + c * y) - .86 * (.5 - 1.3)) * scale];
      }
      pointer(canvas, 'pointerdown', ...ringPoint(90));
      pointer(canvas, 'pointermove', ...ringPoint(96));
      assert(Number(el('box-angle').value) === 90, 'petit mouvement sans cran');
      pointer(canvas, 'pointermove', ...ringPoint(106));
      assert(Number(el('box-angle').value) === 105, 'cran de 15° absent');
      pointer(canvas, 'pointermove', ...ringPoint(120));
      assert(Number(el('box-angle').value) === 120, 'la poignée ne suit pas le curseur');
      pointer(canvas, 'pointermove', ...ringPoint(179));
      assert(Number(el('box-angle').value) === -180, 'passage à 180° incorrect');
      pointer(canvas, 'pointermove', ...ringPoint(-164));
      assert(Number(el('box-angle').value) === -165, 'discontinuité au passage de 180°');
      pointer(canvas, 'pointerup', ...ringPoint(-164));
      pointer(canvas, 'pointermove', ...ringPoint(-120));
      assert(Number(el('box-angle').value) === -165, 'rotation après relâchement');
      assert(el('error').hidden, 'rotation invalide');
      input('box-angle', 90);
      pointer(canvas, 'pointerdown', ...ringPoint(90)); pointer(canvas, 'pointermove', ...ringPoint(106));
      const beforeOrbit = canvas.toDataURL();
      pointer(canvas, 'pointermove', ...ringPoint(140), { ctrlKey: true }); pointer(canvas, 'pointerup', ...ringPoint(140), { ctrlKey: true });
      assert(Number(el('box-angle').value) === 105 && canvas.toDataURL() !== beforeOrbit, 'Ctrl ne donne pas priorité à la caméra pendant la rotation par poignée');
      input('box-angle', 90); el('view-reset').click();
    });
    test('positionnement : ligne seule pour tourner, ancien cercle inactif et centre déplaçable', () => {
      el('view-top').click();
      const canvas = el('scene'), scale = 780 / 9, vertical = Math.hypot(.42, .86);
      const radius = Math.max(Math.hypot(1, 1) / 2 + .15, 75 / scale);
      const point = (angle, distance = radius) => [500 + (1.7 + distance * Math.sin(angle * Math.PI / 180) - 2) * scale,
        355 + (1.7 - distance * Math.cos(angle * Math.PI / 180) - 2.5) * vertical * scale];
      pointer(canvas, 'pointerdown', ...point(-90)); pointer(canvas, 'pointermove', ...point(-60)); pointer(canvas, 'pointerup', ...point(-60));
      assert(el('sub-placement').hidden && Number(el('box-angle').value) === 90, 'ancien cercle encore interactif');
      el('sub-list').querySelector('.sub-card').click();
      pointer(canvas, 'pointerdown', ...point(90, radius / 2)); pointer(canvas, 'pointermove', ...point(105, radius / 2)); pointer(canvas, 'pointerup', ...point(105, radius / 2));
      assert(Number(el('box-angle').value) === 105, 'ligne non utilisable pour tourner');
      const center = point(0, 0);
      pointer(canvas, 'pointerdown', ...center); pointer(canvas, 'pointermove', center[0] + 20, center[1]); pointer(canvas, 'pointerup', center[0] + 20, center[1]);
      assert(Number(el('box-angle').value) === 105 && Number(el('box-x').value) !== 1200, 'centre du sub tournant au lieu de se déplacer');
      input('box-x', 1200); input('box-y', 1200); input('box-angle', 90); el('view-reset').click();
    });
    test('positionnement : double-clic sélectionnant un autre caisson sans mode de rotation séparé', () => {
      el('add').click();
      doc.querySelector('input[name="placement-tool"][value="view"]').checked = true;
      const canvas = el('scene'), c = Math.cos(-.55), s = Math.sin(-.55), scale = 780 / 9;
      const x = 1.7 - 2, y = 1.7 - 2.5, z = .5 - 1.3;
      const px = 500 + (c * x - s * y) * scale, py = 355 + (.42 * (s * x + c * y) - .86 * z) * scale;
      pointer(canvas, 'dblclick', px, py);
      assert(el('box-select').value === '0' && el('sub-movement-tools').hidden, 'caisson non sélectionné ou sélecteur de modes visible');
      assert(el('sub-lock-actions').hidden, 'choix de verrouillage ouverts pendant la rotation');
      assert(Number(el('box-angle').value) === 90, 'le double-clic a changé l’angle');
      pointer(canvas, 'pointermove', px + 90, py);
      assert(Number(el('box-angle').value) === 90, 'rotation sans glisser');
      pointer(canvas, 'pointerdown', px, py); pointer(canvas, 'pointermove', px + 90, py); pointer(canvas, 'pointerup', px + 90, py);
      assert(Number(el('box-angle').value) === 90 && Number(el('box-x').value) !== 1200, 'le corps tourne au lieu de se déplacer');
      input('box-x', 1200); input('box-y', 1200); input('box-angle', 90); change('box-select', 1); el('remove').click();
    });
    test('positionnement : double-clic sur le fond ou avec saisie invalide', () => {
      const canvas = el('scene');
      doc.querySelector('input[name="placement-tool"][value="move"]').checked = true;
      pointer(canvas, 'dblclick', 5, 5);
      assert(doc.querySelector('input[name="placement-tool"][value="move"]').checked, 'le fond active la rotation');
      input('box-angle', 181); pointer(canvas, 'dblclick', 500, 355);
      assert(!el('error').hidden && el('box-angle').value === '181', 'saisie invalide perdue');
      assert(doc.querySelector('input[name="placement-tool"][value="move"]').checked, 'mode changé malgré la saisie invalide');
      input('box-angle', 90);
    });
    test('navigation : hauteur souris, limites sol et plafond', () => {
      const canvas = el('scene'), scale = 780 / 9;
      el('view-front').click();
      doc.querySelector('input[name="placement-tool"][value="raise"]').checked = true;
      const x = 500 + (1.7 - 2) * scale, y = 355 - (.25 - 1.3) * Math.hypot(.42, .86) * scale;
      pointer(canvas, 'pointerdown', x, y);
      pointer(canvas, 'pointermove', x, y - .5 * Math.hypot(.42, .86) * scale);
      assert(near(Number(el('box-z').value), 500, 1e-5), 'hauteur non modifiée');
      pointer(canvas, 'pointermove', x, y - 1000);
      assert(near(Number(el('box-z').value), 2100, 1e-5), 'plafond dépassé');
      pointer(canvas, 'pointermove', x, y + 1000); pointer(canvas, 'pointerup', x, y + 1000);
      assert(Number(el('box-z').value) === 0 && el('error').hidden, 'sol dépassé');
      el('view-reset').click();
    });
    test('navigation : zoom, panoramique et orbite verticale', () => {
      const canvas = el('scene'), initial = canvas.toDataURL();
      el('zoom-in').click(); assert(canvas.toDataURL() !== initial, 'zoom sans effet');
      el('view-reset').click();
      assert(canvas.toDataURL() === initial, 'recentrage non fidèle');
      canvas.dispatchEvent(new win.WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true }));
      assert(canvas.toDataURL() !== initial, 'zoom molette sans effet'); el('view-reset').click();
      doc.querySelector('input[name="placement-tool"][value="pan"]').checked = true;
      pointer(canvas, 'pointerdown', 500, 355); pointer(canvas, 'pointermove', 550, 385); pointer(canvas, 'pointerup', 550, 385);
      assert(canvas.toDataURL() !== initial, 'panoramique sans effet');
      el('view-reset').click();
      doc.querySelector('input[name="placement-tool"][value="view"]').checked = true;
      pointer(canvas, 'pointerdown', 5, 5, { ctrlKey: true }); pointer(canvas, 'pointermove', 5, 100, { ctrlKey: true }); pointer(canvas, 'pointerup', 5, 100, { ctrlKey: true });
      assert(canvas.toDataURL() !== initial, 'orbite verticale sans effet');
      for (const id of ['view-top', 'view-side', 'view-iso']) { el(id).click(); assert(el('error').hidden, 'vue invalide'); }
      el('view-reset').click();
      doc.querySelector('input[name="placement-tool"][value="move"]').checked = true;
    });
    test('navigation : orbite depuis un sub sans changer son placement dans la pièce', () => {
      const canvas = el('scene'), scale = 780 / 9;
      const before = ['box-x', 'box-y', 'box-z', 'box-angle'].map(id => el(id).value).join();
      for (const locked of [false, true]) {
        el('view-front').click();
        doc.querySelector('input[name="placement-tool"][value="view"]').checked = true;
        if (locked) el('lock-sub').click();
        const image = canvas.toDataURL(), x = 500 + (1.7 - 2) * scale, y = 355 - (.25 - 1.3) * Math.hypot(.42, .86) * scale;
        pointer(canvas, 'pointerdown', x, y, { ctrlKey: true });
        pointer(canvas, 'pointermove', x + 120, y - 45, { ctrlKey: true }); pointer(canvas, 'pointerup', x + 120, y - 45, { ctrlKey: true });
        assert(canvas.toDataURL() !== image, 'caméra immobile depuis le sub');
        assert(doc.querySelector('input[name="placement-tool"][value="view"]').checked, 'orbite remplacée par déplacement');
        assert(['box-x', 'box-y', 'box-z', 'box-angle'].map(id => el(id).value).join() === before, 'position ou angle du sub changé par la caméra');
        if (locked) el('unlock-sub').click();
      }
      el('view-reset').click();
    });
    test('navigation : Ctrl obligatoire et relâchement arrêtant immédiatement la rotation de vue', () => {
      const canvas = el('scene');
      doc.querySelector('input[name="placement-tool"][value="view"]').checked = true;
      pointer(canvas, 'pointerdown', 5, 5); pointer(canvas, 'pointerup', 5, 5);
      const initial = canvas.toDataURL();
      pointer(canvas, 'pointerdown', 5, 5); pointer(canvas, 'pointermove', 100, 60); pointer(canvas, 'pointerup', 100, 60);
      assert(canvas.toDataURL() === initial, 'vue tournée sans Ctrl');
      pointer(canvas, 'pointerdown', 5, 5, { ctrlKey: true }); pointer(canvas, 'pointermove', 100, 60, { ctrlKey: true });
      const turned = canvas.toDataURL(); assert(turned !== initial, 'Ctrl ne permet pas de tourner la vue');
      pointer(canvas, 'pointermove', 200, 100);
      assert(canvas.toDataURL() === turned, 'vue tournant après relâchement de Ctrl');
      pointer(canvas, 'pointerup', 200, 100); el('view-reset').click();
    });
    test('navigation : Ctrl prend la priorité sur un glissement de sub déjà commencé', () => {
      const canvas = el('scene'), scale = 780 / 9;
      const placement = () => ['box-x', 'box-y', 'box-z', 'box-angle'].map(id => el(id).value).join();
      for (const tool of ['move', 'raise', 'pan']) {
        el('view-front').click(); input('box-z', 500);
        doc.querySelector('input[name="placement-tool"][value="' + tool + '"]').checked = true;
        const x = 500 + (1.7 - 2) * scale, y = 355 - (.75 - 1.3) * Math.hypot(.42, .86) * scale;
        pointer(canvas, 'pointerdown', x, y); pointer(canvas, 'pointermove', x + 3, y - 3);
        const before = placement(), camera = el('cube-faces').style.transform;
        pointer(canvas, 'pointermove', x + 103, y - 33, { ctrlKey: true });
        assert(el('cube-faces').style.transform !== camera && placement() === before, tool + ' continuant à modifier le sub avec Ctrl');
        pointer(canvas, 'pointermove', x + 143, y - 53, { ctrlKey: true });
        assert(placement() === before, 'orbite modifiant le placement du sub');
        const turned = canvas.toDataURL();
        doc.dispatchEvent(new win.KeyboardEvent('keyup', { key: 'Control', bubbles: true }));
        pointer(canvas, 'pointermove', x + 173, y - 73); pointer(canvas, 'pointerup', x + 173, y - 73);
        assert(canvas.toDataURL() === turned && placement() === before, 'relâchement de Ctrl reprenant le geste du sub');
        input('box-x', 1200); input('box-y', 1200); input('box-z', 0); input('box-angle', 90);
      }
      el('view-reset').click();
    });
    test('navigation : Ctrl pressé après un clic sur le fond ou un sub verrouillé', () => {
      const canvas = el('scene'), scale = 780 / 9;
      const before = ['box-x', 'box-y', 'box-z', 'box-angle'].map(id => el(id).value).join();
      for (const locked of [false, true]) {
        el('view-front').click();
        change('box-select', 0);
        doc.querySelector('input[name="placement-tool"][value="view"]').checked = true;
        if (locked) el('lock-sub').click();
        const x = locked ? 500 + (1.7 - 2) * scale : 5, y = locked ? 355 - (.25 - 1.3) * Math.hypot(.42, .86) * scale : 5;
        const camera = el('cube-faces').style.transform;
        pointer(canvas, 'pointerdown', x, y); pointer(canvas, 'pointermove', x + 10, y + 5);
        assert(el('cube-faces').style.transform === camera, 'vue tournée sans Ctrl');
        pointer(canvas, 'pointermove', x + 90, y + 40, { ctrlKey: true }); pointer(canvas, 'pointerup', x + 90, y + 40);
        assert(el('cube-faces').style.transform !== camera && ['box-x', 'box-y', 'box-z', 'box-angle'].map(id => el(id).value).join() === before, 'Ctrl tardif inactif ou déplaçant un sub');
        if (locked) el('unlock-sub').click();
      }
      el('view-reset').click();
    });
    test('navigation : double-clic Ctrl sans rotation de caisson et bouton central conservé', () => {
      const canvas = el('scene'), scale = 780 / 9;
      el('view-front').click();
      const x = 500 + (1.7 - 2) * scale, y = 355 - (.25 - 1.3) * Math.hypot(.42, .86) * scale;
      doc.querySelector('input[name="placement-tool"][value="move"]').checked = true;
      pointer(canvas, 'dblclick', x, y, { ctrlKey: true });
      assert(doc.querySelector('input[name="placement-tool"][value="move"]').checked, 'double-clic Ctrl activant la rotation du caisson');
      const camera = el('cube-faces').style.transform, image = canvas.toDataURL();
      const before = ['box-x', 'box-y', 'box-z', 'box-angle'].map(id => el(id).value).join();
      pointer(canvas, 'pointerdown', x, y, { button: 1 });
      pointer(canvas, 'pointermove', x + 70, y + 20, { ctrlKey: true }); pointer(canvas, 'pointerup', x + 70, y + 20, { button: 1 });
      assert(el('cube-faces').style.transform === camera && canvas.toDataURL() !== image, 'Ctrl remplaçant le panoramique du bouton central');
      assert(['box-x', 'box-y', 'box-z', 'box-angle'].map(id => el(id).value).join() === before, 'panoramique déplaçant le sub');
      el('view-reset').click();
    });
    test('navigation : revenir des vues de dessus et dessous sans zone morte', () => {
      const canvas = el('scene');
      for (const direction of [-1, 1]) {
        el('view-reset').click();
        pointer(canvas, 'pointerdown', 5, 5, { ctrlKey: true });
        pointer(canvas, 'pointermove', 5, 5 + direction * 2000, { ctrlKey: true });
        const pole = canvas.toDataURL();
        pointer(canvas, 'pointermove', 5, 5 + direction * 1990, { ctrlKey: true });
        assert(canvas.toDataURL() !== pole, 'excès de glissement bloquant la sortie du plan');
        pointer(canvas, 'pointerup', 5, 5 + direction * 1990);
      }
      el('view-top').click();
      const top = canvas.toDataURL();
      pointer(canvas, 'pointerdown', 5, 5, { ctrlKey: true }); pointer(canvas, 'pointermove', 5, 15, { ctrlKey: true });
      assert(canvas.toDataURL() !== top && el('error').hidden, 'vue de dessus exacte impossible à quitter');
      pointer(canvas, 'pointerup', 5, 15); el('view-reset').click();
    });
    test('cube : six faces, pivots et retour en perspective sans déplacer les subs', () => {
      const canvas = el('scene'), before = ['box-x', 'box-y', 'box-z', 'box-angle'].map(id => el(id).value).join();
      el('view-reset').click(); const perspective = canvas.toDataURL();
      doc.querySelector('.cube-face[data-view="top"]').click(); const top = canvas.toDataURL();
      el('view-top').click(); assert(canvas.toDataURL() === top && top !== perspective, 'cube non relié aux vues existantes');
      for (const face of doc.querySelectorAll('.cube-face')) { face.click(); assert(el('error').hidden, 'vue du cube invalide'); }
      el('cube-turn-right').click(); const turned = el('cube-faces').style.transform;
      el('cube-turn-left').click(); assert(el('cube-faces').style.transform !== turned, 'pivots du cube sans effet');
      doc.querySelector('.cube-home').click();
      assert(canvas.toDataURL() === perspective && ['box-x', 'box-y', 'box-z', 'box-angle'].map(id => el(id).value).join() === before, 'cube déplaçant un sub ou retour perspective incorrect');
    });
    test('sélection : clic dans le vide puis resélection et verrouillage du sub', () => {
      const canvas = el('scene'), scale = 780 / 9;
      el('view-front').click();
      const x = 500 + (1.7 - 2) * scale, y = 355 - (.25 - 1.3) * Math.hypot(.42, .86) * scale;
      pointer(canvas, 'pointerdown', 5, 5); pointer(canvas, 'pointerup', 5, 5);
      assert(el('sub-placement').hidden && /Aucun sub/.test(el('selection-status').textContent), 'sub encore sélectionné');
      assert(doc.querySelector('input[name="placement-tool"][value="view"]').checked, 'mode de déplacement encore actif');
      pointer(canvas, 'pointerdown', x, y); pointer(canvas, 'pointerup', x, y);
      assert(!el('sub-placement').hidden && !el('sub-lock-actions').hidden && !el('lock-sub').disabled && el('unlock-sub').disabled, 'outils ou choix de verrouillage absents');
      const bounds = canvas.getBoundingClientRect();
      assert(el('sub-placement').getBoundingClientRect().right <= bounds.left, 'outils de positionnement non placés à gauche de la vue');
      el('lock-sub').click();
      assert(el('sub-placement').hidden && el('sub-lock-actions').hidden && el('sub-height').disabled && el('box-x').disabled, 'verrouillage incomplet');
      assert(!doc.querySelector('.camera-tools').hidden && doc.querySelector('input[name="placement-tool"][value="view"]').checked, 'navigation masquée ou mode de déplacement conservé');
      assert(canvas.getBoundingClientRect().left === bounds.left && canvas.getBoundingClientRect().width === bounds.width, 'la vue change de cadrage en masquant les outils');
      const before = ['box-x', 'box-y', 'box-z', 'box-angle'].map(id => el(id).value).join();
      for (const tool of ['move', 'raise']) {
        doc.querySelector('input[name="placement-tool"][value="' + tool + '"]').checked = true;
        pointer(canvas, 'pointerdown', x, y); pointer(canvas, 'pointermove', x + 80, y - 80); pointer(canvas, 'pointerup', x + 80, y - 80);
      }
      pointer(canvas, 'dblclick', x, y);
      assert(['box-x', 'box-y', 'box-z', 'box-angle'].map(id => el(id).value).join() === before, 'sub verrouillé déplacé');
      pointer(canvas, 'pointerdown', 5, 5); pointer(canvas, 'pointerup', 5, 5);
      pointer(canvas, 'pointerdown', x, y); pointer(canvas, 'pointerup', x, y);
      assert(!el('sub-lock-actions').hidden && el('lock-sub').disabled && !el('unlock-sub').disabled && el('sub-placement').hidden, 'verrouillage perdu ou outils visibles après resélection');
      el('unlock-sub').click();
      assert(!el('box-z').disabled && !el('sub-placement').hidden && el('sub-lock-actions').hidden, 'déverrouillage sans effet');
      doc.querySelector('input[name="placement-tool"][value="move"]').checked = true;
      pointer(canvas, 'pointerdown', x, y); pointer(canvas, 'pointermove', x + 10, y); pointer(canvas, 'pointerup', x + 10, y);
      assert(Number(el('box-x').value) !== 1200, 'sub déverrouillé immobile');
      input('box-x', 1200); el('view-reset').click();
    });
    test('sélection : choix contextuels fermés par Échap, clic ailleurs ou glissement', () => {
      const canvas = el('scene'), scale = 780 / 9;
      el('view-front').click();
      doc.querySelector('input[name="placement-tool"][value="view"]').checked = true;
      const x = 500 + (1.7 - 2) * scale, y = 355 - (.25 - 1.3) * Math.hypot(.42, .86) * scale;
      pointer(canvas, 'pointerdown', x, y); pointer(canvas, 'pointerup', x, y);
      assert(!el('sub-lock-actions').hidden, 'choix absents au clic sur le sub');
      doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      assert(el('sub-lock-actions').hidden && !el('sub-placement').hidden, 'Échap masque aussi les outils ou laisse les choix ouverts');
      pointer(canvas, 'pointerdown', x, y); pointer(canvas, 'pointerup', x, y);
      el('frequency').dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true }));
      assert(el('sub-lock-actions').hidden && !el('sub-placement').hidden, 'clic hors des choix sans effet');
      pointer(canvas, 'pointerdown', x, y); pointer(canvas, 'pointermove', x + 40, y); pointer(canvas, 'pointerup', x + 40, y);
      assert(el('sub-lock-actions').hidden, 'glissement confondu avec clic');
      input('box-x', 1200); el('view-reset').click();
    });
    test('hauteur visible : curseur dans toutes les vues et accès au glissement vertical', () => {
      const rail = el('sub-height-control').getBoundingClientRect(), view = doc.querySelector('.canvas-wrap').getBoundingClientRect();
      assert(!el('sub-height-control').hidden && rail.left >= view.right, 'curseur non placé à droite de la visualisation');
      el('view-top').click(); input('sub-height', .6);
      assert(Number(el('box-z').value) === 600 && /600 mm/.test(el('sub-height-value').textContent), 'curseur de hauteur sans effet');
      assert(Number(el('sub-height').max) === 2.1, 'limite du plafond incorrecte');
      el('raise-sub').click();
      assert(doc.querySelector('input[name="placement-tool"][value="raise"]').checked, 'outil hauteur inactif');
      const canvas = el('scene'), scale = 780 / 9;
      const x = 500 + (1.7 - 2) * scale, y = 355 - (.85 - 1.3) * Math.hypot(.42, .86) * scale;
      pointer(canvas, 'pointerdown', x, y); pointer(canvas, 'pointermove', x, y - 20); pointer(canvas, 'pointerup', x, y - 20);
      assert(Number(el('box-z').value) > 600 && el('error').hidden, 'vue de dessus non remplacée pour glissement vertical');
      el('raise-sub').click();
      assert(el('raise-sub').getAttribute('aria-pressed') === 'false' && doc.querySelector('input[name="placement-tool"][value="move"]').checked, 'réglage de hauteur impossible à quitter');
      input('sub-height', 0); el('view-reset').click();
    });
    test('clavier : déplacements, hauteur et arrêt aux limites sans blocage', () => {
      el('view-top').click();
      const tool = el('raise-sub'); tool.focus();
      assert(key('ArrowRight', {}, tool).defaultPrevented && doc.activeElement === tool, 'clavier inactif après utilisation des contrôles visibles');
      key('ArrowDown', { shiftKey: true });
      assert(near(Number(el('box-x').value), 1210, 1e-6) && near(Number(el('box-y').value), 1300, 1e-6), 'pas de 1 cm ou Maj de 10 cm incorrect : ' + el('box-x').value + ', ' + el('box-y').value);
      el('view-front').click(); key('ArrowUp');
      assert(near(Number(el('box-z').value), 10, 1e-6), 'flèche verticale sans effet en vue Face');
      input('box-x', 3000); key('ArrowRight');
      assert(near(Number(el('box-x').value), 3000, 1e-6) && el('error').hidden, 'mur franchi au clavier');
      key('ArrowLeft');
      assert(near(Number(el('box-x').value), 2990, 1e-6) && el('error').hidden, 'retour du mur bloqué');
      input('box-x', 1200); input('box-y', 1200); input('box-z', 0); el('view-reset').click();
    });
    test('clavier : pas de déplacement ni suppression pendant la saisie, verrouillé ou désélectionné', () => {
      const before = ['box-x', 'box-y', 'box-z', 'box-angle'].map(id => el(id).value).join(), count = el('sub-list').children.length;
      for (const target of [el('box-x'), doc.querySelector('input[name="heatmap-mode"]'), el('sub-height')]) {
        assert(!key('ArrowRight', {}, target).defaultPrevented && !key('Delete', {}, target).defaultPrevented, 'raccourci interceptant une saisie');
      }
      el('sub-list').querySelector('[data-edit-sub]').click();
      assert(!key('Delete').defaultPrevented && !key('ArrowUp').defaultPrevented, 'raccourci actif dans une fenêtre');
      el('sub-cancel').click(); el('lock-sub').click();
      key('ArrowRight'); key('Delete'); el('unlock-sub').click();
      pointer(el('scene'), 'pointerdown', 5, 5); pointer(el('scene'), 'pointerup', 5, 5);
      key('ArrowRight'); key('Delete'); change('box-select', 0);
      assert(!key('Delete', { ctrlKey: true }).defaultPrevented && !key('ArrowUp', { isComposing: true }).defaultPrevented, 'raccourci système ou composition intercepté');
      assert(el('sub-list').children.length === count && ['box-x', 'box-y', 'box-z', 'box-angle'].map(id => el(id).value).join() === before, 'sub protégé déplacé ou supprimé');
      el('view-reset').click();
    });
    setTimeout(async () => {
      test('interface : calcul affiché', () => assert(/modes/.test(el('calculation-status').textContent), el('calculation-status').textContent));
      test('interface : grille volumique et réglage d’opacité', () => {
        assert(/volume 3D/.test(el('calculation-status').textContent) && /20 × 16 × 12/.test(el('calculation-status').textContent), 'grille 3D non calculée');
        input('volume-opacity', 15);
        assert(el('volume-opacity-value').textContent === '15 %' && el('error').hidden, 'opacité non réglable');
      });
      change('box-select', 0);
      assert(!el('sub-height-control').hidden, 'hauteur du sub sélectionné non disponible');
      heatmapMode('slice');
      await new Promise(resolve => setTimeout(resolve, 200));
      test('interface : coupe horizontale disponible séparément', () => {
        assert(!el('slice-control').hidden && !el('slice-slider-control').hidden && el('vertical-slice-control').hidden
          && !el('opacity-control').hidden && !el('sub-height-control').hidden && !el('sub-placement').hidden
          && /coupe horizontale/.test(el('calculation-status').textContent), 'coupe non accessible ou sélection perdue');
      });
      await testAsync('interface : déplacer les deux plans sans ligne supplémentaire', async () => {
        const checkRails = slice => {
          const previousWidth = frame.width;
          try {
            for (const width of [1200, 390]) {
              frame.width = width;
              const rail = el(slice + '-control').getBoundingClientRect(), heightRail = el('sub-height-control').getBoundingClientRect();
              const view = doc.querySelector('.canvas-wrap').getBoundingClientRect();
              const slider = el(slice).getBoundingClientRect(), heightSlider = el('sub-height').getBoundingClientRect();
              assert((width > 560
                ? rail.left >= view.right && heightRail.left >= rail.right && slider.height > slider.width && heightSlider.height > heightSlider.width
                : rail.top >= view.bottom && heightRail.top >= rail.bottom && slider.width > slider.height && heightSlider.width > heightSlider.height)
                && rail.right <= win.innerWidth && heightRail.right <= win.innerWidth, 'curseurs mal placés à ' + width + ' px');
            }
          } finally { frame.width = previousWidth; }
        };
        checkRails('slice-slider');
        const originalCalculate = win.Acoustics.calculate, originalVerticalCalculate = win.Acoustics.calculateVertical;
        let recalculated = false;
        try {
          win.Acoustics.calculate = (...args) => { recalculated = true; return originalCalculate(...args); };
          win.Acoustics.calculateVertical = (...args) => { recalculated = true; return originalVerticalCalculate(...args); };
          const before = el('scene').toDataURL(), ctx = el('scene').getContext('2d'), fill = ctx.fill, alphas = [];
          try {
            ctx.fill = function (...args) { alphas.push(this.globalAlpha); return fill.apply(this, args); };
            input('volume-opacity', 25);
          } finally { ctx.fill = fill; }
          assert(alphas.includes(.25) && el('scene').toDataURL() !== before && !recalculated, 'opacité sans effet sur la coupe horizontale ou recalculée');
        } finally { win.Acoustics.calculate = originalCalculate; win.Acoustics.calculateVertical = originalVerticalCalculate; }
        const oldHeight = Number(el('slice-slider').value);
        input('slice-slider', el('slice-slider').max);
        assert(near(Number(el('slice-slider').value), Number(el('slice-slider').max), 1e-8), 'plafond non accessible');
        input('slice-slider', .6); await new Promise(resolve => setTimeout(resolve, 200));
        assert(near(Number(el('slice-slider').value), .6, 1e-8) && /coupe horizontale/.test(el('calculation-status').textContent), 'hauteur non appliquée');
        heatmapMode('vertical'); await new Promise(resolve => setTimeout(resolve, 200));
        assert(el('slice-control').hidden && el('slice-slider-control').hidden && !el('vertical-slice-control').hidden
          && !el('opacity-control').hidden && !el('sub-height-control').hidden && !el('sub-placement').hidden
          && /coupe verticale/.test(el('calculation-status').textContent), 'coupe verticale non accessible ou sélection perdue');
        checkRails('vertical-slice');
        const slicePosition = el('vertical-slice').value;
        const viewWidth = doc.querySelector('.canvas-wrap').getBoundingClientRect().width;
        pointer(el('scene'), 'pointerdown', 5, 5); pointer(el('scene'), 'pointerup', 5, 5);
        assert(el('sub-height-control').hidden && !el('vertical-slice-control').hidden
          && doc.querySelector('.canvas-wrap').getBoundingClientRect().width === viewWidth,
        'désélection ne masquant pas la hauteur ou changeant le cadrage en coupe');
        change('box-select', 0);
        assert(!el('sub-height-control').hidden && doc.querySelector('.canvas-wrap').getBoundingClientRect().width === viewWidth,
          'resélection sans hauteur ou changeant le cadrage en coupe');
        input('sub-height', .3);
        assert(Number(el('box-z').value) === 300 && el('vertical-slice').value === slicePosition,
          'hauteur du sub non ajustable indépendamment de la coupe');
        input('sub-height', 0);
        el('lock-sub').click();
        assert(el('sub-height-control').hidden && !el('vertical-slice-control').hidden, 'hauteur visible sur sub verrouillé ou coupe masquée');
        el('unlock-sub').click();
        assert(!el('sub-height-control').hidden, 'hauteur non restaurée au déverrouillage');
        await new Promise(resolve => setTimeout(resolve, 200));
        const opaque = el('scene').toDataURL(), ctx = el('scene').getContext('2d'), fill = ctx.fill, alphas = [];
        try {
          ctx.fill = function (...args) { alphas.push(this.globalAlpha); return fill.apply(this, args); };
          input('volume-opacity', 2);
        } finally { ctx.fill = fill; }
        assert(alphas.includes(.02) && el('scene').toDataURL() !== opaque, 'opacité sans effet sur la coupe verticale');
        const originalVertical = win.Acoustics.calculateVertical, positions = [];
        try {
          win.Acoustics.calculateVertical = (s, position) => {
            positions.push(position);
            return { nx: 1, ny: 1, nz: 1, orientation: 'vertical', position, values: [0], modes: 1 };
          };
          for (const x of [.8, 1, 1.2]) { input('vertical-slice', x); await new Promise(resolve => setTimeout(resolve, 40)); }
          assert(positions.join() === '0.8,1,1.2', 'coupe non actualisée pendant le glissement');
        } finally { win.Acoustics.calculateVertical = originalVertical; }
        const before = el('scene').toDataURL();
        input('vertical-slice', el('vertical-slice').max);
        assert(near(Number(el('vertical-slice').value), Number(el('vertical-slice').max), 1e-8), 'mur opposé inaccessible');
        input('vertical-slice', .7); await new Promise(resolve => setTimeout(resolve, 200));
        assert(near(Number(el('vertical-slice').value), .7, 1e-8) && el('scene').toDataURL() !== before
          && /coupe verticale/.test(el('calculation-status').textContent), 'coupe verticale non déplacée');
        heatmapMode('slice'); input('slice-slider', oldHeight);
        await new Promise(resolve => setTimeout(resolve, 200));
      });
      heatmapMode('volume');
      await new Promise(resolve => setTimeout(resolve, 200));
      test('interface : retour au volume complet', () => {
        assert(el('slice-control').hidden && !el('sub-height-control').hidden && el('slice-slider-control').hidden
          && el('vertical-slice-control').hidden && /20 × 16 × 12/.test(el('calculation-status').textContent), 'volume ou hauteur du sub non restauré');
        input('volume-opacity', 15);
      });
      await testAsync('carte : plage réglable, légende et recoloration sans recalcul', async () => {
        const originalSlice = win.Acoustics.calculate, originalVolume = win.Acoustics.calculateVolume;
        const ctx = el('scene').getContext('2d'), originalFill = ctx.fill;
        let calls = 0, colors = [];
        ctx.fill = function (...args) { colors.push(this.fillStyle); return originalFill.apply(this, args); };
        const fake = volume => {
          calls++;
          return { nx: 2, ny: 2, nz: volume ? 2 : 1, heights: volume ? [.5, 1.5] : [1.2],
            values: volume ? [-60, -30, -20, 0, -60, -30, -20, 0] : [-60, -30, -20, 0], modes: 1 };
        };
        win.Acoustics.calculate = () => fake(false);
        win.Acoustics.calculateVolume = () => fake(true);
        try {
          const ticks = [...doc.querySelectorAll('.heatmap-scale-tick')];
          const tickText = () => ticks.map(tick => tick.textContent).join('|');
          const ramp = doc.querySelector('.heatmap-scale-ramp'), rect = ramp.getBoundingClientRect();
          const horizontal = rect.width > rect.height;
          ticks.forEach((tick, i) => {
            const label = tick.getBoundingClientRect();
            const center = horizontal ? label.left + label.width / 2 : label.top + label.height / 2;
            const expected = horizontal ? rect.left + rect.width * i / 4 : rect.top + rect.height * i / 4;
            assert(near(center, expected, 1), 'graduation non alignée à la couleur ' + i);
          });
          assert(tickText() === '0|−7.5|−15|−22.5|−30', 'graduations initiales incorrectes');
          const gradient = win.getComputedStyle(ramp).backgroundImage;
          for (const color of ['rgb(235, 61, 56)', 'rgb(237, 207, 86)', 'rgb(88, 189, 173)', 'rgb(78, 168, 225)', 'rgb(203, 233, 255)'])
            assert(gradient.includes(color), 'couleur de la graduation absente : ' + color);
          const legend = doc.querySelector('.gradient'), gradientColors = element => win.getComputedStyle(element).backgroundImage.match(/rgb\([^)]+\)/g);
          assert(el('heatmap-floor').value === '-30' && el('heatmap-floor-legend').textContent === '−30 dB', 'plage par défaut modifiée');
          assert(el('heatmap-reverse').getAttribute('aria-pressed') === 'false', 'couleurs inversées par défaut');
          for (const mode of ['slice', 'volume']) {
            heatmapMode(mode);
            await new Promise(resolve => setTimeout(resolve, 200));
            const before = calls;
            colors = []; input('heatmap-floor', -60);
            assert(el('heatmap-floor-value').textContent === '−60 dB' && el('heatmap-floor-legend').textContent === '−60 dB'
              && colors.includes('#cbe9ff') && colors.includes('#58bdad') && colors.includes('#eb3d38'), 'couleurs ou légende incorrectes à −60 dB : ' + mode);
            assert(tickText() === '0|−15|−30|−45|−60', 'graduations incorrectes à −60 dB');
            const reverseShades = { '#cbe9ff': '#eb3d38', '#58bdad': '#58bdad', '#bbc973': '#51afd0', '#eb3d38': '#cbe9ff' };
            const originalShades = colors.filter(c => Object.prototype.hasOwnProperty.call(reverseShades, c));
            const originalRamp = gradientColors(ramp), originalLegend = gradientColors(legend);
            assert(originalShades.includes('#bbc973'), 'niveau intermédiaire absent : ' + mode);
            colors = []; el('heatmap-reverse').click();
            const reversedShades = colors.filter(c => Object.values(reverseShades).includes(c));
            assert(el('heatmap-reverse').getAttribute('aria-pressed') === 'true'
              && JSON.stringify(reversedShades) === JSON.stringify(originalShades.map(c => reverseShades[c]))
              && JSON.stringify(gradientColors(ramp)) === JSON.stringify([...originalRamp].reverse())
              && JSON.stringify(gradientColors(legend)) === JSON.stringify([...originalLegend].reverse())
              && tickText() === '0|−15|−30|−45|−60' && calls === before, 'inversion de la carte ou des légendes incorrecte : ' + mode);
            input('heatmap-floor', -23);
            assert(tickText() === '0|−5.75|−11.5|−17.25|−23' && el('heatmap-reverse').getAttribute('aria-pressed') === 'true'
              && calls === before, 'réglage de plage annulant l’inversion : ' + mode);
            input('heatmap-floor', -60); colors = []; el('heatmap-reverse').click();
            assert(el('heatmap-reverse').getAttribute('aria-pressed') === 'false'
              && JSON.stringify(colors.filter(c => Object.prototype.hasOwnProperty.call(reverseShades, c))) === JSON.stringify(originalShades)
              && JSON.stringify(gradientColors(ramp)) === JSON.stringify(originalRamp)
              && JSON.stringify(gradientColors(legend)) === JSON.stringify(originalLegend) && calls === before, 'retour aux couleurs initiales incorrect : ' + mode);
            colors = []; input('heatmap-floor', -20);
            assert(el('heatmap-floor-legend').textContent === '−20 dB' && colors.includes('#cbe9ff') && colors.includes('#eb3d38')
              && !colors.includes('#58bdad') && calls === before, 'écrêtage incorrect ou calcul relancé : ' + mode);
            assert(tickText() === '0|−5|−10|−15|−20', 'graduations incorrectes à −20 dB');
            input('heatmap-floor', -23);
            assert(tickText() === '0|−5.75|−11.5|−17.25|−23' && calls === before, 'graduations intermédiaires incorrectes');
            input('heatmap-floor', -30);
          }
          win.I18n.setLanguage('en');
          assert(/Map lower limit/.test(el('heatmap-floor').parentElement.textContent) && /Dips ≤/.test(el('heatmap-floor-legend').parentElement.textContent)
            && el('heatmap-floor-legend').textContent === '−30 dB' && doc.querySelector('.heatmap-scale').getAttribute('aria-label') === 'Map scale in relative decibels'
            && doc.querySelector('.heatmap-scale strong').textContent === 'relative dB' && el('heatmap-reverse').textContent === 'Reverse colors', 'réglage ou légende non traduits');
          win.I18n.setLanguage('fr');
          assert(/Limite basse de la carte/.test(el('heatmap-floor').parentElement.textContent) && /Creux ≤/.test(el('heatmap-floor-legend').parentElement.textContent), 'retour au français incorrect');
        } finally {
          if (el('heatmap-reverse').getAttribute('aria-pressed') === 'true') el('heatmap-reverse').click();
          ctx.fill = originalFill;
          win.Acoustics.calculate = originalSlice; win.Acoustics.calculateVolume = originalVolume;
          input('heatmap-floor', -30); heatmapMode('volume');
        }
      });
      async function savedProject() {
        let blob;
        const originalCreateURL = win.URL.createObjectURL, originalClick = win.HTMLAnchorElement.prototype.click;
        try {
          win.URL.createObjectURL = value => { blob = value; return 'blob:test'; };
          win.HTMLAnchorElement.prototype.click = () => {};
          el('save').click();
        } finally { win.URL.createObjectURL = originalCreateURL; win.HTMLAnchorElement.prototype.click = originalClick; }
        return blob ? JSON.parse(await blob.text()) : null;
      }
      const upload = async content => {
        const transfer = new win.DataTransfer();
        transfer.items.add(new win.File([content], 'projet.json', { type: 'application/json' }));
        el('load').files = transfer.files;
        const file = el('load').files[0];
        let finished;
        const read = new Promise(resolve => { finished = resolve; });
        const originalText = file.text.bind(file);
        file.text = async () => { const text = await originalText(); finished(); return text; };
        el('load').dispatchEvent(new win.Event('change', { bubbles: true }));
        await read;
        await Promise.resolve();
      };
      await testAsync('crossovers : réglage indépendant, édition et sauvegarde JSON', async () => {
        const backup = await savedProject();
        try {
          el('sub-list').querySelector('[data-edit-sub]').click(); el('edit-response').click();
          const before = el('response-plot').toDataURL();
          change('crossover-mode', 'lowpass');
          assert(el('crossover-high').hidden && !el('crossover-low').hidden, 'passe-bas incorrect');
          change('crossover-mode', 'highpass');
          assert(!el('crossover-high').hidden && el('crossover-low').hidden, 'passe-haut incorrect');
          change('crossover-mode', 'bandpass');
          assert(!el('crossover-high').hidden && !el('crossover-low').hidden, 'deux extrémités absentes');
          change('crossover-high-frequency', 35);
          change('crossover-high-type', 'linkwitz-riley');
          change('crossover-high-slope', 300);
          change('crossover-low-frequency', 100);
          change('crossover-low-slope', 18);
          assert(el('response-plot').toDataURL() !== before && el('crossover-high-slope').options.length === 25
            && el('crossover-low-slope').options.length === 50, 'courbe ou pentes indisponibles');
          change('crossover-high-frequency', 120); el('response-apply').click();
          assert(el('response-dialog').open && !el('response-error').hidden, 'coupures inversées acceptées');
          change('crossover-high-frequency', 35); el('response-apply').click(); el('sub-apply').click();
          const saved = await savedProject(), c = saved.boxes[0].driver.response.crossover;
          assert(c.mode === 'bandpass' && c.high.type === 'linkwitz-riley' && c.high.slope === 300 && c.high.frequency === 35
            && c.low.type === 'butterworth' && c.low.slope === 18 && c.low.frequency === 100, 'réglages perdus');
          win.dispatchEvent(new win.Event('pagehide'));
          assert(JSON.stringify(JSON.parse(win.localStorage.getItem('subwoofer-room.project.v2')).boxes[0].driver.response.crossover) === JSON.stringify(c),
            'crossover absent de la sauvegarde locale');
          await upload(JSON.stringify(saved));
          el('sub-list').querySelector('[data-edit-sub]').click(); el('edit-response').click();
          assert(el('crossover-mode').value === 'bandpass' && Number(el('crossover-high-slope').value) === 300,
            'crossover non restauré');
          change('crossover-mode', 'off');
          assert(el('crossover-high').hidden && el('crossover-low').hidden, 'crossover désactivé encore visible');
          el('response-cancel').click(); el('sub-cancel').click();
          assert(JSON.stringify((await savedProject()).boxes[0].driver.response.crossover) === JSON.stringify(c),
            'annulation du crossover ignorée');
          el('sub-list').querySelector('[data-edit-sub]').click(); el('edit-response').click();
          win.I18n.setLanguage('en');
          assert(el('crossover-mode').parentElement.textContent.includes('Crossover type')
            && el('crossover-high').querySelector('h4').textContent === 'High-pass', 'traduction absente');
          win.I18n.setLanguage('fr'); el('response-reset').click(); el('response-apply').click(); el('sub-apply').click();
          assert(!(await savedProject()).boxes[0].driver.response.crossover, 'remise à plat conservant le crossover');
        } finally {
          win.I18n.setLanguage('fr');
          if (el('response-dialog').open) el('response-cancel').click();
          if (el('sub-dialog').open) el('sub-cancel').click();
          await upload(JSON.stringify(backup));
        }
      });
      await testAsync('gain global : réglage indépendant près de la réponse et conservation', async () => {
        const backup = await savedProject(), configured = JSON.parse(JSON.stringify(backup)), box = rigidScene().boxes[0];
        configured.room = RoomShape.normalize({ x: 4, y: 4, z: 2.6, q: 20 });
        configured.boxes = [{ ...JSON.parse(JSON.stringify(box)), x: .3, y: .3 },
          { ...JSON.parse(JSON.stringify(box)), x: 2, y: 2 }];
        configured.microphone.enabled = false;
        try {
          await upload(JSON.stringify(configured));
          el('sub-list').children[0].querySelector('[data-edit-sub]').click();
          assert(el('driver-gain').parentElement.nextElementSibling.nextElementSibling === el('driver-preset').parentElement,
            'réglage de gain absent juste au-dessus de la réponse');
          input('driver-gain', -18); el('sub-apply').click();
          el('sub-list').children[1].querySelector('[data-edit-sub]').click();
          input('driver-gain', 18); el('sub-apply').click();
          const saved = await savedProject();
          assert(saved.boxes[0].driver.gain === -18 && saved.boxes[1].driver.gain === 18,
            'gains des deux subs incorrects ou partagés');
          const low = Acoustics.response(saved.boxes[0].driver, 50), high = Acoustics.response(saved.boxes[1].driver, 50);
          assert(near(20 * Math.log10(Math.hypot(...high) / Math.hypot(...low)), 36, 1e-10), 'gain non appliqué au calcul');
          await upload(JSON.stringify(saved));
          el('sub-list').children[0].querySelector('[data-edit-sub]').click();
          assert(Number(el('driver-gain').value) === -18, 'gain perdu à la réouverture');
          input('driver-gain', 0); el('sub-cancel').click();
          assert((await savedProject()).boxes[0].driver.gain === -18, 'annulation du gain ignorée');
          win.I18n.setLanguage('en');
          assert(el('driver-gain').parentElement.textContent.trim() === 'Subwoofer overall gain (dB)', 'étiquette anglaise absente');
        } finally {
          if (el('sub-dialog').open) el('sub-cancel').click();
          win.I18n.setLanguage('fr'); await upload(JSON.stringify(backup));
        }
      });
      await testAsync('projet : nom, fichier JSON, import et sauvegarde locale', async () => {
        const backup = await savedProject(), originalCreateURL = win.URL.createObjectURL, originalClick = win.HTMLAnchorElement.prototype.click;
        const filename = () => {
          let result;
          win.URL.createObjectURL = () => 'blob:test';
          win.HTMLAnchorElement.prototype.click = function () { result = this.download; };
          try { el('save').click(); return result; }
          finally { win.URL.createObjectURL = originalCreateURL; win.HTMLAnchorElement.prototype.click = originalClick; }
        };
        try {
          const legacy = { ...backup }; delete legacy.name;
          await upload(JSON.stringify(legacy));
          assert(el('project-name').value === '' && filename() === 'caissons-en-piece.json', 'ancien projet ou nom par défaut incorrect');
          input('project-name', 'Salle été : 1.json');
          assert(filename() === 'Salle été - 1.json' && (await savedProject()).name === 'Salle été : 1.json', 'nom ou fichier exporté incorrect');
          win.dispatchEvent(new win.Event('pagehide'));
          const memory = memoryStorage(), target = document.createElement('iframe');
          memory.setItem('subwoofer-room.project.v2', win.localStorage.getItem('subwoofer-room.project.v2'));
          document.body.appendChild(target);
          try {
            await loadApplication(target, memory, true);
            assert(target.contentDocument.getElementById('project-name').value === 'Salle été : 1.json', 'nom perdu au rechargement local');
          } finally { fixtureStores.delete(target.dataset.storageId); target.remove(); }
          const named = await savedProject();
          await upload(JSON.stringify(legacy)); await upload(JSON.stringify(named));
          assert(el('project-name').value === named.name, 'nom perdu à l’import JSON');
          await upload(JSON.stringify({ ...named, name: 7 }));
          assert(!el('error').hidden && el('project-name').value === named.name, 'nom invalide accepté ou projet remplacé');
          input('project-name', 'CON'); assert(filename() === '_CON.json', 'nom réservé non adapté');
          input('project-name', ''); assert(filename() === 'caissons-en-piece.json' && !('name' in await savedProject()), 'nom effacé non conservé');
          win.I18n.setLanguage('en');
          assert(el('project-name').parentElement.textContent.trim() === 'Project name', 'étiquette anglaise absente');
          win.I18n.setLanguage('fr');
        } finally { win.I18n.setLanguage('fr'); await upload(JSON.stringify(backup)); }
      });
      const uploadCsv = async content => {
        const transfer = new win.DataTransfer();
        transfer.items.add(new win.File([content], 'reponse.csv', { type: 'text/csv' }));
        el('response-file').files = transfer.files;
        const file = el('response-file').files[0], original = file.text.bind(file);
        let finished;
        const read = new Promise(resolve => { finished = resolve; });
        file.text = async () => { const text = await original(); finished(); return text; };
        el('response-file').dispatchEvent(new win.Event('change', { bubbles: true }));
        await read; await Promise.resolve();
      };
      async function mouseFixture(storage = memoryStorage()) {
        const fixture = document.createElement('iframe');
        fixture.width = 400; fixture.height = 320; fixture.title = 'Test de la souris';
        document.body.appendChild(fixture);
        const w = fixture.contentWindow, d = fixture.contentDocument;
        Object.defineProperty(w, 'localStorage', { value: storage });
        d.documentElement.lang = 'fr';
        let hidden = false, now = 0, id = 0, random = .5;
        const timers = new Map();
        Object.defineProperty(d, 'hidden', { get: () => hidden });
        w.Math.random = () => random;
        w.matchMedia = () => ({ matches: false });
        w.setTimeout = (callback, delay) => { const key = ++id; timers.set(key, { callback, at: now + delay }); return key; };
        w.clearTimeout = key => timers.delete(key);
        const configurator = d.createElement('aside'); configurator.className = 'configurator';
        for (const [left, top, width, height] of [[100, 40, 100, 60], [280, 220, 90, 60]]) {
          const box = d.createElement('div'); box.className = 'scene-card';
          Object.assign(box.style, { position: 'fixed', left: left + 'px', top: top + 'px', width: width + 'px', height: height + 'px', margin: '0' });
          configurator.appendChild(box);
        }
        d.body.appendChild(configurator);
        const viewer = d.createElement('div'); viewer.className = 'canvas-wrap';
        Object.assign(viewer.style, { position: 'fixed', left: '160px', top: '125px', width: '200px', height: '80px' });
        d.body.appendChild(viewer);
        d.body.appendChild(el('audio-mouse').cloneNode(true));
        const storageStatus = d.createElement('small'); storageStatus.id = 'mouse-storage-status'; storageStatus.hidden = true; d.body.appendChild(storageStatus);
        const modal = d.createElement('dialog'); d.body.appendChild(modal);
        const style = d.createElement('link');
        style.rel = 'stylesheet'; style.href = new URL('../css/style.css', location.href).href;
        const script = d.createElement('script'); script.src = new URL('../js/mouse.js', location.href).href;
        try {
          await new Promise((resolve, reject) => {
            style.onload = resolve; style.onerror = () => reject(new Error('Styles de la souris indisponibles.'));
            d.head.appendChild(style);
          });
          await new Promise((resolve, reject) => {
            script.onload = resolve; script.onerror = () => reject(new Error('Script de la souris indisponible.'));
            d.body.appendChild(script);
          });
        } catch (error) { fixture.remove(); throw error; }
        return {
          w, d, modal, viewer, configurator, host: d.getElementById('audio-mouse'), button: d.getElementById('mouse-button'), bubble: d.getElementById('mouse-joke'),
          next: () => timers.size ? Math.min(...Array.from(timers.values(), t => t.at)) - now : null,
          random: value => { random = value; },
          visibility: value => { hidden = value; d.dispatchEvent(new w.Event('visibilitychange')); },
          advance(ms) {
            const end = now + ms;
            let calls = 0;
            while (timers.size) {
              const [key, timer] = Array.from(timers).sort((a, b) => a[1].at - b[1].at)[0];
              if (timer.at > end) break;
              if (++calls > 1000) throw new Error('Boucle de temporisation de la souris.');
              now = timer.at; timers.delete(key); timer.callback();
            }
            now = end;
          },
          close: () => fixture.remove()
        };
      }
      await testAsync('souris : positions variées, fuite derrière les outils sans traverser la vue', async () => {
        const f = await mouseFixture();
        try {
          const positions = new Set(), directions = new Set();
          for (const random of [0, .4, .999]) {
            f.random(random); f.visibility(false);
            assert(f.next() >= 45000 && f.next() <= 90000 && f.host.hidden, 'apparition trop fréquente ou immédiate');
            f.advance(f.next());
            const duration = f.next();
            assert(!f.host.hidden && f.host.dataset.phase === 'peeking' && duration >= 3000 && duration <= 5000, 'fenêtre de capture hors de 3–5 secondes');
            const size = f.button.getBoundingClientRect();
            assert(near(size.width, 72 / 3, .02) && near(size.height, 56 / 3, .02), 'taille de la souris différente du tiers demandé');
            const actor = f.d.getElementById('mouse-actor'), r = actor.getBoundingClientRect(), view = f.viewer.getBoundingClientRect();
            const escape = Number.parseFloat(f.button.style.getPropertyValue('--escape-x')), end = r.left + escape;
            const route = { left: Math.min(r.left, end), right: Math.max(r.right, end + r.width), top: r.top, bottom: r.bottom };
            const target = f.d.elementFromPoint(end + r.width / 2, r.top + r.height / 2);
            assert(Array.from(f.configurator.querySelectorAll('.scene-card')).some(box => box.contains(target)), 'la souris ne se cache pas derrière une boîte');
            assert(route.left >= 0 && route.right <= f.w.innerWidth && route.top >= 0 && route.bottom <= f.w.innerHeight, 'trajet hors de l’écran');
            assert(route.right <= view.left || route.left >= view.right || route.bottom <= view.top || route.top >= view.bottom, 'trajet dans la visualisation');
            const track = f.d.getElementById('mouse-track').getBoundingClientRect();
            assert(end + r.width <= track.left || end >= track.right, 'la souris ne disparaît pas derrière la boîte');
            positions.add(Math.round(r.top)); directions.add(Math.sign(escape));
            f.advance(duration - 1); assert(f.host.dataset.phase === 'peeking', 'souris partie trop tôt');
            f.advance(1);
            assert(f.host.dataset.phase === 'fleeing' && f.bubble.hidden, 'fuite absente');
            f.advance(f.next()); assert(f.host.hidden && f.host.dataset.phase === 'waiting', 'souris encore visible après la fuite');
          }
          assert(positions.size > 1 && directions.size === 2, 'positions ou directions insuffisamment variées');
          f.advance(f.next()); f.button.click();
          const bubble = f.bubble.getBoundingClientRect();
          assert(bubble.top >= 0 && bubble.bottom <= f.w.innerHeight && bubble.left >= 0 && bubble.right <= f.w.innerWidth, 'bulle hors de l’écran');
          f.bubble.dispatchEvent(new f.w.Event('scroll'));
          assert(!f.host.hidden && f.host.dataset.phase === 'speaking', 'lecture interrompue en faisant défiler la bulle');
          f.w.dispatchEvent(new f.w.Event('scroll'));
          assert(f.host.hidden && f.next() >= 45000, 'souris persistante après défilement');
          f.configurator.hidden = true; f.advance(f.next());
          assert(f.host.hidden && f.next() >= 45000, 'apparition sans cachette visible');
        } finally { f.close(); }
      });
      await testAsync('souris : 120 blagues bilingues sans répétition et temps de lecture proportionnel', async () => {
        const f = await mouseFixture(), french = new Set(), english = new Set();
        let shortest = Infinity, longest = 0, last;
        try {
          for (let i = 0; i < 121; i++) {
            f.advance(f.next()); f.d.documentElement.lang = 'fr';
            f.button.click();
            const phrase = f.bubble.textContent, reading = f.next();
            assert(!f.bubble.hidden && f.host.dataset.phase === 'speaking', 'clic sans blague');
            assert(reading === Math.max(4000, 2000 + phrase.trim().split(/\s+/u).length * 350), 'temps de lecture incorrect');
            if (i < 120) french.add(phrase);
            else assert(phrase !== last, 'répétition immédiate au renouvellement de la collection');
            last = phrase; shortest = Math.min(shortest, reading); longest = Math.max(longest, reading);
            f.button.click(); assert(f.bubble.textContent === phrase && f.next() === reading, 'double clic remplaçant la blague ou son délai');
            f.advance(reading - 1); assert(!f.bubble.hidden, 'bulle fermée avant la fin de lecture');
            f.d.documentElement.lang = 'en'; f.d.dispatchEvent(new f.w.Event('languagechange'));
            if (i < 120) english.add(f.bubble.textContent);
            assert(f.bubble.textContent !== phrase && f.next() >= 4000, 'blague non traduite ou délai non renouvelé');
            f.advance(f.next()); assert(f.bubble.hidden && f.host.dataset.phase === 'fleeing', 'bulle persistante à la fin de lecture');
            f.advance(f.next());
          }
          assert(french.size === 120 && english.size === 120 && longest > shortest, 'collection incomplète ou temps fixe');
        } finally { f.close(); }
      });
      await testAsync('souris : historique repris après rechargement, stockage refusé signalé', async () => {
        const storage = memoryStorage(), heard = new Set();
        for (let i = 0; i < 3; i++) {
          const f = await mouseFixture(storage);
          try {
            f.advance(f.next()); f.button.click();
            assert(!heard.has(f.bubble.textContent), 'première blague répétée après rechargement');
            heard.add(f.bubble.textContent);
          } finally { f.close(); }
        }
        const blocked = memoryStorage(); blocked.setItem = () => { throw new Error('Storage blocked'); };
        const f = await mouseFixture(blocked);
        try {
          f.advance(f.next()); f.button.click();
          assert(!f.bubble.hidden && !f.d.getElementById('mouse-storage-status').hidden, 'échec du stockage masqué ou souris arrêtée');
        } finally { f.close(); }
      });
      await testAsync('persistance : JSON restauré, modifications validées et annulation conservées', async () => {
        const storage = memoryStorage(), key = 'subwoofer-room.project.v2', backup = await savedProject();
        storage.setItem(key, JSON.stringify(backup));
        const fixture = document.createElement('iframe'); document.body.appendChild(fixture);
        try {
          await loadApplication(fixture, storage);
          let d = fixture.contentDocument, w = fixture.contentWindow;
          assert(Number(d.getElementById('room-q').value) === backup.room.q && /restored/.test(d.getElementById('storage-status').textContent), 'projet local non restauré');
          const frequency = d.getElementById('frequency'); frequency.value = 73; frequency.dispatchEvent(new w.Event('input', { bubbles: true }));
          w.dispatchEvent(new w.Event('pagehide'));
          let saved = JSON.parse(storage.getItem(key));
          assert(saved.frequency === 73 && JSON.stringify(saved.boxes) === JSON.stringify(backup.boxes), 'dernière modification ou sources perdues');
          d.getElementById('edit-room').click();
          const q = d.getElementById('room-q'); q.value = 33; q.dispatchEvent(new w.Event('input', { bubbles: true }));
          w.dispatchEvent(new w.Event('pagehide'));
          assert(JSON.parse(storage.getItem(key)).room.q === backup.room.q, 'brouillon de fenêtre enregistré avant Appliquer');
          d.getElementById('room-cancel').click();
          await loadApplication(fixture, storage); d = fixture.contentDocument; w = fixture.contentWindow;
          assert(Number(d.getElementById('frequency').value) === 73 && Number(d.getElementById('room-q').value) === backup.room.q, 'rechargement ou annulation non conservé');
          d.getElementById('frequency').value = 74; d.getElementById('frequency').dispatchEvent(new w.Event('input', { bubbles: true }));
          await new Promise(resolve => setTimeout(resolve, 350));
          assert(JSON.parse(storage.getItem(key)).frequency === 74, 'sauvegarde automatique différée absente');
        } finally { fixtureStores.delete(fixture.dataset.storageId); fixture.remove(); }
      });
      await testAsync('persistance : copie corrompue préservée et stockage refusé signalé', async () => {
        const storage = memoryStorage(), key = 'subwoofer-room.project.v2';
        storage.setItem(key, '{');
        const fixture = document.createElement('iframe'); document.body.appendChild(fixture);
        try {
          await loadApplication(fixture, storage);
          let d = fixture.contentDocument, w = fixture.contentWindow;
          assert(/Unable to restore/.test(d.getElementById('storage-status').textContent), 'copie corrompue ignorée silencieusement');
          d.getElementById('frequency').dispatchEvent(new w.Event('input', { bubbles: true })); w.dispatchEvent(new w.Event('pagehide'));
          assert(storage.getItem(key) === '{', 'copie corrompue écrasée au démarrage ou à la lecture');
          storage.removeItem(key);
          storage.getItem = () => { throw new Error('Storage blocked'); };
          storage.setItem = () => { throw new Error('Storage full'); };
          await loadApplication(fixture, storage); d = fixture.contentDocument; w = fixture.contentWindow;
          assert(/Storage blocked/.test(d.getElementById('storage-status').textContent), 'lecture refusée non signalée');
          d.getElementById('frequency').value = 75; d.getElementById('frequency').dispatchEvent(new w.Event('input', { bubbles: true }));
          w.dispatchEvent(new w.Event('pagehide'));
          assert(/Storage full/.test(d.getElementById('storage-status').textContent) && d.getElementById('error').hidden, 'quota non signalé ou projet rendu inutilisable');
        } finally { fixtureStores.delete(fixture.dataset.storageId); fixture.remove(); }
      });
      await testAsync('unités : valeurs par langue et préférence indépendante du projet', async () => {
        const storage = memoryStorage(), projectKey = 'subwoofer-room.project.v2', unitKey = 'subwoofer-room.unit-system';
        const project = JSON.stringify(await savedProject());
        storage.setItem(projectKey, project);
        const fixture = document.createElement('iframe'); document.body.appendChild(fixture);
        try {
          await loadApplication(fixture, storage, true);
          let d = fixture.contentDocument, w = fixture.contentWindow;
          const checked = () => d.querySelector('input[name="unit-system"]:checked').value;
          assert(d.documentElement.lang === 'en' && checked() === 'imperial' && d.getElementById('room-x-unit').value === 'in', 'anglais non impérial par défaut');
          w.I18n.setLanguage('fr');
          assert(checked() === 'metric' && d.getElementById('room-x-unit').value === 'mm', 'français non métrique par défaut');
          w.I18n.setLanguage('en');
          const originalWidth = d.getElementById('room-x').value;
          d.getElementById('room-x').value = 1;
          d.getElementById('room-x').dispatchEvent(new w.Event('input', { bubbles: true }));
          w.I18n.setLanguage('fr');
          assert(checked() === 'imperial' && d.getElementById('room-x').value === '1' && !d.getElementById('error').hidden, 'saisie invalide perdue lors du changement de langue');
          d.getElementById('room-x').value = originalWidth;
          d.getElementById('room-x').dispatchEvent(new w.Event('input', { bubbles: true }));
          assert(checked() === 'metric' && near(Number(d.getElementById('room-x').value), JSON.parse(project).room.x * 1000, 1e-5), 'unités en attente non appliquées après correction');
          d.querySelector('input[name="unit-system"][value="metric"]').click();
          assert(storage.getItem(unitKey) === 'metric', 'choix manuel du système déjà actif non mémorisé');
          w.I18n.setLanguage('en');
          assert(checked() === 'metric' && d.getElementById('room-x-unit').value === 'mm', 'choix manuel perdu au changement de langue');
          w.dispatchEvent(new w.Event('pagehide'));
          assert(storage.getItem(projectKey) === project, 'unités ajoutées au projet ou géométrie modifiée');
          await loadApplication(fixture, storage, true); d = fixture.contentDocument; w = fixture.contentWindow;
          assert(d.documentElement.lang === 'en' && checked() === 'metric', 'choix manuel non restauré au rechargement');
          d.querySelector('input[name="unit-system"][value="imperial"]').click();
          assert(checked() === 'imperial' && storage.getItem(unitKey) === 'imperial', 'nouveau choix manuel non mémorisé');
          w.I18n.setLanguage('fr'); assert(checked() === 'imperial', 'choix impérial perdu en français');
          await loadApplication(fixture, storage, true); d = fixture.contentDocument;
          assert(checked() === 'imperial', 'choix impérial non restauré');
        } finally { fixtureStores.delete(fixture.dataset.storageId); fixture.remove(); }
      });
      await testAsync('unités : stockage invalide ou inaccessible signalé', async () => {
        const storage = memoryStorage(), key = 'subwoofer-room.unit-system', fixture = document.createElement('iframe');
        document.body.appendChild(fixture); storage.setItem(key, 'invalid');
        try {
          await loadApplication(fixture, storage, true);
          let d = fixture.contentDocument;
          assert(!d.getElementById('unit-storage-status').hidden && storage.getItem(key) === 'invalid'
            && d.querySelector('input[name="unit-system"]:checked').value === 'imperial', 'préférence invalide non signalée ou écrasée');
          storage.getItem = () => { throw new Error('Storage blocked'); };
          storage.setItem = () => { throw new Error('Storage full'); };
          await loadApplication(fixture, storage, true); d = fixture.contentDocument;
          assert(/Storage blocked/.test(d.getElementById('unit-storage-status').textContent), 'erreur de lecture des unités masquée');
          d.querySelector('input[name="unit-system"][value="metric"]').click();
          assert(/Storage full/.test(d.getElementById('unit-storage-status').textContent)
            && d.querySelector('input[name="unit-system"]:checked').value === 'metric', 'erreur de sauvegarde masquée ou choix refusé');
          fixture.contentWindow.I18n.setLanguage('fr');
          assert(d.querySelector('input[name="unit-system"]:checked').value === 'metric', 'choix en mémoire perdu après échec de sauvegarde');
        } finally { fixtureStores.delete(fixture.dataset.storageId); fixture.remove(); }
      });
      await testAsync('souris : pause en onglet masqué ou fenêtre ouverte et clavier indépendant', async () => {
        const f = await mouseFixture();
        try {
          f.advance(f.next()); f.button.click(); f.visibility(true);
          assert(f.host.hidden && f.next() === null, 'souris active en onglet masqué');
          f.advance(100000); assert(f.host.hidden, 'apparition dans un onglet masqué');
          f.visibility(false); f.advance(f.next());
          f.modal.showModal(); await Promise.resolve();
          assert(f.host.hidden && f.next() === null, 'souris présente pendant une fenêtre modale');
          f.modal.close(); await Promise.resolve();
          assert(f.next() >= 45000, 'réapparition immédiate à la fermeture de fenêtre');
          f.advance(f.next());
          let propagated = false;
          f.d.addEventListener('keydown', () => { propagated = true; });
          f.button.dispatchEvent(new f.w.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
          f.button.dispatchEvent(new f.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
          assert(!propagated && f.host.dataset.phase === 'fleeing', 'clavier transmis au positionnement des subs ou Échap inactif');
        } finally { f.close(); }
      });
      await testAsync('langue : interface et messages dynamiques sans modifier le projet ou les saisies', async () => {
        const before = await savedProject(), label = el('mic-x-unit').getAttribute('aria-label');
        const donation = el('donate'), donationURL = new URL(donation.href);
        assert(donationURL.href === 'https://paypal.me/sylvainpaquetteQC', 'lien PayPal.Me incorrect ou montant imposé');
        assert(donation.target === '_blank' && donation.relList.contains('noopener') && donation.relList.contains('noreferrer'), 'don ouvrant hors du nouvel onglet isolé');
        const tick = () => new Promise(resolve => setTimeout(resolve, 0));
        try {
          el('language-toggle').click();
          assert(doc.documentElement.lang === 'en' && doc.title === 'Subwoofer Placement in a Room', 'langue ou titre anglais absent');
          assert(el('edit-room').textContent === 'Edit' && el('mic-title').textContent === 'Measurement microphone' && el('view-top').textContent === 'Ceiling', 'interface partiellement traduite');
          assert(donation.querySelector('span').textContent === 'Buy me a tea · PayPal' && el('donation-info').textContent === 'Any amount · suggested currency: CAD'
            && donation.title === 'Make a one-time donation with PayPal (opens a new tab)' && donation.href === donationURL.href, 'don non traduit ou destination modifiée');
          assert(el('driver-preset').value === 'Flat baseline (0 dB)' && /Unit/.test(el('mic-x-unit').getAttribute('aria-label')), 'valeur descriptive ou accessibilité non traduite');
          assert(JSON.stringify(await savedProject()) === JSON.stringify(before), 'traduction modifiant le projet');
          el('add').click(); await tick();
          assert(el('sub-dialog-title').textContent === 'Create S2'
            && el('sub-list').lastElementChild.querySelector('[data-edit-sub]').getAttribute('aria-label') === 'Edit S2'
            && el('sub-list').lastElementChild.querySelector('.sub-card').getAttribute('aria-label') === 'Select S2', 'nouveaux éléments non traduits');
          el('sub-cancel').click(); el('edit-room').click();
          input('room-x', 50); await tick();
          assert(/outside allowed range/.test(el('error').textContent) && /Correct the fields/.test(el('error').textContent), 'erreur dynamique non traduite');
          el('language-toggle').click();
          assert(doc.documentElement.lang === 'fr' && el('room-dialog').open && el('room-x').value === '50', 'changement de langue perdant la saisie ou fermant la fenêtre');
          assert(/valeur hors limites/.test(el('error').textContent) && el('edit-room').textContent === 'Modifier', 'retour au français non fidèle');
          assert(donation.querySelector('span').textContent === 'Offrez-moi un thé · PayPal' && el('donation-info').textContent === 'Montant libre · devise conseillée : CAD'
            && donation.href === donationURL.href, 'retour au français du don non fidèle');
          el('room-cancel').click();
          assert(JSON.stringify(await savedProject()) === JSON.stringify(before), 'aller-retour de langue modifiant le projet');
          assert(el('mic-x-unit').getAttribute('aria-label') === label, 'attribut original non restauré');
        } finally {
          if (doc.documentElement.lang !== 'fr') el('language-toggle').click();
          if (el('sub-dialog').open) el('sub-cancel').click();
          if (el('room-dialog').open) el('room-cancel').click();
          await upload(JSON.stringify(before));
        }
      });
      await testAsync('micro interface : pièce, dessin et activation recentrent sans perdre l’annulation', async () => {
        const backup = await savedProject();
        const configured = JSON.parse(JSON.stringify(backup));
        configured.room = RoomShape.normalize({ ...configured.room, x: 4, y: 5, z: 2.6, shape: 'rectangle', roof: 'flat', notchX: 2, notchY: 2, eaveZ: 1 });
        configured.boxes[0] = { ...configured.boxes[0], x: .5, y: 2, z: 0, angle: 45 };
        configured.microphone = { enabled: true, x: 3.5, y: 4.5, z: 2.4 };
        try {
          await upload(JSON.stringify(configured));
          el('edit-room').click(); change('room-shape', 'l');
          const moved = await savedProject();
          assert(el('error').hidden && RoomShape.inside(moved.room, moved.microphone.x, moved.microphone.y, moved.microphone.z), 'changement en L bloqué par le micro');
          assert(Math.abs(moved.microphone.x - 1) + Math.abs(moved.microphone.y - 2.5) > Math.SQRT1_2, 'centre occupé par le sub non évité');
          assert(JSON.stringify(moved.boxes) === JSON.stringify(configured.boxes), 'recentrage déplaçant un sub');
          el('room-cancel').click();
          assert(JSON.stringify(await savedProject()) === JSON.stringify(configured), 'annulation ne restaurant pas le micro');
          el('edit-room').click(); change('room-shape', 'l'); change('room-roof', 'gable'); el('room-apply').click();
          const applied = await savedProject();
          assert(!el('room-dialog').open && el('error').hidden && applied.microphone.enabled && applied.microphone.z < 2.4, 'recentrage sous le toit non appliqué');
          Acoustics.validate(applied);
          input('frequency', 51);
          assert(JSON.stringify((await savedProject()).microphone) === JSON.stringify(applied.microphone), 'anciens champs rétablissant la position invalide');
          el('mic-enabled').checked = false; el('mic-enabled').dispatchEvent(new win.Event('change', { bubbles: true }));
          input('mic-x', 3500); input('mic-y', 4500); input('mic-z', 2400);
          el('mic-enabled').checked = true; el('mic-enabled').dispatchEvent(new win.Event('change', { bubbles: true }));
          assert(el('mic-progress').hidden && el('mic-calculate').disabled, 'balayage final démarré sans demande');
          assert(el('mic-enabled').checked && !el('mic-controls').hidden && el('error').hidden, 'activation refusée au lieu de replacer le micro');
          Acoustics.validate(await savedProject());
          await upload(JSON.stringify(configured));
          el('edit-room').click(); el('draw-room').click(); input('drawing-w', 3000); el('drawing-apply').click();
          const drawn = await savedProject();
          assert(!el('drawing-dialog').open && drawn.room.x === 3 && drawn.microphone.x <= 3 && el('error').hidden, 'dessin de pièce bloqué par le micro');
          el('room-cancel').click();
          assert(JSON.stringify(await savedProject()) === JSON.stringify(configured), 'annulation du dessin ne restaurant pas le micro');
        } finally {
          if (el('drawing-dialog').open) el('drawing-cancel').click();
          if (el('room-dialog').open) el('room-cancel').click();
          await upload(JSON.stringify(backup));
        }
      });
      await testPlacementAndMusic(savedProject, upload);
      el('edit-response').click(); el('response-add-filter').click();
      await uploadCsv('Frequence (Hz);dB\n100;0\n15;-6,5\n50;-2');
      test('éditeur réponse : import CSV éditable conservant les PEQ', () => {
        assert(el('response-error').hidden && el('response-point').options.length === 3 && Number(el('response-db').value) === -6.5, 'CSV non chargé');
        assert(el('response-filters').children.length === 1, 'import ayant effacé les PEQ');
      });
      await uploadCsv('Hz,dB\n15,0\n15,-3');
      test('éditeur réponse : CSV invalide sans perte et validation des filtres', () => {
        assert(!el('response-error').hidden && el('response-point').options.length === 3, 'CSV invalide accepté ou courbe perdue');
        const q = el('response-filters').querySelector('input[data-key="q"]');
        q.value = 0; q.dispatchEvent(new win.Event('change', { bubbles: true }));
        el('response-apply').click();
        assert(el('response-dialog').open && !el('response-error').hidden, 'Q invalide appliqué');
        q.value = 2; q.dispatchEvent(new win.Event('change', { bubbles: true }));
        el('response-apply').click();
        assert(!el('response-dialog').open && el('driver-preset').value === 'Courbe personnalisée', 'correction non appliquée');
      });
      el('lock-sub').click();
      const designed = await savedProject();
      test('interface : sauvegarde du caisson dessiné et tourné', () => {
        assert(designed && designed.version === 2 && designed.boxes[0].angle === 90 && designed.boxes[0].emitters[0].diameter === 30 && designed.boxes[0].locked === true, 'dessin, rotation ou verrouillage absent du fichier');
        assert(designed.boxes[0].driver.response.points.length === 3 && designed.boxes[0].driver.response.filters[0].q === 2, 'courbe ou PEQ absent du fichier');
      });
      if (designed) {
        designed.boxes[0].emitters.push({ face: 'back', x: .5, z: .25, diameter: 2 });
        await upload(JSON.stringify(designed));
        const roundtrip = await savedProject();
        test('interface : réouverture des sources multiples et des rotations', () => {
          assert(el('error').hidden && roundtrip && JSON.stringify(roundtrip) === JSON.stringify(designed), 'aller-retour JSON non fidèle');
          assert(el('emitter-select').options.length === 2 && el('box-angle').value === '90', 'sources ou rotation perdues');
          assert(el('lock-sub').getAttribute('aria-pressed') === 'true' && el('sub-height').disabled && el('sub-placement').hidden, 'verrouillage non restauré');
        });
        const grouped = JSON.parse(JSON.stringify(designed));
        grouped.room = RoomShape.normalize({ ...grouped.room, shape: 'l', notchX: 1, notchY: 2, roof: 'gable', eaveZ: 1.8 });
        grouped.boxes = Assemblies.attach(Assemblies.duplicate(grouped.boxes, 0, grouped.room), 0);
        await upload(JSON.stringify(grouped));
        await testAsync('interface : JSON arrays et pièce en L à toit incliné', async () => {
          assert(/Array A/.test(el('selection-status').textContent) && /toit à deux pans/.test(el('room-name').textContent), 'géométrie ou array perdu à l’import');
          const roundtrip = await savedProject();
          assert(JSON.stringify(roundtrip) === JSON.stringify(grouped), 'array ou géométrie non sauvegardé fidèlement');
        });
      }
      await testAsync('basculement : commande, haut-parleur, array et JSON', async () => {
        const backup = await savedProject(), configured = JSON.parse(JSON.stringify(backup)), base = rigidScene().boxes[0];
        configured.room = RoomShape.normalize({ x: 4, y: 4, z: 2.6, q: 20 });
        configured.microphone.enabled = false;
        const b = { ...JSON.parse(JSON.stringify(base)), w: .8, d: .6, h: .5, x: .6, y: .6, z: 0, angle: 0,
          emitters: [{ face: 'front', x: .18, z: .27, diameter: 2, sd: 10 }] };
        delete b.arrayId; configured.boxes = [b];
        try {
          changeUnit('mm'); await upload(JSON.stringify(configured));
          assert(!el('tip-sub').disabled && !el('sub-placement').hidden, 'commande de basculement absente');
          win.I18n.setLanguage('en'); assert(el('tip-sub').textContent === 'Tip by 90°', 'commande non traduite');
          win.I18n.setLanguage('fr'); el('tip-sub').click();
          let result = await savedProject(), tipped = result.boxes[0];
          assert(near(tipped.w, .5, 1e-9) && near(tipped.h, .8, 1e-9)
            && tipped.emitters[0].face === 'front' && near(tipped.emitters[0].x, .27, 1e-9)
            && near(tipped.emitters[0].z, .62, 1e-9) && tipped.emitters[0].sd === 10,
          'dimensions ou haut-parleur non basculés');
          const icon = el('sub-list').querySelector('canvas').toDataURL();
          await upload(JSON.stringify(result));
          assert(JSON.stringify((await savedProject()).boxes[0]) === JSON.stringify(tipped)
            && el('sub-list').querySelector('canvas').toDataURL() === icon, 'basculement perdu à l’import JSON');
          configured.boxes = [{ ...JSON.parse(JSON.stringify(b)), arrayId: 7 }, { ...JSON.parse(JSON.stringify(b)), z: .5, arrayId: 7 }];
          await upload(JSON.stringify(configured)); el('tip-sub').click();
          result = await savedProject();
          assert(result.boxes.every(box => box.arrayId === 7 && near(box.w, .5, 1e-9) && near(box.h, .8, 1e-9))
            && Assemblies.contact(result.boxes[0], result.boxes[1]) && el('sub-list').children.length === 1,
          'array séparé ou non basculé rigidement');
          configured.boxes[1].angle = 45; configured.boxes[1].x = 2; configured.boxes[1].z = 0;
          await upload(JSON.stringify(configured));
          const before = JSON.stringify(await savedProject()); el('tip-sub').click();
          assert(!el('error').hidden && /parallèles ou perpendiculaires/.test(el('error').textContent)
            && JSON.stringify(await savedProject()) === before, 'angles incompatibles acceptés ou projet modifié');
        } finally { win.I18n.setLanguage('fr'); await upload(JSON.stringify(backup)); }
      });
      await testAsync('liste : arrays regroupés, dessins et édition individuelle', async () => {
        const backup = await savedProject(), configured = JSON.parse(JSON.stringify(backup)), base = rigidScene().boxes[0];
        configured.room = RoomShape.normalize({ x: 4, y: 4, z: 2.6, q: 20 });
        configured.microphone.enabled = false;
        const box = (x, y, z, arrayId) => {
          const b = { ...JSON.parse(JSON.stringify(base)), x, y, z, angle: 0, locked: false,
            emitters: [{ face: 'front', x: .25, z: .25, diameter: 12 }] };
          if (arrayId !== undefined) b.arrayId = arrayId; else delete b.arrayId;
          return b;
        };
        configured.boxes = [box(.3, .3, 0, 9), box(1.5, .3, 0, 12), box(.3, .3, .5, 9),
          box(2.5, 2, 0), box(1.5, .3, .5, 12)];
        configured.boxes[2].emitters[0].x = .2;
        configured.boxes[2].driver.gain = -3;
        try {
          changeUnit('mm'); await upload(JSON.stringify(configured));
          const list = el('sub-list');
          assert(list.children.length === 3 && /S1 \+ S3/.test(list.children[0].textContent)
            && /Array A9/.test(list.children[0].textContent) && /S2 \+ S5/.test(list.children[1].textContent)
            && /Array A12/.test(list.children[1].textContent) && /S4/.test(list.children[2].textContent),
          'groupes non contigus ou caisson individuel incorrects');
          const icons = list.children[0].querySelectorAll('canvas');
          assert(icons.length === 2 && icons[0].toDataURL() !== icons[1].toDataURL(), 'dessins des membres non individualisés');
          assert(list.children[2].querySelectorAll('canvas').length === 1 && list.children[2].querySelector('[data-edit-sub="3"]'),
            'dessin ou édition directe du caisson individuel absent');
          const previousWidth = frame.width;
          try {
            for (const width of [1200, 390]) {
              frame.width = width;
              const card = list.children[0].querySelector('.sub-card').getBoundingClientRect();
              const summary = list.children[0].querySelector('summary').getBoundingClientRect();
              assert(Math.abs(summary.top - card.top) < 1 && Math.abs(summary.bottom - card.bottom) < 1
                && summary.right <= win.innerWidth, 'bouton de choix mal placé à ' + width + ' px');
            }
          } finally { frame.width = previousWidth; }
          change('box-select', 2); list.children[0].querySelector('.sub-card').click();
          assert(el('box-select').value === '2' && list.children[0].querySelector('.sub-card').getAttribute('aria-current') === 'true',
            'sélection du membre dans l’array non conservée');
          let menu = list.children[0].querySelector('details');
          menu.querySelector('summary').click();
          assert(menu.open && menu.querySelectorAll('[data-edit-sub]').length === 2, 'choix de membre absent');
          menu.querySelector('summary').dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
          assert(!menu.open, 'menu non refermable au clavier');
          menu.querySelector('summary').click(); menu.querySelector('[data-edit-sub="2"]').click();
          assert(el('sub-dialog').open && /S3/.test(el('sub-dialog-title').textContent) && Number(el('driver-gain').value) === -3,
            'mauvais membre ouvert en édition');
          input('driver-x', 180); input('driver-gain', -8); el('sub-apply').click();
          const saved = await savedProject();
          assert(saved.boxes[2].driver.gain === -8 && saved.boxes[0].driver.gain === configured.boxes[0].driver.gain
            && near(saved.boxes[2].emitters[0].x, .18, 1e-8), 'édition affectant le mauvais membre');
          assert(list.children[0].querySelectorAll('canvas')[1].toDataURL() !== icons[1].toDataURL(), 'dessin non actualisé après édition');
          change('box-select', 2); el('detach-array').click();
          assert(el('sub-list').children.length === 4 && el('sub-list').querySelectorAll('.sub-edit-menu').length === 1,
            'liste non actualisée après détachement');
        } finally {
          if (el('sub-dialog').open) el('sub-cancel').click();
          await upload(JSON.stringify(backup));
        }
      });
      await testAsync('clavier : suppression du seul membre choisi, pièce vide, JSON et recréation', async () => {
        const backup = await savedProject();
        while (el('box-select').options.length) {
          change('box-select', 0); if (!el('unlock-sub').disabled) el('unlock-sub').click();
          const count = el('box-select').options.length;
          key('Delete');
          assert(el('box-select').options.length === count - 1, 'suppression du sub choisi impossible');
          key('Delete', { repeat: true });
          assert(el('box-select').options.length === count - 1, 'suppression répétée des subs voisins');
        }
        assert(el('sub-placement').hidden && /Pièce vide/.test(el('calculation-status').textContent) && el('error').hidden, 'pièce vide mal gérée');
        const empty = await savedProject(); assert(empty.boxes.length === 0, 'JSON vide impossible');
        await upload(JSON.stringify(empty));
        el('edit-room').click(); el('draw-room').click(); el('drawing-apply').click(); el('room-apply').click();
        assert(el('error').hidden && !el('room-dialog').open, 'pièce vide non éditable');
        el('add').click(); el('sub-cancel').click();
        assert(el('sub-list').children.length === 0, 'création annulée dans la pièce vide conservée');
        el('add').click(); el('sub-apply').click();
        assert(el('sub-list').children.length === 1 && !el('sub-placement').hidden && el('error').hidden, 'recréation impossible');
        await upload(JSON.stringify(backup));
      });
      const imported = scene(); imported.room.q = 44; imported.boxes[0].driver.x = .123456789123;
      changeUnit('in');
      await upload(JSON.stringify(imported));
      test('interface : ouverture d’un projet en mètres avec affichage en pouces', () => {
        assert(Number(el('room-q').value) === 44 && el('error').hidden, 'chargement incorrect : ' + el('error').textContent);
        assert(near(Number(el('room-x').value), 4 / .0254, 1e-7), 'conversion du fichier incorrecte');
        assert(!el('sub-height').disabled, 'ancien projet verrouillé par défaut');
        assert(el('driver-preset').value === 'Caisson clos (Fc / Qtc)', 'réponse de l’ancien projet remplacée par une réponse plate');
      });
      for (let i = 0; i < 10; i++) {
        fieldUnit('driver-x', 'ft'); fieldUnit('driver-x', 'in');
        changeUnit('mm'); fieldUnit('driver-x', 'm'); fieldUnit('driver-x', 'mm'); changeUnit('in');
      }
      const saved = await savedProject();
      test('interface : export en mètres sans perte de précision', () => {
        assert(saved && saved.version === 2 && saved.room.x === 4 && saved.boxes[0].emitters[0].x === imported.boxes[0].driver.x, 'valeurs du fichier modifiées');
      });
      await testAsync('interface : importer, dupliquer et créer jusqu’à 16 subs', async () => {
        const backup = await savedProject(), configured = JSON.parse(JSON.stringify(backup)), box = JSON.parse(JSON.stringify(backup.boxes[0]));
        configured.room = RoomShape.normalize({ x: 5, y: 5, z: 2.6, q: 20 });
        configured.boxes = Array.from({ length: 15 }, (_, i) => ({ ...JSON.parse(JSON.stringify(box)), x: .25 + i % 5 * .8, y: .25 + Math.floor(i / 5) * .8, z: 0, angle: 0 }));
        configured.microphone.enabled = false;
        try {
          await upload(JSON.stringify(configured));
          assert(el('sub-list').children.length === 15 && !el('add').disabled && !el('duplicate-sub').disabled, '15 caissons refusés ou boutons bloqués');
          el('duplicate-sub').click();
          assert(el('sub-list').children.length === 16 && el('add').disabled && el('duplicate-sub').disabled, 'duplication ou limite à 16 incorrecte');
          const sixteen = await savedProject();
          await upload(JSON.stringify(sixteen));
          assert(el('sub-list').children.length === 16 && el('add').disabled, '16 caissons perdus à l’import');
          const seventeen = { ...sixteen, boxes: [...sixteen.boxes, sixteen.boxes[0]] };
          await upload(JSON.stringify(seventeen));
          assert(!el('error').hidden && /0 à 16/.test(el('error').textContent) && el('sub-list').children.length === 16, 'import de 17 caissons non rejeté');
          el('remove').click();
          assert(el('sub-list').children.length === 15 && !el('add').disabled && !el('duplicate-sub').disabled, 'boutons non réactivés');
          el('add').click(); el('sub-apply').click();
          assert(el('sub-list').children.length === 16 && el('add').disabled, 'création du seizième caisson impossible');
        } finally {
          if (el('sub-dialog').open) el('sub-cancel').click();
          await upload(JSON.stringify(backup));
        }
      });
      await testAsync('entreposage : array, calcul, sauvegarde et retour en pièce', async () => {
        const backup = await savedProject(), configured = JSON.parse(JSON.stringify(backup)), base = rigidScene().boxes[0];
        base.driver.gain = -7; base.emitters[0].sd = 530;
        configured.room = RoomShape.normalize({ x: 4, y: 4, z: 2.6, q: 20 });
        configured.boxes = [
          { ...JSON.parse(JSON.stringify(base)), x: .5, y: .5, z: .5, arrayId: 1 },
          { ...JSON.parse(JSON.stringify(base)), x: .5, y: .5, z: 1, arrayId: 1 },
          { ...JSON.parse(JSON.stringify(base)), x: 2.8, y: 2.8, z: 0 }
        ];
        configured.microphone.enabled = false; delete configured.storage;
        try {
          await upload(JSON.stringify(configured));
          const imported = await savedProject();
          el('store-sub').click();
          const stored = await savedProject();
          assert(stored.boxes.length === 1 && stored.storage.length === 1 && stored.storage[0].length === 2
            && JSON.stringify(stored.storage[0]) === JSON.stringify(imported.boxes.slice(0, 2)), 'array ou réglages perdus à l’entreposage');
          assert(el('storage-list').children.length === 1 && !el('restore-sub').disabled && el('sub-list').children.length === 1, 'sélection ou liste d’entreposage incorrecte');
          const previousWidth = frame.width, previousLanguage = doc.documentElement.lang;
          try {
            for (const width of [1440, 390]) {
              frame.width = width;
              for (const [language, title, action] of [['fr', 'Entreposage', 'Envoyer dans la pièce'], ['en', 'Storage', 'Send to room']]) {
                win.I18n.setLanguage(language);
                const bounds = doc.querySelector('.sub-storage').getBoundingClientRect();
                assert(el('storage-title').textContent === title && el('restore-sub').textContent === action
                  && bounds.left >= 0 && bounds.right <= win.innerWidth && bounds.width > 0,
                'interface ou traduction de la réserve incorrecte à ' + width + ' px');
              }
            }
          } finally { frame.width = previousWidth; win.I18n.setLanguage(previousLanguage); }
          const noStorage = JSON.parse(JSON.stringify(stored)); delete noStorage.storage;
          assert(JSON.stringify(win.Acoustics.calculate(stored).values) === JSON.stringify(win.Acoustics.calculate(noStorage).values), 'subs entreposés inclus dans le calcul');
          const storageButton = el('storage-list').querySelector('button');
          key('Delete', {}, storageButton);
          assert(el('sub-list').children.length === 1, 'suppression clavier dans la pièce depuis la réserve');
          await new Promise(resolve => setTimeout(resolve, 350));
          assert(JSON.stringify(JSON.parse(win.localStorage.getItem('subwoofer-room.project.v2')).storage) === JSON.stringify(stored.storage), 'réserve non sauvegardée localement');
          const memory = memoryStorage(), target = document.createElement('iframe');
          memory.setItem('subwoofer-room.project.v2', JSON.stringify(stored)); document.body.appendChild(target);
          try {
            await loadApplication(target, memory, true);
            assert(target.contentDocument.getElementById('storage-list').children.length === 1, 'réserve absente au rechargement local');
          } finally { fixtureStores.delete(target.dataset.storageId); target.remove(); }
          await upload(JSON.stringify(stored));
          assert(el('storage-list').children.length === 1 && el('restore-sub').disabled, 'import ou sélection initiale incorrects');
          el('storage-list').querySelector('button').click(); el('restore-sub').click();
          const restored = await savedProject(), group = restored.boxes.slice(1);
          assert(!restored.storage && restored.boxes.length === 3 && group[0].arrayId === group[1].arrayId
            && near(group[0].z, 0, 1e-10) && near(group[1].z, .5, 1e-10)
            && group.every(b => !Assemblies.collides(b, restored.boxes[0]))
            && group[0].driver.gain === -7 && group[0].emitters[0].sd === 530,
          'retour de l’array ou de ses réglages incorrect');
          const single = { ...configured, boxes: [configured.boxes[2]] };
          await upload(JSON.stringify(single)); el('store-sub').click();
          assert(el('sub-list').children.length === 0 && el('storage-list').children.length === 1, 'entreposage du dernier sub impossible');
          el('restore-sub').click();
          assert(el('sub-list').children.length === 1 && el('storage-list').children.length === 0, 'retour depuis une pièce vide impossible');
        } finally { await upload(JSON.stringify(backup)); }
      });
      await testAsync('entreposage : dessins individuels et édition sans placer dans la pièce', async () => {
        const backup = await savedProject(), configured = JSON.parse(JSON.stringify(backup)), base = rigidScene().boxes[0];
        const first = { ...JSON.parse(JSON.stringify(base)), x: 3, y: 3, arrayId: 1 };
        const second = { ...JSON.parse(JSON.stringify(first)), z: .5, driver: { ...first.driver, gain: -3 } };
        second.emitters[0].x = .17;
        const single = { ...JSON.parse(JSON.stringify(base)), x: 3, y: 3, w: .8 };
        configured.room = RoomShape.normalize({ x: 2, y: 2, z: 2.4, q: 20 });
        configured.microphone.enabled = false; configured.boxes = []; configured.storage = [[first, second], [single]];
        try {
          changeUnit('mm'); await upload(JSON.stringify(configured));
          assert(el('sub-list').parentElement.contains(el('storage-list'))
            && el('storage-list').querySelectorAll('canvas').length === 3
            && el('storage-list').querySelectorAll('[data-edit-stored-group]').length === 3,
          'réserve non placée sous les subs ou éléments individuels manquants');
          const icons = el('storage-list').querySelectorAll('canvas');
          assert(icons[0].toDataURL() !== icons[1].toDataURL() && icons[0].toDataURL() !== icons[2].toDataURL(),
            'dessins identiques malgré des haut-parleurs ou dimensions différents');
          el('storage-list').querySelector('[data-edit-stored-group="0"][data-edit-stored-member="1"]').click();
          assert(el('sub-dialog').open && Number(el('driver-gain').value) === -3 && el('box-position-fields').hidden,
            'mauvais élément édité ou position affichée en réserve');
          input('box-w', 600);
          assert(!el('sub-dialog').querySelector('.config-error').hidden && !el('stored-array-help').hidden,
            'redimensionnement interdit de l’array non expliqué');
          input('box-w', 500);
          input('driver-gain', -12);
          win.dispatchEvent(new win.Event('pagehide'));
          assert(JSON.parse(win.localStorage.getItem('subwoofer-room.project.v2')).storage[0][1].driver.gain === -3,
            'brouillon entreposé sauvegardé avant application');
          el('edit-response').click(); el('response-add-filter').click(); el('response-apply').click();
          el('sub-apply').click();
          let saved = await savedProject();
          assert(saved.boxes.length === 0 && saved.storage[0][0].driver.gain === 0 && saved.storage[0][1].driver.gain === -12
            && saved.storage[0][1].driver.response.filters.length === 1, 'édition affectant un autre sub ou perdue');
          win.dispatchEvent(new win.Event('pagehide'));
          assert(JSON.parse(win.localStorage.getItem('subwoofer-room.project.v2')).storage[0][1].driver.gain === -12,
            'modification entreposée non sauvegardée localement');
          el('storage-list').querySelector('[data-edit-stored-group="1"]').click();
          el('draw-box').click();
          input('drawing-w', 900); el('drawing-apply').click(); el('sub-apply').click();
          saved = await savedProject();
          assert(near(saved.storage[1][0].w, .9, 1e-10) && saved.boxes.length === 0, 'dessin du sub hors pièce impossible');
          const editedIcon = el('storage-list').querySelectorAll('canvas')[2].toDataURL();
          assert(editedIcon !== icons[2].toDataURL(), 'dessin non actualisé après modification');
          el('storage-list').querySelector('[data-edit-stored-group="1"]').click();
          input('driver-gain', 7); el('sub-cancel').click();
          assert((await savedProject()).storage[1][0].driver.gain === 0, 'annulation de l’édition ignorée');
          el('storage-list').querySelector('[data-storage-index="1"]').click(); el('restore-sub').click();
          saved = await savedProject();
          assert(saved.boxes.length === 1 && near(saved.boxes[0].w, .9, 1e-10) && saved.storage[0].length === 2,
            'retour du sub modifié ou conservation de l’array incorrect');
          el('storage-list').querySelector('[data-edit-stored-group="0"][data-edit-stored-member="0"]').click();
          input('driver-gain', 5); el('sub-apply').click();
          saved = await savedProject();
          assert(saved.boxes[0].driver.gain === 0 && saved.storage[0][0].driver.gain === 5 && saved.storage[0][1].driver.gain === -12,
            'édition de la réserve modifiant le sub actif ou le mauvais membre');
        } finally {
          if (el('drawing-dialog').open) el('drawing-cancel').click();
          if (el('response-dialog').open) el('response-cancel').click();
          if (el('sub-dialog').open) el('sub-cancel').click();
          await upload(JSON.stringify(backup));
        }
      });
      await testAsync('entreposage : limite et absence de place sans perte', async () => {
        const backup = await savedProject(), configured = JSON.parse(JSON.stringify(backup)), base = rigidScene().boxes[0];
        configured.room = RoomShape.normalize({ x: 4, y: 4, z: 2.6, q: 20 }); configured.microphone.enabled = false;
        configured.boxes = Array.from({ length: 15 }, (_, i) => ({ ...JSON.parse(JSON.stringify(base)), x: .2 + i % 4 * .8, y: .2 + Math.floor(i / 4) * .8, z: 0 }));
        configured.storage = [[{ ...JSON.parse(JSON.stringify(base)), arrayId: 1 }, { ...JSON.parse(JSON.stringify(base)), z: .5, arrayId: 1 }]];
        try {
          await upload(JSON.stringify(configured)); el('storage-list').querySelector('button').click(); el('restore-sub').click();
          assert(!el('error').hidden && /maximum 16/.test(el('error').textContent) && el('sub-list').children.length === 15
            && el('storage-list').children.length === 1, 'retour au-delà de 16 non bloqué');
          const full = { ...configured, room: RoomShape.normalize({ x: 2, y: 2, z: 2.6, q: 20 }),
            boxes: [{ ...JSON.parse(JSON.stringify(base)), x: 0, y: 0, z: 0, w: 2, d: 2, h: 1 }], storage: [[base]] };
          await upload(JSON.stringify(full)); el('storage-list').querySelector('button').click(); el('restore-sub').click();
          assert(!el('error').hidden && /Aucun emplacement libre/.test(el('error').textContent)
            && el('sub-list').children.length === 1 && el('storage-list').children.length === 1, 'absence de place non signalée ou réserve perdue');
          const invalid = { ...full, storage: [[]] };
          await upload(JSON.stringify(invalid));
          assert(!el('error').hidden && /Entreposage/.test(el('error').textContent)
            && el('sub-list').children.length === 1 && el('storage-list').children.length === 1, 'projet invalide remplaçant la réserve');
        } finally { await upload(JSON.stringify(backup)); }
      });
      await testAsync('basculement : recalcul acoustique avec le solveur réel', async () => {
        const s = rigidScene(), b = s.boxes[0], point = { x: 2.4, y: 1.8, z: 1 };
        Object.assign(b, { w: .8, d: .6, h: 1, x: .6, y: .6, z: .4, angle: 0 });
        b.emitters = [{ face: 'front', x: .2, z: .3, diameter: 2, sd: 10 }];
        const before = await Acoustics.pressure(s, point);
        const turned = { ...s, boxes: Assemblies.tip(s.boxes, 0, s.room) };
        const after = await Acoustics.pressure(turned, point);
        assert([before.re, before.im, after.re, after.im].every(Number.isFinite)
          && Math.hypot(after.re - before.re, after.im - before.im) > 1e-8,
        'le champ acoustique ne reflète pas le basculement');
      });
      await testAsync('micro : balayage 15–200 Hz, référence unique et annulation', async () => {
        const s = rigidScene(), point = { x: .6, y: .8, z: .7 };
        s.room = RoomShape.normalize({ x: 2, y: 2, z: 1.8, q: 20 });
        s.boxes[0].x = .2; s.boxes[0].y = .2; s.boxes[0].emitters[0].sd = 530;
        const progress = [], curve = await Acoustics.measureResponse(s, point, () => false, (done, total) => progress.push([done, total]));
        assert(curve.length === 186 && curve.every((p, i) => p.frequency === 15 + i), 'bande ou pas incorrect');
        assert(progress.length === 186 && progress.every(([done, total], i) => done === i + 1 && total === 186), 'progression du balayage incorrecte');
        assert(curve.every(p => Number.isFinite(p.db)) && Math.max(...curve.map(p => p.db)) === 0, 'référence ou valeurs invalides');
        const a = await Acoustics.pressure({ ...s, frequency: 30 }, point), b = await Acoustics.pressure({ ...s, frequency: 60 }, point);
        assert(near(curve[15].db - curve[45].db, 20 * Math.log10(Math.hypot(a.re, a.im) / Math.hypot(b.re, b.im)), .002), 'normalisation indépendante par fréquence');
        const upper = await Acoustics.pressure({ ...s, frequency: 200 }, point);
        assert(near(curve[185].db - curve[45].db, 20 * Math.log10(Math.hypot(upper.re, upper.im) / Math.hypot(b.re, b.im)), .002), '200 Hz absent du calcul de pression');
        const moved = await Acoustics.measureResponse(s, { ...point, x: 1.5, z: 1.5 });
        assert(curve.some((p, i) => Math.abs(p.db - moved[i].db) > 1), 'position ou hauteur du micro sans effet');
        let count = 0, aborted = false;
        try { await Acoustics.measureResponse(s, point, () => count >= 2, done => { count = done; }); }
        catch (error) { aborted = error.name === 'AbortError'; }
        assert(aborted && count === 2, 'balayage obsolète non annulé');
      });
      await testAsync('micro : aperçu, réutilisation des champs et invalidation sans perte de précision', async () => {
        const s = rigidScene(), point = { x: .6, y: .8, z: .7 };
        s.room = RoomShape.normalize({ x: 2, y: 2, z: 1.8, q: 20 });
        s.boxes[0].x = .2; s.boxes[0].y = .2; s.boxes[0].emitters[0].sd = 531;
        const original = NumericalAcoustics.prepare;
        let preparations = 0, solves = 0, hits = 0;
        NumericalAcoustics.prepare = (...args) => {
          preparations++; const prepared = original(...args);
          return async (...values) => { const p = await prepared(...values); if (p.cached) hits++; else solves++; return p; };
        };
        try {
          const previews = []; let preciseStarted = false;
          const result = await Acoustics.measureResponse(s, point, () => false, () => { preciseStarted = true; }, (curve, done, total) => {
            assert(!preciseStarted && total === 12 && curve.length === done, 'phases mélangées ou aperçu incomplet');
            assert(curve.every((p, i) => p.frequency === Acoustics.previewFrequencies[i] && Number.isFinite(p.db)) && Math.max(...curve.map(p => p.db)) === 0, 'aperçu invalide');
            previews.push(done);
          });
          assert(result.length === 186 && previews.length === 12 && preparations === 1 && solves === 186 && hits === 12, 'fréquences de l’aperçu recalculées inutilement');
          const moved = { ...point, x: 1.5, z: 1.5 }, curve = await Acoustics.measureResponse(s, moved);
          assert(preparations === 1 && solves === 186 && hits === 198, 'déplacement du micro relançant la résolution du champ');
          for (const [step, expected] of [[1, 186], [2, 94], [3, 63], [4, 48], [5, 38]]) {
            const progress = [], sampled = await Acoustics.measureResponse(s, point, () => false, (done, total) => progress.push([done, total]), undefined, { step });
            assert(sampled.length === expected && sampled[0].frequency === 15 && sampled[expected - 1].frequency === 200
              && sampled.every((p, i) => i === expected - 1 || p.frequency === 15 + i * step)
              && progress.length === expected && progress.every(([done, total], i) => done === i + 1 && total === expected), 'pas ou progression incorrect : ' + step);
            assert(sampled.every(p => near(p.db - sampled[0].db, result[p.frequency - 15].db - result[0].db, 1e-8)), 'pression modifiée par le pas');
          }
          let previewCount = 0, finalCount = 0;
          await Acoustics.measureResponse(s, point, () => false, () => { finalCount++; }, () => { previewCount++; }, { previewOnly: true });
          assert(previewCount === 12 && finalCount === 0, 'aperçu seul lançant un balayage final');
          for (const step of [0, 6, 1.5, '2']) {
            let rejected = false; try { await Acoustics.measureResponse(s, point, () => false, () => {}, undefined, { step }); } catch (e) { rejected = /pas/.test(e.message); }
            assert(rejected, 'pas invalide accepté : ' + step);
          }
          const cold = original(s), a = await cold(30, moved), b = await cold(200, moved);
          assert(near(curve[15].db - curve[185].db, 20 * Math.log10(Math.hypot(a.re, a.im) / Math.hypot(b.re, b.im)), .002), 'champ réutilisé à une mauvaise position ou précision');
          let count = 0, final = 0, aborted = false;
          try { await Acoustics.measureResponse(s, point, () => count >= 2, () => { final++; }, (_, done) => { count = done; }); }
          catch (error) { aborted = error.name === 'AbortError'; }
          assert(aborted && count === 2 && final === 0, 'annulation de l’aperçu sans effet');
          const stop = async () => {
            let done = 0;
            try { await Acoustics.measureResponse(s, point, () => done >= 1, n => { done = n; }); }
            catch (error) { if (error.name !== 'AbortError') throw error; }
          };
          s.room.q = 25; await stop();
          assert(preparations === 2 && solves === 187, 'Q modifié sans invalidation du champ');
          s.boxes[0].emitters[0].sd = 532; await stop();
          assert(preparations === 3 && solves === 188, 'Sd modifié sans invalidation du champ');
        } finally { NumericalAcoustics.prepare = original; }
      });
      await testAsync('micro interface : on/off, hauteur, déplacement sans déplacer le sub et JSON', async () => {
        changeUnit('mm');
        assert(!el('mic-enabled').checked && el('mic-response').hidden && el('mic-controls').hidden && el('mic-power-state').textContent === 'Off', 'ancien projet activant le micro ou affichant ses réglages');
        const finished = new Promise((resolve, reject) => {
          const observer = new win.MutationObserver(() => {
            if (/^186 points|Mesure impossible/.test(el('mic-status').textContent)) { observer.disconnect(); clearTimeout(timeout); resolve(el('mic-status').textContent); }
          });
          const timeout = setTimeout(() => { observer.disconnect(); reject(new Error('Mesure micro non terminée.')); }, 20000);
          observer.observe(el('mic-status'), { childList: true });
        });
        el('mic-enabled').checked = true; el('mic-enabled').dispatchEvent(new win.Event('change', { bubbles: true }));
        const start = performance.now();
        while (el('mic-calculate').disabled) {
          if (performance.now() - start > 20000) throw new Error('Aperçu micro non terminé.');
          await new Promise(resolve => setTimeout(resolve, 10));
        }
        assert(el('mic-progress').hidden && el('mic-plot').dataset.preview === 'true', 'aperçu déclenchant automatiquement la réponse');
        el('mic-calculate').click();
        const status = await finished;
        assert(/^186 points/.test(status) && !el('mic-response').hidden && !el('mic-controls').hidden && el('mic-power-state').textContent === 'On', status);
        assert(!el('mic-progress').hidden && el('mic-progress').value === 186 && el('mic-progress').max === 186, 'barre non terminée');
        const stageBounds = doc.querySelector('.canvas-wrap').getBoundingClientRect(), responseBounds = el('mic-response').getBoundingClientRect();
        assert(responseBounds.top >= stageBounds.bottom && responseBounds.bottom <= el('selection-status').getBoundingClientRect().top, 'courbe micro non placée entre la vue et les textes explicatifs');
        assert(responseBounds.top - stageBounds.bottom <= 12, 'courbe micro trop éloignée de la visualisation');
        input('mic-height', 1.5);
        assert(Number(el('mic-z').value) === 1500 && /1500 mm/.test(el('mic-height-value').textContent), 'hauteur micro sans effet');
        fieldUnit('mic-z', 'm'); assert(Number(el('mic-z').value) === 1.5, 'unité micro non indépendante');
        const backup = await savedProject();
        assert(backup.microphone.enabled && backup.microphone.z === 1.5, 'micro absent du JSON');
        const before = ['box-x', 'box-y', 'box-z', 'box-angle'].map(id => el(id).value).join(), canvas = el('scene');
        el('view-top').click(); doc.querySelector('input[name="placement-tool"][value="move"]').checked = true;
        pointer(canvas, 'pointerdown', 500, 355); pointer(canvas, 'pointermove', 520, 355); pointer(canvas, 'pointerup', 520, 355);
        assert(Number(el('mic-x').value) > 2000 && ['box-x', 'box-y', 'box-z', 'box-angle'].map(id => el(id).value).join() === before, 'micro immobile ou sub déplacé à sa place');
        await upload(JSON.stringify(backup));
        assert(el('mic-enabled').checked && !el('mic-controls').hidden && el('mic-power-state').textContent === 'On' && Number(el('mic-z').value) === 1.5, 'position, activation ou réglages perdus au chargement');
        const micBefore = ['mic-x', 'mic-y', 'mic-z'].map(id => el(id).value).join(), camera = el('cube-faces').style.transform;
        pointer(canvas, 'pointerdown', 500, 355);
        pointer(canvas, 'pointermove', 550, 385, { ctrlKey: true }); pointer(canvas, 'pointerup', 550, 385);
        assert(el('cube-faces').style.transform !== camera && ['mic-x', 'mic-y', 'mic-z'].map(id => el(id).value).join() === micBefore, 'Ctrl tardif déplaçant le micro au lieu de tourner la vue');
        change('box-select', 0); key('Delete');
        assert(el('sub-list').children.length === 0 && /Ajoutez un subwoofer/.test(el('mic-status').textContent), 'courbe inventée après suppression de la dernière source');
        await upload(JSON.stringify(backup));
        el('mic-enabled').checked = false; el('mic-enabled').dispatchEvent(new win.Event('change', { bubbles: true }));
        await new Promise(resolve => setTimeout(resolve, 400));
        assert(el('mic-response').hidden && el('mic-controls').hidden && el('mic-power-state').textContent === 'Off' && el('mic-status').textContent === 'Microphone désactivé.', 'réglages encore visibles ou mesure désactivée remplacée par un résultat obsolète');
        assert(Number(el('mic-z').value) === 1.5, 'désactivation effaçant la hauteur configurée');
        assert(el('mic-progress').hidden && el('mic-progress').value === 0, 'ancienne progression conservée');
        el('view-reset').click();
      });
      await testAsync('micro : décimales courtes sans perte des coordonnées internes', async () => {
        const backup = await savedProject(), configured = JSON.parse(JSON.stringify(backup));
        configured.microphone = { enabled: false, x: 1.04934597506, y: 1.8836469917, z: 1.23456789 };
        try {
          await upload(JSON.stringify(configured)); changeUnit('mm');
          assert(el('mic-x').value === '1049.3' && el('mic-y').value === '1883.6', 'trop de décimales en mm');
          fieldUnit('mic-x', 'm'); assert(el('mic-x').value === '1.049', 'trop de décimales en m');
          changeUnit('in'); assert(el('mic-x').value.split('.')[1].length <= 2, 'trop de décimales en pouces');
          assert(JSON.stringify((await savedProject()).microphone) === JSON.stringify(configured.microphone), 'affichage arrondi altérant le JSON');
        } finally { await upload(JSON.stringify(backup)); }
      });
      await testAsync('acoustique numérique : coupe verticale et réutilisation du champ', async () => {
        const s = rigidScene(); s.room.q = 19.123;
        const first = await Acoustics.calculateVertical(s, .8);
        assert(first.orientation === 'vertical' && first.position === .8 && first.nz === 1
          && first.nx === first.yEdges.length - 1 && first.ny === first.zEdges.length - 1
          && first.values.length === first.nx * first.ny && Math.max(...first.values.filter(Number.isFinite)) === 0,
          'format ou normalisation de la coupe incorrect');
        const index = first.values.findIndex(v => v !== null && v < -1 && v > -40);
        assert(index >= 0, 'aucun point de comparaison sur la coupe');
        const pointAt = i => ({ x: .8, y: (first.yEdges[i % first.nx] + first.yEdges[i % first.nx + 1]) / 2,
          z: (first.zEdges[Math.floor(i / first.nx)] + first.zEdges[Math.floor(i / first.nx) + 1]) / 2 });
        const low = await Acoustics.pressure(s, pointAt(index)), high = await Acoustics.pressure(s, pointAt(first.values.indexOf(0)));
        assert(near(first.values[index], 20 * Math.log10(Math.hypot(low.re, low.im) / Math.hypot(high.re, high.im)), 1e-3), 'coupe non issue de la pression complexe');
        const moved = await Acoustics.calculateVertical(s, 1.1), horizontal = await Acoustics.calculate(s);
        assert(moved.iterations === 0 && horizontal.iterations === 0 && moved.values.some((v, i) => v !== first.values[i]), 'champ non réutilisé ou coupe inchangée');
        for (const x of [0, s.room.x]) {
          const edge = await Acoustics.calculateVertical(s, x);
          assert(edge.position === x && edge.values.some(Number.isFinite), 'extrémité de coupe inaccessible');
        }
        for (const x of [-.01, s.room.x + .01, NaN]) {
          let rejected = false; try { await Acoustics.calculateVertical(s, x); } catch (e) { rejected = /Position de coupe invalide/.test(e.message); }
          assert(rejected, 'position de coupe invalide acceptée');
        }
        let cancelled = false; try { await Acoustics.calculateVertical(s, .8, () => true); } catch (e) { cancelled = e.name === 'AbortError'; }
        assert(cancelled, 'coupe obsolète non annulée');
        s.frequency = 51;
        const changed = await Acoustics.calculateVertical(s, .8);
        assert(changed.iterations > 0, 'champ réutilisé après changement de fréquence');
        s.boxes[0].driver.gain = -3;
        const changedSource = await Acoustics.calculateVertical(s, .8);
        assert(changedSource.iterations > 0, 'champ réutilisé après changement de source');
      });
      await testAsync('coupe verticale : retrait, toit et coffret masqués', async () => {
        const s = rigidScene();
        s.room = RoomShape.normalize({ ...s.room, shape: 'l', notchX: 1, notchY: 1, roof: 'gable', eaveZ: 1.5 });
        for (const x of [1.4, 2.3]) {
          const map = await Acoustics.calculateVertical(s, x);
          let exterior = 0, solid = 0, air = 0;
          map.values.forEach((value, i) => {
            const y = (map.yEdges[i % map.nx] + map.yEdges[i % map.nx + 1]) / 2;
            const z = (map.zEdges[Math.floor(i / map.nx)] + map.zEdges[Math.floor(i / map.nx) + 1]) / 2;
            if (!RoomShape.inside(s.room, x, y, z)) { exterior++; assert(value === null, 'extérieur ou toit coloré'); }
            else if (RoomGeometry.containsPoint(s.boxes[0], [x, y, z], -1e-10)) { solid++; assert(value === null, 'coffret coloré'); }
            else if (value !== null) air++;
          });
          assert(air > 0 && (x !== 1.4 || solid > 0) && (x !== 2.3 || exterior > 0),
            'masques de coupe incomplets : ' + [x, exterior, solid, air].join(', '));
        }
      });
      await testAsync('acoustique numérique : conservation des creux sous −30 dB', async () => {
        const s = rigidScene(); s.room.q = 100;
        const prepared = NumericalAcoustics.prepare(s, { cacheFrequencies: true });
        let checked = false;
        for (const frequency of [100, 200, 50]) {
          const map = await prepared(frequency, null, undefined, true);
          const finite = map.values.filter(Number.isFinite), minimum = Math.min(...finite);
          if (minimum >= -30) continue;
          const pointAt = index => {
            const i = index % map.nx, j = Math.floor(index / map.nx) % map.ny, k = Math.floor(index / (map.nx * map.ny));
            return { x: (map.xEdges[i] + map.xEdges[i + 1]) / 2, y: (map.yEdges[j] + map.yEdges[j + 1]) / 2,
              z: (map.zEdges[k] + map.zEdges[k + 1]) / 2 };
          };
          const low = await prepared(frequency, pointAt(map.values.indexOf(minimum)));
          const high = await prepared(frequency, pointAt(map.values.indexOf(0)));
          const expected = Math.max(-60, 20 * Math.log10(Math.hypot(low.re, low.im) / Math.hypot(high.re, high.im)));
          assert(near(minimum, expected, 1e-8), 'niveau profond incorrect ou écrêté à −30 dB');
          checked = true; break;
        }
        assert(checked, 'aucun creux sous −30 dB dans les scènes de test');
      });
      await testAsync('acoustique numérique : carte et mesure avec 16 caissons', async () => {
        const s = rigidScene(), box = s.boxes[0];
        s.room = RoomShape.normalize({ x: 4, y: 4, z: 2.4, q: 20 }); s.slice = 1.2;
        s.boxes = Array.from({ length: 16 }, (_, i) => ({ ...JSON.parse(JSON.stringify(box)), x: .3 + i % 4 * .8, y: .3 + Math.floor(i / 4) * .8 }));
        const map = await Acoustics.calculate(s), point = await Acoustics.pressure(s, { x: 3.6, y: 3.6, z: 1.2 });
        assert(map.values.some(Number.isFinite) && map.residual <= 1e-7 && Number.isFinite(point.re) && Number.isFinite(point.im)
          && Math.hypot(point.re, point.im) > 0, 'carte ou mesure à 16 caissons invalide');
      });
      await testAsync('acoustique numérique : phase et niveau du crossover au micro', async () => {
        const s = rigidScene(), point = { x: .6, y: .8, z: 1.2 };
        s.room = RoomShape.normalize({ x: 2, y: 2, z: 1.8, q: 20 });
        s.boxes[0].x = .2; s.boxes[0].y = .2; s.frequency = 50;
        const baseline = await Acoustics.pressure(s, point);
        s.boxes[0].driver.response.crossover = { mode: 'lowpass',
          high: { frequency: 25, type: 'butterworth', slope: 12 },
          low: { frequency: 40, type: 'linkwitz-riley', slope: 24 } };
        const filtered = await Acoustics.pressure(s, point), expected = SubResponse.evaluate(s.boxes[0].driver, 50);
        const norm = baseline.re ** 2 + baseline.im ** 2;
        const actual = [(filtered.re * baseline.re + filtered.im * baseline.im) / norm,
          (filtered.im * baseline.re - filtered.re * baseline.im) / norm];
        assert(Number.isFinite(actual[0]) && Number.isFinite(actual[1])
          && near(actual[0], expected[0], 1e-4) && near(actual[1], expected[1], 1e-4),
        'crossover absent ou phase incorrecte dans le solveur réel');
        s.frequency = 200; delete s.boxes[0].driver.response.crossover;
        const unfiltered = await Acoustics.pressure(s, point);
        s.boxes[0].driver.response.crossover = { mode: 'lowpass',
          high: { frequency: 10, type: 'butterworth', slope: 6 },
          low: { frequency: 10, type: 'butterworth', slope: 300 } };
        const quiet = await Acoustics.pressure(s, point), filter = SubResponse.evaluate(s.boxes[0].driver, 200);
        const scale = filter[0] ** 2 + filter[1] ** 2;
        const restored = [(quiet.re * filter[0] + quiet.im * filter[1]) / scale,
          (quiet.im * filter[0] - quiet.re * filter[1]) / scale];
        const error = Math.hypot(restored[0] - unfiltered.re, restored[1] - unfiltered.im) / Math.hypot(unfiltered.re, unfiltered.im);
        const map = await Acoustics.calculate(s);
        assert(error < 1e-4 && map.values.some(Number.isFinite), 'signal très atténué perdu ou mal normalisé');
        let preview = [];
        await Acoustics.measureResponse(s, point, () => false, () => {}, curve => { preview = curve; }, { previewOnly: true });
        assert(preview.length === 12 && preview.every(p => Number.isFinite(p.db)), 'aperçu interrompu par une forte atténuation');
      });
      await testAsync('acoustique numérique : les subs entreposés ne rayonnent pas', async () => {
        const s = rigidScene(), box = JSON.parse(JSON.stringify(s.boxes[0]));
        box.x = 1.2; box.y = 1.2; box.driver.gain = 20;
        const point = { x: 1, y: 1, z: 1 };
        s.storage = [[box]];
        const stored = await Acoustics.pressure(s, point);
        delete s.storage;
        const activeOnly = await Acoustics.pressure(s, point);
        assert(Number.isFinite(stored.re) && Number.isFinite(stored.im)
          && near(stored.re, activeOnly.re, 1e-12) && near(stored.im, activeOnly.im, 1e-12),
        'un sub entreposé modifie le champ acoustique');
      });
      await testAsync('sourdine : sources indépendantes et coffrets conservés', async () => {
        const s = rigidScene(), second = JSON.parse(JSON.stringify(s.boxes[0]));
        s.boxes[0].x = .4; second.x = 1.4; s.boxes.push(second);
        const point = { x: 1, y: 2, z: 1.2 }, both = await Acoustics.pressure(s, point), bothMap = await Acoustics.calculateVolume(s);
        s.boxes[0].muted = true;
        const onlySecond = await Acoustics.pressure(s, point), map = await Acoustics.calculateVolume(s);
        assert(near(map.occupiedVolume, .25, 1e-10), 'coffret en sourdine retiré du maillage');
        assert(map.values.some((v, i) => v !== null && bothMap.values[i] !== null && Math.abs(v - bothMap.values[i]) > .1),
          'carte non recalculée après la mise en sourdine');
        s.boxes[0].muted = false; s.boxes[1].muted = true;
        const onlyFirst = await Acoustics.pressure(s, point);
        assert(Math.hypot(both.re - onlyFirst.re - onlySecond.re, both.im - onlyFirst.im - onlySecond.im)
          / Math.hypot(both.re, both.im) < 1e-4, 'sourdine sans effet sur la somme des sources');
        s.boxes[0].muted = true;
        for (const calculate of [() => Acoustics.calculateVolume(s), () => Acoustics.pressure(s, point), () => Acoustics.measureResponse(s, point)]) {
          let rejected = false; try { await calculate(); } catch (error) { rejected = /sourdine/.test(error.message); }
          assert(rejected, 'silence total non signalé');
        }
        s.boxes[0].muted = 'true';
        let invalid = false; try { Acoustics.validate(s); } catch (error) { invalid = /sourdine/.test(error.message); }
        assert(invalid, 'état de sourdine invalide accepté');
        s.boxes[0].muted = true; s.boxes[1].muted = false; s.boxes[0].y = 0;
        await Acoustics.pressure(s, point);
        s.boxes[0].muted = false;
        let blocked = false; try { await Acoustics.pressure(s, point); } catch (error) { blocked = /obstrué/.test(error.message); }
        assert(blocked, 'haut-parleur actif obstrué non signalé');
      });
      await testAsync('workers : balayage, progression, annulation et erreur', async () => {
        const s = rigidScene(); s.room = RoomShape.normalize({ x: 2, y: 2, z: 1.8, q: 20 });
        s.boxes[0].x = .25; const point = { x: 1.5, y: 1.5, z: 1 };
        const progress = [], urls = [], OriginalWorker = globalThis.Worker;
        let parallel;
        try {
          globalThis.Worker = class extends OriginalWorker {
            constructor(url) { urls.push(url); super(url); }
          };
          parallel = await Acoustics.measureResponse(s, point, () => false,
            (done, total) => progress.push([done, total]), undefined, { step: 4, parallel: true });
        } finally { globalThis.Worker = OriginalWorker; }
        assert(urls.length && urls.every(url => url.startsWith('blob:')), 'worker nécessitant l’accès direct à un fichier');
        const serial = await Acoustics.measureResponse(s, point, () => false, () => {}, undefined, { step: 4 });
        assert(parallel.length === 48 && parallel.at(-1).frequency === 200 && parallel.every((p, i) =>
          p.frequency === serial[i].frequency && Math.abs(p.db - serial[i].db) < .02), 'courbe parallèle différente du solveur séquentiel');
        assert(progress.length === 48 && progress.every(([done, total], i) => done === i + 1 && total === 48),
          'progression parallèle incorrecte');
        let cancelled = false, calls = 0, aborted = false;
        try {
          await Acoustics.measureResponse(s, point, () => cancelled, () => { calls++; cancelled = true; }, undefined, { step: 4, parallel: true });
        } catch (error) { aborted = error.name === 'AbortError'; }
        assert(aborted && calls === 1, 'balayage parallèle non annulé après la première fréquence');
        s.boxes[0].y = 0;
        let blocked = false;
        try { await Acoustics.measureResponse(s, point, () => false, () => {}, undefined, { step: 4, parallel: true }); }
        catch (error) { blocked = /parallèle impossible/.test(error.message) && /obstrué/.test(error.message); }
        assert(blocked, 'erreur du worker non signalée');
      });
      await testAsync('workers : aperçu progressif et champs réutilisés après déplacement', async () => {
        const s = rigidScene(); s.room = RoomShape.normalize({ x: 2, y: 2, z: 1.8, q: 21 });
        s.boxes[0].x = .25; const point = { x: 1.5, y: 1.5, z: 1 }, moved = { ...point, x: 1.3 };
        const reference = NumericalAcoustics.prepare(s), powers = [];
        for (const frequency of Acoustics.previewFrequencies) {
          const p = await reference(frequency, point); powers.push(p.re * p.re + p.im * p.im);
        }
        const peak = Math.max(...powers), expected = powers.map(p => 10 * Math.log10(Math.max(p / peak, 1e-12)));
        const OriginalWorker = globalThis.Worker, originalPrepare = NumericalAcoustics.prepare;
        let workers = 0, hits = 0, preview;
        try {
          NumericalAcoustics.prepare = (...args) => {
            const prepared = originalPrepare(...args);
            const measured = async (...values) => { const result = await prepared(...values); if (result.cached) hits++; return result; };
            measured.cachedSolution = prepared.cachedSolution; measured.cacheSolution = prepared.cacheSolution;
            return measured;
          };
          globalThis.Worker = class extends OriginalWorker { constructor(url) { super(url); workers++; } };
          const updates = [];
          await Acoustics.measureResponse(s, point, () => false, () => {}, (curve, done, total) => {
            assert(total === 12 && curve.length === done && curve.every((p, i) => !i || p.frequency > curve[i - 1].frequency),
              'aperçu parallèle non trié ou progression incorrecte');
            updates.push(done); preview = curve;
          }, { previewOnly: true, parallel: true });
          assert(workers > 0 && workers <= 4 && updates.length === 12 && preview.every((p, i) =>
            p.frequency === Acoustics.previewFrequencies[i] && Math.abs(p.db - expected[i]) < .02), 'aperçu parallèle différent du solveur normal');
          const count = workers; let cached;
          await Acoustics.measureResponse(s, moved, () => false, () => {}, curve => { cached = curve; }, { previewOnly: true, parallel: true });
          assert(workers === count && hits === 12 && cached.length === 12 && cached.some((p, i) => Math.abs(p.db - preview[i].db) > .01),
            'déplacement du micro relançant des workers ou réutilisant la mauvaise pression');
          let normal;
          await Acoustics.measureResponse(s, moved, () => false, () => {}, curve => { normal = curve; }, { previewOnly: true });
          assert(hits === 24 && normal.every((p, i) => Math.abs(p.db - cached[i].db) < 1e-10), 'champs parallèles non réutilisés en mode normal');
          s.room.q++;
          let cancelled = false, calls = 0, aborted = false;
          try {
            await Acoustics.measureResponse(s, point, () => cancelled, () => {}, () => { calls++; cancelled = true; }, { previewOnly: true, parallel: true });
          } catch (error) { aborted = error.name === 'AbortError'; }
          assert(workers > count && aborted && calls === 1, 'invalidation ou annulation de l’aperçu parallèle incorrecte');
          s.boxes[0].y = 0;
          let blocked = false;
          try { await Acoustics.measureResponse(s, point, () => false, () => {}, () => {}, { previewOnly: true, parallel: true }); }
          catch (error) { blocked = /obstrué/.test(error.message); }
          assert(blocked, 'erreur de l’aperçu parallèle non signalée');
        } finally { globalThis.Worker = OriginalWorker; NumericalAcoustics.prepare = originalPrepare; }
      });
      await testAsync('coffrets rigides : bande complète, masque intérieur et symétrie à Q élevé', async () => {
        const s = rigidScene(); s.room.q = 100; s.slice = .25;
        s.cabinetObstacles = false;
        for (const frequency of [15, 100, 200]) {
          s.frequency = frequency; const map = await Acoustics.calculateVolume(s);
          assert(map.cabinetObstacles && near(map.occupiedVolume, .125, 1e-10) && map.residual <= 1e-5, 'modèle solide absent ou solveur imprécis');
          for (let k = 0; k < map.nz; k++) for (let j = 0; j < map.ny; j++) for (let i = 0; i < map.nx; i++) {
            const point = [(map.xEdges[i] + map.xEdges[i + 1]) / 2, (map.yEdges[j] + map.yEdges[j + 1]) / 2, map.heights[k]];
            const a = map.values[(k * map.ny + j) * map.nx + i], b = map.values[(k * map.ny + j) * map.nx + map.nx - 1 - i];
            assert((a === null) === RoomGeometry.containsPoint(s.boxes[0], point), 'masque du coffret incorrect');
            assert(a === null ? b === null : b !== null && near(a, b, .02), 'symétrie perdue');
          }
        }
        const slice = await Acoustics.calculate(s);
        assert(slice.values.some(v => v === null) && slice.values.some(Number.isFinite), 'coupe montrant de l’air dans le coffret');
      });
      await testAsync('coffrets rigides : conservation du débit et pression moyenne du volume d’air', async () => {
        const s = rigidScene(); s.room = RoomShape.normalize({ x: 2, y: 2, z: 1.8, q: 20 });
        s.boxes[0].x = .2; s.boxes[0].y = .35;
        s.boxes[0].emitters[0].sd = 530;
        const mesh = NumericalAcoustics.grid(s.room, s.boxes), prepared = NumericalAcoustics.prepare(s);
        let re = 0, im = 0;
        for (let i = 0; i < mesh.cells.length; i++) {
          const [x, y, z] = mesh.positions[i], p = await prepared(15, { x, y, z });
          re += p.re * mesh.volumes[i]; im += p.im * mesh.volumes[i];
        }
        const wave = (2 * Math.PI * 15 / 343) ** 2, loss = wave / s.room.q, denominator = wave * wave + loss * loss;
        const flux = 530 / (Math.PI * (.3048 / 2) ** 2 * 10000);
        const expected = [-wave / denominator * flux, -loss / denominator * flux];
        assert(Math.hypot(re - expected[0], im - expected[1]) / Math.hypot(...expected) < 1e-4, 'pression intégrée incompatible avec le débit injecté et les parois rigides');
      });
      await testAsync('coffrets rigides : effet acoustique à source et réponse inchangées', async () => {
        const s = rigidScene(), box = s.boxes[0], point = { x: 1.5, y: 2.7, z: .8 };
        Object.assign(box, { w: 1.4, h: 1.2, x: .8 }); Object.assign(box.emitters[0], { x: .7, z: .6 });
        s.frequency = 100;
        const before = RoomGeometry.sourceSamples(box), a = await Acoustics.pressure(s, point);
        box.d = 1.5;
        assert(JSON.stringify(before) === JSON.stringify(RoomGeometry.sourceSamples(box)), 'source déplacée par le test');
        const b = await Acoustics.pressure(s, point);
        assert(Math.hypot(a.re - b.re, a.im - b.im) / Math.hypot(a.re, a.im) > .01, 'volume du coffret sans effet sur la pression');
        const c = ModalReference.pressure(s, point); box.d = .5; const d = ModalReference.pressure(s, point);
        assert(near(c.re, d.re, 1e-12) && near(c.im, d.im, 1e-12), 'modèle de référence modifié par le volume du coffret');
      });
      await testAsync('coffrets rigides : pièce en L sous toit incliné à 200 Hz', async () => {
        const s = rigidScene();
        s.room = RoomShape.normalize({ x: 2, y: 2, z: 1.8, q: 100, shape: 'l', notchX: .6, notchY: .6, roof: 'gable', eaveZ: 1.2 });
        s.boxes[0].x = .2; s.boxes[0].y = .2; s.frequency = 200;
        const map = await Acoustics.calculateVolume(s);
        assert(map.cabinetObstacles && map.residual <= 1e-7 && near(map.occupiedVolume, .125, 1e-10), 'coffret et géométrie de pièce non combinés');
        assert(map.values.some(v => v === null) && map.values.filter(v => v !== null).every(Number.isFinite), 'masque ou solution sous toit invalide');
      });
      await testAsync('coffrets rigides : six faces tournées, émetteurs obstrués et microphone intérieur', async () => {
        const s = rigidScene(), box = s.boxes[0], point = { x: .5, y: 2.5, z: 1.1 };
        box.y = .8; box.z = .5; box.angle = 37;
        for (const face of RoomGeometry.faces) {
          box.emitters[0].face = face;
          const p = await Acoustics.pressure(s, point);
          assert(Number.isFinite(p.re) && Number.isFinite(p.im) && p.residual <= 1e-5, 'face non résolue : ' + face);
        }
        box.angle = 0; box.z = 0;
        let blocked = false; try { await Acoustics.pressure(s, point); } catch (e) { blocked = /obstrué/.test(e.message); }
        assert(blocked, 'haut-parleur inférieur rayonnant à travers le plancher');
        box.emitters[0].face = 'front'; box.y = 0;
        blocked = false; try { await Acoustics.pressure(s, point); } catch (e) { blocked = /obstrué/.test(e.message); }
        assert(blocked, 'haut-parleur avant rayonnant à travers le mur');
        box.y = .5; s.boxes.push({ ...box, y: 0 });
        blocked = false; try { await Acoustics.pressure(s, point); } catch (e) { blocked = /obstrué/.test(e.message); }
        assert(blocked, 'haut-parleur rayonnant à travers le caisson adjacent');
        s.boxes.pop();
        let inside = false; try { await Acoustics.pressure(s, { x: 1.5, y: .75, z: .25 }); } catch (e) { inside = /intérieur d’un coffret/.test(e.message); }
        assert(inside, 'microphone admis dans le solide');
        const above = await Acoustics.pressure(s, { x: 1.5, y: .75, z: 1.2 });
        assert(Number.isFinite(above.re), 'air au-dessus du caisson traité comme un solide');
      });
      await testAsync('coffrets rigides : annulation globale et troisième source active', async () => {
        const s = rigidScene(), opposite = JSON.parse(JSON.stringify(s.boxes[0])); opposite.driver.invert = true; s.boxes.push(opposite);
        let cancelled = false; try { await Acoustics.calculate(s); } catch (e) { cancelled = /sources se compensent/.test(e.message); }
        assert(cancelled, 'champ annulé remplacé par du bruit numérique');
        const third = JSON.parse(JSON.stringify(s.boxes[0])); third.y = 1.5; s.boxes.push(third);
        const point = { x: .7, y: 2, z: 1.2 }, all = await Acoustics.pressure(s, point);
        const alone = await Acoustics.pressure({ ...s, boxes: [third] }, point);
        assert(Number.isFinite(all.re) && Number.isFinite(alone.re), 'deux premières sources annulées rejetant la troisième source active');
      });
      await testAsync('interface réelle : sourdine individuelle, silence total et restauration', async () => {
        const target = document.createElement('iframe'), storage = memoryStorage(), project = rigidScene(), key = 'subwoofer-room.project.v2';
        project.room = RoomShape.normalize({ x: 2, y: 2, z: 1.8, q: 20 });
        project.boxes[0].x = .25; project.boxes[0].arrayId = 1; project.boxes[0].locked = true;
        project.boxes.push({ ...JSON.parse(JSON.stringify(project.boxes[0])), x: .75 });
        project.microphone = { enabled: true, x: 1.5, y: 1.5, z: 1 };
        storage.setItem(key, JSON.stringify(project)); document.body.appendChild(target);
        try {
          await loadApplication(target, storage);
          let child = target.contentWindow, doc = target.contentDocument;
          child.I18n.setLanguage('fr');
          const el = id => doc.getElementById(id);
          const waitFor = async condition => {
            const start = performance.now();
            while (!condition()) {
              if (performance.now() - start > 30000) throw new Error(el('calculation-status').textContent);
              await new Promise(resolve => setTimeout(resolve, 50));
            }
          };
          await waitFor(() => /coffrets maillés/.test(el('calculation-status').textContent));
          doc.querySelector('.sub-card').click();
          el('mute-sub').click();
          assert(el('mute-sub').getAttribute('aria-pressed') === 'true'
            && child.getComputedStyle(el('mute-sub')).backgroundColor === 'rgb(173, 36, 36)', 'bouton non rouge ou inactif sur un array verrouillé');
          await waitFor(() => /1 surface\(s\) émissive\(s\)/.test(el('calculation-status').textContent));
          const select = el('box-select'); select.value = '1'; select.dispatchEvent(new child.Event('change', { bubbles: true }));
          assert(el('mute-sub').getAttribute('aria-pressed') === 'false' && /S1 · Sourdine/.test(el('sub-list').textContent),
            'sourdine propagée à tout l’array ou indicateur absent');
          el('mute-sub').click();
          assert(/Tous les subs sont en sourdine/.test(el('calculation-status').textContent)
            && /Tous les subs sont en sourdine/.test(el('mic-status').textContent) && el('mic-calculate').disabled,
          'ancienne carte ou mesure conservée pendant le silence total');
          child.dispatchEvent(new child.Event('pagehide'));
          assert(JSON.parse(storage.getItem(key)).boxes.every(box => box.muted), 'sourdine absente de la sauvegarde');
          await loadApplication(target, storage); child = target.contentWindow; doc = target.contentDocument; child.I18n.setLanguage('fr');
          doc.querySelector('.sub-card').click();
          assert(el('mute-sub').getAttribute('aria-pressed') === 'true' && /sourdine/.test(el('calculation-status').textContent),
            'sourdine perdue au rechargement');
          el('mute-sub').click();
          assert(el('mute-sub').getAttribute('aria-pressed') === 'false', 'désactivation de la sourdine impossible');
          await waitFor(() => /1 surface\(s\) émissive\(s\)/.test(el('calculation-status').textContent));
          assert(!/sourdine/.test(el('mic-status').textContent), 'mesure non relancée après désactivation');
        } finally { fixtureStores.delete(target.dataset.storageId); target.remove(); }
      });
      await testAsync('interface réelle : Sd par haut-parleur, persistance et ancien choix de modèle ignoré', async () => {
        const target = document.createElement('iframe'), storage = memoryStorage(), project = rigidScene(), key = 'subwoofer-room.project.v2';
        project.room = RoomShape.normalize({ x: 2, y: 2, z: 1.8, q: 20 });
        project.cabinetObstacles = false;
        project.boxes[0].emitters.push({ face: 'back', diameter: 6, x: .25, z: .25, sd: 100 });
        storage.setItem(key, JSON.stringify(project)); document.body.appendChild(target);
        try {
          await loadApplication(target, storage);
          let child = target.contentWindow, childDoc = target.contentDocument;
          child.I18n.setLanguage('fr');
          await new Promise((resolve, reject) => {
            const start = performance.now(), check = () => {
              const status = childDoc.getElementById('calculation-status').textContent;
              if (/coffrets maillés/.test(status)) resolve();
              else if (!childDoc.getElementById('error').hidden || performance.now() - start > 20000) reject(new Error(childDoc.getElementById('error').textContent || status));
              else setTimeout(check, 50);
            }; check();
          });
          assert(!childDoc.getElementById('cabinet-obstacles') && /0.125 m³/.test(childDoc.getElementById('calculation-status').textContent), 'ancien choix désactivant les solides');
          const edit = () => childDoc.querySelector('[data-edit-sub]').click();
          const set = (id, value) => { const input = childDoc.getElementById(id); input.value = value; input.dispatchEvent(new child.Event('input', { bubbles: true })); };
          const saved = () => { child.dispatchEvent(new child.Event('pagehide')); return JSON.parse(storage.getItem(key)); };
          edit(); set('emitter-sd', 530); childDoc.getElementById('draw-box').click();
          assert(childDoc.getElementById('drawing-sd').value === '530', 'Sd absent de l’éditeur de face');
          set('drawing-sd', 400); childDoc.getElementById('drawing-apply').click();
          assert(childDoc.getElementById('emitter-sd').value === '400', 'Sd du dessin non appliqué');
          childDoc.getElementById('sub-cancel').click(); edit();
          assert(childDoc.getElementById('emitter-sd').value === '', 'annulation du parent conservant le Sd');
          set('emitter-sd', 530); childDoc.getElementById('sub-apply').click();
          assert(saved().boxes[0].emitters[0].sd === 530 && !('cabinetObstacles' in saved()), 'Sd ou migration du projet incorrect');
          await loadApplication(target, storage); child = target.contentWindow; childDoc = target.contentDocument;
          edit(); assert(childDoc.getElementById('emitter-sd').value === '530', 'Sd perdu au rechargement');
          const select = childDoc.getElementById('emitter-select'); select.value = '1'; select.dispatchEvent(new child.Event('change', { bubbles: true }));
          assert(childDoc.getElementById('emitter-sd').value === '100', 'Sd non indépendant par haut-parleur');
          set('emitter-sd', ''); childDoc.getElementById('sub-apply').click();
          assert(!('sd' in saved().boxes[0].emitters[1]), 'effacer Sd ne restaurant pas le diamètre nominal');
          child.I18n.setLanguage('fr');
          const waitFor = condition => new Promise((resolve, reject) => {
            const start = performance.now(), check = () => {
              if (condition()) resolve();
              else if (performance.now() - start > 30000) reject(new Error(childDoc.getElementById('mic-status').textContent));
              else setTimeout(check, 10);
            }; check();
          });
          const mic = childDoc.getElementById('mic-enabled'), plot = childDoc.getElementById('mic-plot');
          mic.checked = true; mic.dispatchEvent(new child.Event('change', { bubbles: true }));
          await waitFor(() => plot.dataset.preview === 'true');
          assert(!childDoc.getElementById('mic-response').hidden, 'aperçu non affiché');
          mic.checked = false; mic.dispatchEvent(new child.Event('change', { bubbles: true }));
          assert(plot.dataset.preview === 'false' && childDoc.getElementById('mic-response').hidden, 'aperçu obsolète conservé après désactivation');
          mic.checked = true; mic.dispatchEvent(new child.Event('change', { bubbles: true }));
          await waitFor(() => !childDoc.getElementById('mic-calculate').disabled);
          assert(childDoc.getElementById('mic-progress').hidden && plot.dataset.preview === 'true', 'balayage lancé sans clic');
          const step = childDoc.getElementById('mic-step');
          const parallel = childDoc.getElementById('mic-parallel'); parallel.checked = false;
          step.value = '4'; step.dispatchEvent(new child.Event('change', { bubbles: true }));
          childDoc.getElementById('mic-calculate').click();
          await waitFor(() => /^48 points/.test(childDoc.getElementById('mic-status').textContent));
          assert(plot.dataset.preview === 'false' && childDoc.getElementById('mic-progress').max === 48
            && /calcul normal/.test(childDoc.getElementById('mic-status').textContent), 'balayage normal à 4 Hz incorrect');
          step.value = '1'; step.dispatchEvent(new child.Event('change', { bubbles: true }));
          assert(plot.dataset.preview === 'true' && childDoc.getElementById('mic-progress').hidden, 'changement de pas conservant un résultat périmé');
          childDoc.getElementById('mic-calculate').click();
          await waitFor(() => /^186 points/.test(childDoc.getElementById('mic-status').textContent));
          assert(plot.dataset.preview === 'false' && childDoc.getElementById('mic-progress').max === 186, 'résultat final encore marqué provisoire');
          step.value = '5'; step.dispatchEvent(new child.Event('change', { bubbles: true }));
          parallel.checked = true;
          childDoc.getElementById('mic-calculate').click();
          assert(parallel.disabled, 'mode parallèle modifiable pendant le calcul');
          await waitFor(() => /^38 points/.test(childDoc.getElementById('mic-status').textContent));
          assert(!parallel.disabled && /calcul parallèle/.test(childDoc.getElementById('mic-status').textContent),
            'résultat parallèle ou durée non affiché');
        } finally { fixtureStores.delete(target.dataset.storageId); target.remove(); }
      });
      await testAsync('micro interface : effacement immédiat pendant le glissement et reprise aperçu puis courbe précise', async () => {
        const target = document.createElement('iframe'), storage = memoryStorage(), project = rigidScene();
        project.room = RoomShape.normalize({ x: 2, y: 2, z: 1.8, q: 20 });
        storage.setItem('subwoofer-room.project.v2', JSON.stringify(project)); document.body.appendChild(target);
        try {
          await loadApplication(target, storage);
          const child = target.contentWindow, childDoc = target.contentDocument, requests = [];
          child.I18n.setLanguage('fr');
          child.Acoustics.measureResponse = (state, point, cancelled, progress, preview, options) =>
            new Promise(resolve => requests.push({ point, cancelled, progress, preview, options, resolve }));
          const el = id => childDoc.getElementById(id), canvas = el('scene'), plot = el('mic-plot');
          canvas.setPointerCapture = () => {};
          const pointer = (type, x, y, options = {}) => {
            const rect = canvas.getBoundingClientRect();
            canvas.dispatchEvent(new child.PointerEvent(type, { bubbles: true, button: 0, pointerId: 1,
              clientX: rect.left + x * rect.width / canvas.width, clientY: rect.top + y * rect.height / canvas.height, ...options }));
          };
          const tick = ms => new Promise(resolve => setTimeout(resolve, ms));
          const waitFor = async condition => {
            const start = performance.now();
            while (!condition()) {
              if (performance.now() - start > 5000) throw new Error(el('mic-status').textContent);
              await tick(10);
            }
          };
          const hasCurve = () => {
            const pixels = plot.getContext('2d').getImageData(0, 0, plot.width, plot.height).data;
            for (let i = 0; i < pixels.length; i += 4)
              if ((pixels[i] === 234 && pixels[i + 1] === 198 && pixels[i + 2] === 92)
                || (pixels[i] === 99 && pixels[i + 1] === 215 && pixels[i + 2] === 240)) return true;
            return false;
          };
          const precise = Array.from({ length: 186 }, (_, i) => ({ frequency: 15 + i, db: -i / 10 }));
          const preview = request => request.preview([precise[0], precise[185]], 2, 12);
          const finishPreview = async request => {
            assert(request.options.previewOnly, 'calcul final lancé automatiquement');
            preview(request); request.resolve(); await waitFor(() => !el('mic-calculate').disabled);
          };
          el('view-top').click();
          el('mic-enabled').checked = true; el('mic-enabled').dispatchEvent(new child.Event('change', { bubbles: true }));
          await waitFor(() => requests.length === 1);
          preview(requests[0]);
          assert(hasCurve() && plot.dataset.preview === 'true', 'aperçu absent avant déplacement');
          pointer('pointerdown', 500, 355);
          assert(!hasCurve() && requests[0].cancelled() && el('mic-progress').hidden, 'aperçu ou calcul précédent conservé en saisissant le micro');
          pointer('pointermove', 540, 355);
          preview(requests[0]); requests[0].resolve();
          await tick(250);
          assert(!hasCurve() && requests.length === 1 && /relâchez/.test(el('mic-status').textContent), 'ancienne mesure réaffichée ou recalcul pendant le glissement');
          pointer('pointerup', 540, 355);
          assert(!hasCurve(), 'ancienne courbe réaffichée au relâchement');
          await waitFor(() => requests.length === 2);
          assert(requests[1].point.x > requests[0].point.x, 'nouvelle mesure à l’ancienne position');
          await finishPreview(requests[1]);
          assert(hasCurve() && plot.dataset.preview === 'true', 'nouvel aperçu non tracé');
          await tick(250);
          assert(requests.length === 2 && el('mic-progress').hidden, 'balayage lancé sans clic');
          el('mic-step').value = '3'; el('mic-step').dispatchEvent(new child.Event('change', { bubbles: true }));
          el('mic-calculate').click(); await waitFor(() => requests.length === 3);
          assert(requests[2].options.step === 3 && !el('mic-progress').hidden && el('mic-progress').max === 63, 'pas ou progression incorrect au clic');
          pointer('pointerdown', 540, 355);
          assert(!hasCurve() && requests[2].cancelled(), 'calcul final obsolète non annulé');
          requests[2].resolve(precise); pointer('pointercancel', 540, 355);
          await waitFor(() => requests.length === 4);
          await finishPreview(requests[3]); el('mic-calculate').click(); await waitFor(() => requests.length === 5);
          requests[4].resolve(precise); await waitFor(() => /^186 points/.test(el('mic-status').textContent));
          assert(hasCurve() && plot.dataset.preview === 'false', 'courbe précise non substituée à l’aperçu');
          el('mic-step').value = '5'; el('mic-step').dispatchEvent(new child.Event('change', { bubbles: true }));
          assert(plot.dataset.preview === 'true' && el('mic-progress').hidden, 'ancienne courbe conservée après changement de pas');
          el('mic-x').value = 1500; el('mic-x').dispatchEvent(new child.Event('input', { bubbles: true }));
          assert(!hasCurve(), 'ancienne courbe conservée après saisie numérique');
          await waitFor(() => requests.length === 6);
          assert(requests[5].point.x === 1.5 && requests[5].options.parallel, 'coordonnée ou mode parallèle ignoré');
          el('mic-parallel').checked = false; el('mic-parallel').dispatchEvent(new child.Event('change', { bubbles: true }));
          assert(requests[5].cancelled(), 'changement de mode sans annulation de l’aperçu');
          requests[5].resolve(); await waitFor(() => requests.length === 7);
          assert(!requests[6].options.parallel, 'aperçu normal non relancé');
          await finishPreview(requests[6]);
          assert(hasCurve() && plot.dataset.preview === 'true', 'aperçu numérique absent');
          child.dispatchEvent(new child.Event('pagehide'));
          assert(JSON.parse(storage.getItem('subwoofer-room.project.v2')).microphone.step === 5, 'pas non sauvegardé');
          await loadApplication(target, storage);
          assert(target.contentDocument.getElementById('mic-step').value === '5', 'pas perdu au rechargement');
        } finally { fixtureStores.delete(target.dataset.storageId); target.remove(); }
      });
      await testAsync('polygone : solveur, masque extérieur et réutilisation précise entre fréquences', async () => {
        const s = scene(); s.room = RoomShape.moveBoundary(RoomShape.normalize({ ...s.room, x: 2, y: 2, z: 1.8 }), 2, [-.4, -.2], true).room;
        s.boxes[0].x = .2; s.boxes[0].y = .2;
        const map = await Acoustics.calculateVolume(s), prepared = NumericalAcoustics.prepare(s), point = { x: .7, y: .8, z: 1 };
        assert(map.values.some(v => v === null) && map.values.filter(v => v !== null).every(Number.isFinite) && map.residual <= 1e-5, 'polygone non résolu ou extérieur inclus');
        for (const frequency of [49, 50, 51, 100, 200]) {
          const warm = await prepared(frequency, point), cold = await Acoustics.pressure({ ...s, frequency }, point);
          assert(warm.residual <= 1e-5 && Math.abs(20 * Math.log10(Math.hypot(warm.re, warm.im) / Math.hypot(cold.re, cold.im))) < .02, 'réutilisation modifiant la précision');
        }
      });
      await testAsync('micro numérique : balayage complet dans une pièce en L avec toit incliné', async () => {
        const s = scene();
        s.room = RoomShape.normalize({ x: 2, y: 2, z: 1.8, q: 20, shape: 'l', notchX: .6, notchY: .6, roof: 'gable', eaveZ: 1.2 });
        s.boxes[0].x = .2; s.boxes[0].y = .2;
        const curve = await Acoustics.measureResponse(s, { x: .9, y: .9, z: 1.1 });
        assert(curve.length === 186 && curve.every((p, i) => p.frequency === 15 + i && Number.isFinite(p.db)) && Math.max(...curve.map(p => p.db)) === 0, 'balayage irrégulier incomplet ou invalide');
      });
      await testAsync('acoustique numérique : L et toit, résidu, masque et annulation', async () => {
        const s = scene(); s.room = RoomShape.normalize({ ...s.room, shape: 'l', notchX: 2, notchY: 2, roof: 'gable', eaveZ: 1.8 });
        s.boxes[0].y = .2;
        s.frequency = 50;
        const map = await Acoustics.calculateVolume(s);
        const p = await Acoustics.pressure(s, { x: .8, y: 1.3, z: 1.1 });
        assert(Number.isFinite(p.re) && Number.isFinite(p.im) && p.residual <= 1e-5, 'mesure ponctuelle numérique invalide');
        assert(map.method === 'Volumes finis 3D' && map.residual <= 1e-5 && map.values.some(v => v === null), 'solveur absent, champ hors pièce ou résidu insuffisant');
        assert(map.values.filter(v => v !== null).every(v => Number.isFinite(v) && v >= -60 && v <= 0), 'champ numérique invalide');
        assert(Math.max(...map.values.filter(v => v !== null)) === 0, 'normalisation incorrecte');
        const rectangle = await Acoustics.calculateVolume({ ...s, room: { ...s.room, shape: 'rectangle' } });
        assert(map.values.some((v, i) => v !== null && rectangle.values[i] !== null && Math.abs(v - rectangle.values[i]) > 1), 'L seulement masqué, sans effet acoustique de ses parois');
        s.slice = 2.2;
        const slice = await Acoustics.calculate(s);
        assert(slice.nz === 1 && slice.heights[0] === 2.2 && slice.values.some(v => v === null) && slice.values.some(v => v !== null), 'coupe haute non limitée au volume sous le toit');
        let cancelled = false; try { await Acoustics.calculateVolume(s, () => true); } catch (e) { cancelled = e.name === 'AbortError'; }
        assert(cancelled, 'calcul obsolète non annulable');
        const opposite = JSON.parse(JSON.stringify(s.boxes[0])); opposite.driver.invert = true; s.boxes.push(opposite);
        let nullField = false; try { await Acoustics.calculateVolume(s); } catch (e) { nullField = /Champ nul/.test(e.message); }
        assert(nullField, 'annulation des sources remplacée par une carte de bruit numérique');
      });
      await testAsync('acoustique numérique : symétrie du toit et fréquences limites', async () => {
        const s = scene(); s.room = RoomShape.normalize({ ...s.room, roof: 'gable', eaveZ: 1.8 });
        s.boxes[0].y = .2;
        for (const frequency of [15, 100, 200]) {
          s.frequency = frequency; s.room.q = frequency >= 100 ? 100 : 20; const map = await Acoustics.calculateVolume(s);
          for (let k = 0; k < map.nz; k++) for (let j = 0; j < map.ny; j++) for (let i = 0; i < map.nx; i++) {
            const a = map.values[(k * map.ny + j) * map.nx + i], b = map.values[(k * map.ny + j) * map.nx + map.nx - 1 - i];
            assert(a === null ? b === null : b !== null && (a < -30 || b < -30
              ? near(10 ** (a / 20), 10 ** (b / 20), 1e-5) : near(a, b, 2e-3)),
            'symétrie latérale perdue sous le toit : ' + frequency + ' Hz, ' + a + ', ' + b);
          }
          assert(map.residual <= 1e-5, 'convergence insuffisante à ' + frequency + ' Hz');
          assert(Math.max(...map.spacing) <= 343 / (6 * 200), 'maillage insuffisant pour 200 Hz malgré le budget disponible');
        }
      });
      await upload('{');
      test('interface : ouverture invalide sans perte du projet', () => assert(!el('error').hidden && Number(el('room-q').value) === 44, 'fichier invalide non signalé ou projet modifié'));
      results.textContent = lines.join('\n') + '\n\n' + (failures ? failures + ' échec(s)' : 'Tous les tests ont réussi.');
      document.body.dataset.result = failures ? 'failed' : 'passed';
    }, 500);
  });
  loadApplication(frame, memoryStorage(), true).catch(error => {
    results.textContent = error.message; document.body.dataset.result = 'failed';
  });
})();
