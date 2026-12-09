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
    for (const f of [15, 100]) { s.frequency = f; Acoustics.validate(s); assert(Acoustics.calculate(s).values.length === 768, 'grille incorrecte'); }
    for (const f of [14, 101, 50.5]) {
      s.frequency = f; let rejected = false; try { Acoustics.validate(s); } catch (_) { rejected = true; }
      assert(rejected, 'fréquence invalide acceptée : ' + f);
    }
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
    const s = scene(), map = Acoustics.calculate(s), a = { x: .5 * 4 / 32, y: .5 * 5 / 24, z: s.slice };
    const b = { x: 16.5 * 4 / 32, y: 12.5 * 5 / 24, z: s.slice };
    const pa = Acoustics.pressure(s, a), pb = Acoustics.pressure(s, b);
    assert(map.values[0] > -30 && map.values[12 * 32 + 16] > -30, 'points de comparaison écrêtés');
    assert(near(20 * Math.log10(Math.hypot(pa.re, pa.im) / Math.hypot(pb.re, pb.im)), map.values[0] - map.values[12 * 32 + 16], 1e-9), 'pression calculée depuis des couleurs normalisées');
    s.boxes.push(JSON.parse(JSON.stringify(s.boxes[0])));
    const twice = Acoustics.pressure(s, a);
    assert(near(twice.re, 2 * pa.re, 1e-10) && near(twice.im, 2 * pa.im, 1e-10), 'somme complexe des subs incorrecte');
    s.boxes[1].driver.invert = true;
    const cancelled = Acoustics.pressure(s, a);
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
    for (const f of [15, 35, 100]) {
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
    const before = Acoustics.calculate(s).values;
    second.driver.response = { ...SubResponse.flat(), mode: 'curve', points: [{ frequency: 15, db: -12 }, { frequency: 100, db: -12 }] };
    assert(Acoustics.calculate(s).values.some((v, i) => Math.abs(v - before[i]) > 1), 'courbe sans effet dans la pièce');
    second.driver.response.filters = [{ frequency: 50, gain: 0, q: 0 }];
    let failed = false; try { Acoustics.validate(s); } catch (_) { failed = true; }
    assert(failed, 'Q invalide accepté dans un projet');
  });
  test('symétrie latérale et normalisation', () => {
    const map = Acoustics.calculate(scene());
    for (let j = 0; j < map.ny; j++) for (let i = 0; i < map.nx; i++)
      assert(near(map.values[j * map.nx + i], map.values[j * map.nx + map.nx - 1 - i], 1e-8), 'symétrie incorrecte');
    assert(near(Math.max(...map.values), 0, 1e-10), 'maximum non normalisé');
    assert(Math.min(...map.values) >= -30, 'limite visuelle non respectée');
  });
  test('volume : champ calculé en hauteur et normalisation globale', () => {
    const s = scene(); s.frequency = 80;
    const map = Acoustics.calculateVolume(s), layerSize = map.nx * map.ny;
    assert(map.nz > 1 && map.values.length === layerSize * map.nz && map.values.every(Number.isFinite), 'volume incomplet');
    assert(map.heights[0] > 0 && map.heights[map.nz - 1] < s.room.z, 'centres des cellules hors pièce');
    assert(near(map.heights[0], s.room.z / map.nz / 2, 1e-12) && near(map.heights[map.nz - 1], s.room.z - s.room.z / map.nz / 2, 1e-12), 'volume non couvert du sol au plafond');
    const maxima = map.heights.map((_, k) => Math.max(...map.values.slice(k * layerSize, (k + 1) * layerSize)));
    assert(near(Math.max(...map.values), 0, 1e-12) && maxima.some(v => v < -.5), 'normalisation indépendante par couche au lieu du volume');
    assert(map.values.slice(0, layerSize).some((v, i) => Math.abs(v - map.values[5 * layerSize + i]) > 1), 'une seule coupe répétée en hauteur');
    s.slice = 2.4;
    assert(Acoustics.calculateVolume(s).values.every((v, i) => near(v, map.values[i], 1e-12)), 'volume dépendant de la hauteur de coupe');
  });
  test('volume : limites de fréquence et symétrie spatiale', () => {
    const s = scene();
    for (const frequency of [15, 100]) {
      s.frequency = frequency; const map = Acoustics.calculateVolume(s);
      assert(map.values.every(v => Number.isFinite(v) && v >= -30 && v <= 0), 'niveau volumique invalide');
      for (let k = 0; k < map.nz; k++) for (let j = 0; j < map.ny; j++) for (let i = 0; i < map.nx; i++)
        assert(near(map.values[(k * map.ny + j) * map.nx + i], map.values[(k * map.ny + j) * map.nx + map.nx - 1 - i], 1e-8), 'symétrie volumique incorrecte');
    }
  });
  test('annulation de deux sources opposées', () => {
    const s = scene(), second = JSON.parse(JSON.stringify(s.boxes[0]));
    second.driver.invert = true; s.boxes.push(second);
    let rejected = false; try { Acoustics.calculate(s); } catch (error) { rejected = /Champ nul/.test(error.message); }
    assert(rejected, 'annulation non signalée');
    rejected = false; try { Acoustics.calculateVolume(s); } catch (error) { rejected = /Champ nul/.test(error.message); }
    assert(rejected, 'annulation volumique non signalée');
  });
  test('le retard modifie les interférences de sources distinctes', () => {
    const s = scene(), second = JSON.parse(JSON.stringify(s.boxes[0]));
    second.x = 0; s.boxes.push(second);
    const original = Acoustics.calculate(s).values;
    second.driver.delay = 10;
    const delayed = Acoustics.calculate(s).values;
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
    const s = scene(); s.room.x = 15; s.room.y = 15; s.room.z = 8; s.frequency = 100;
    const map = Acoustics.calculateVolume(s);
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
  test('surfaces émissives : six faces, aire, rotation et sources multiples', () => {
    const s = scene(), b = s.boxes[0]; b.y = .6;
    b.emitters = [{ face: 'front', x: .25, z: .25, diameter: 12 }];
    const original = Acoustics.calculate(s).values;
    const samples = RoomGeometry.sourceSamples(b);
    assert(near(samples.reduce((sum, p) => sum + p.weight, 0), 1, 1e-12), 'aire de référence incorrecte');
    assert(samples.every(p => near(p.point[1], b.y, 1e-12)), 'échantillons hors de la surface');
    b.angle = 90;
    const rotated = Acoustics.calculate(s).values;
    assert(original.some((v, i) => Math.abs(v - rotated[i]) > .1), 'rotation sans effet acoustique');
    b.emitters.push({ face: 'back', x: .25, z: .25, diameter: 6 });
    const multiple = Acoustics.calculate(s).values;
    assert(rotated.some((v, i) => Math.abs(v - multiple[i]) > .1), 'deuxième disque ignoré');
    for (const face of RoomGeometry.faces) {
      b.emitters = [{ face, x: .25, z: .25, diameter: 2 }]; Acoustics.validate(s);
      const center = RoomGeometry.facePoint(b, face, .25, .25);
      assert(center.every(Number.isFinite) && Acoustics.calculate(s).values.every(Number.isFinite), 'face non calculée');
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
  const frame = document.getElementById('app');
  frame.addEventListener('load', () => {
    const doc = frame.contentDocument, win = frame.contentWindow;
    const el = id => doc.getElementById(id);
    const input = (id, value) => { el(id).value = value; el(id).dispatchEvent(new win.Event('input', { bubbles: true })); };
    const changeUnit = value => { const radio = doc.querySelector('input[name="unit-system"][value="' + (value === 'mm' ? 'metric' : 'imperial') + '"]'); radio.checked = true; radio.dispatchEvent(new win.Event('change', { bubbles: true })); };
    const fieldUnit = (id, value) => { el(id + '-unit').value = value; el(id + '-unit').dispatchEvent(new win.Event('change', { bubbles: true })); };
    const change = (id, value) => { el(id).value = value; el(id).dispatchEvent(new win.Event('change', { bubbles: true })); };
    const key = (name, options = {}, target = el('scene')) => {
      const event = new win.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...options });
      target.dispatchEvent(event); return event;
    };
    function pointer(canvas, type, x, y, options = {}) {
      const rect = canvas.getBoundingClientRect();
      canvas.setPointerCapture = () => {};
      canvas.dispatchEvent(new win.PointerEvent(type, { bubbles: true, button: 0, pointerId: 1, clientX: rect.left + x * rect.width / canvas.width, clientY: rect.top + y * rect.height / canvas.height, ...options }));
    }
    test('scène : pièce unique de 12 × 15 × 8 pieds et liste S1', () => {
      assert(near(Number(el('room-x').value), 3657.6, 1e-8) && Number(el('room-y').value) === 4572 && Number(el('room-z').value) === 2438.4, 'dimensions par défaut incorrectes');
      assert(el('sub-list').children.length === 1 && el('sub-list').querySelector('button').getAttribute('aria-label') === 'Modifier S1', 'liste S1 absente');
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
      el('sub-list').querySelector('button svg').dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
      assert(el('sub-dialog').open && el('sub-dialog-title').textContent === 'Modifier S1', 'icône non éditable');
      input('driver-gain', -5); el('sub-cancel').click();
      assert(Number(el('driver-gain').value) === 0, 'modification annulée conservée');
      el('sub-list').querySelector('button').click();
      input('driver-fc', 0); el('sub-apply').click();
      assert(el('sub-dialog').open && !el('sub-dialog').querySelector('.config-error').hidden, 'erreur de fenêtre non affichée');
      el('sub-dialog').dispatchEvent(new win.Event('cancel', { cancelable: true }));
      assert(!el('sub-dialog').open && Number(el('driver-fc').value) === 35 && el('error').hidden, 'annulation Échap non restaurée');
      el('add').click(); el('sub-apply').click();
      assert(el('sub-list').children.length === 2 && el('box-select').options[1].textContent === 'S2', 'création non appliquée');
      el('sub-list').children[1].click(); el('remove').click();
      assert(!el('sub-dialog').open && el('sub-list').children.length === 1, 'suppression non appliquée');
    });
    test('interface : volume 3D affiché par défaut', () => {
      assert(el('heatmap-mode').value === 'volume' && el('slice-control').hidden && !el('opacity-control').hidden, 'la coupe est encore le mode par défaut');
    });
    test('éditeur réponse : base plate, points, PEQ et annulation de la fenêtre du sub', () => {
      assert(el('driver-preset').value === 'Base plate (0 dB)', 'nouveau sub non plat');
      el('sub-list').querySelector('button').click(); el('edit-response').click();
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
      el('sub-cancel').click();
      assert(el('driver-preset').value === 'Base plate (0 dB)', 'annulation du sub sans effet sur la réponse');
      el('edit-response').click(); el('response-add-filter').click(); el('response-cancel').click();
      assert(/0 filtre/.test(el('response-summary').textContent), 'annulation de la réponse sans effet');
    });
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
      el('sub-list').querySelector('button').click();
      assert(el('sub-dialog').open, 'paramètres inaccessibles après contact avec le mur');
      el('sub-cancel').click(); input('box-y', 200); input('frequency', 50); el('view-reset').click();
      doc.querySelector('input[name="placement-tool"][value="move"]').checked = true;
    });
    test('interface : les paramètres restent accessibles pour corriger une position invalide', () => {
      input('box-y', 4500.000001);
      assert(!el('error').hidden, 'position hors limites acceptée');
      el('sub-list').querySelector('button').click();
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
      pointer(plan, 'pointerdown', 90, 430); pointer(plan, 'pointermove', 440, 80); pointer(plan, 'pointerup', 440, 80);
      assert(Number(el('drawing-w').value) === 6000 && Number(el('drawing-d').value) === 6000, 'rectangle non dessiné');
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
      doc.querySelector('input[name="placement-tool"][value="rotate"]').checked = true;
      const canvas = el('scene'), c = Math.cos(-.55), s = Math.sin(-.55), scale = 780 / 9;
      const x = 1.7 - 2, y = 1.7 - 2.5, z = .5 - 1.3;
      const px = 500 + (c * x - s * y) * scale, py = 355 + (.42 * (s * x + c * y) - .86 * z) * scale;
      pointer(canvas, 'pointerdown', px, py); pointer(canvas, 'pointermove', px + 270, py); pointer(canvas, 'pointerup', px + 270, py);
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
    });
    test('positionnement : double-clic sélectionnant un autre caisson et activant la rotation', () => {
      el('add').click();
      doc.querySelector('input[name="placement-tool"][value="view"]').checked = true;
      const canvas = el('scene'), c = Math.cos(-.55), s = Math.sin(-.55), scale = 780 / 9;
      const x = 1.7 - 2, y = 1.7 - 2.5, z = .5 - 1.3;
      const px = 500 + (c * x - s * y) * scale, py = 355 + (.42 * (s * x + c * y) - .86 * z) * scale;
      pointer(canvas, 'dblclick', px, py);
      assert(el('box-select').value === '0' && doc.querySelector('input[name="placement-tool"][value="rotate"]').checked, 'caisson non sélectionné ou rotation inactive');
      assert(el('sub-lock-actions').hidden, 'choix de verrouillage ouverts pendant la rotation');
      assert(Number(el('box-angle').value) === 90, 'le double-clic a changé l’angle');
      pointer(canvas, 'pointermove', px + 90, py);
      assert(Number(el('box-angle').value) === 90, 'rotation sans glisser');
      pointer(canvas, 'pointerdown', px, py); pointer(canvas, 'pointermove', px + 90, py); pointer(canvas, 'pointerup', px + 90, py);
      assert(Number(el('box-angle').value) === 120, 'glissement après double-clic sans effet');
      input('box-angle', 90); change('box-select', 1); el('remove').click();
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
      for (const tool of ['move', 'raise', 'rotate', 'pan']) {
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
      for (const tool of ['move', 'raise', 'rotate']) {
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
      el('view-reset').click();
    });
    test('hauteur visible : curseur dans toutes les vues et accès au glissement vertical', () => {
      el('view-top').click(); input('sub-height', .6);
      assert(Number(el('box-z').value) === 600 && /600 mm/.test(el('sub-height-value').textContent), 'curseur de hauteur sans effet');
      assert(Number(el('sub-height').max) === 2.1, 'limite du plafond incorrecte');
      el('raise-sub').click();
      assert(doc.querySelector('input[name="placement-tool"][value="raise"]').checked, 'outil hauteur inactif');
      const canvas = el('scene'), scale = 780 / 9;
      const x = 500 + (1.7 - 2) * scale, y = 355 - (.85 - 1.3) * Math.hypot(.42, .86) * scale;
      pointer(canvas, 'pointerdown', x, y); pointer(canvas, 'pointermove', x, y - 20); pointer(canvas, 'pointerup', x, y - 20);
      assert(Number(el('box-z').value) > 600 && el('error').hidden, 'vue de dessus non remplacée pour glissement vertical');
      input('sub-height', 0); el('view-reset').click();
    });
    test('clavier : déplacements, hauteur et arrêt aux limites sans blocage', () => {
      el('view-top').click();
      const tool = doc.querySelector('input[name="placement-tool"][value="move"]'); tool.checked = true; tool.focus();
      assert(key('ArrowRight', {}, tool).defaultPrevented && tool.checked, 'la flèche change le bouton radio au lieu de déplacer le sub');
      key('ArrowDown', { shiftKey: true });
      assert(near(Number(el('box-x').value), 1210, 1e-6) && near(Number(el('box-y').value), 1300, 1e-6), 'pas de 1 cm ou Maj de 10 cm incorrect');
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
      for (const target of [el('box-x'), el('heatmap-mode'), el('sub-height')]) {
        assert(!key('ArrowRight', {}, target).defaultPrevented && !key('Delete', {}, target).defaultPrevented, 'raccourci interceptant une saisie');
      }
      el('sub-list').querySelector('button').click();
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
      change('heatmap-mode', 'slice');
      await new Promise(resolve => setTimeout(resolve, 200));
      test('interface : coupe horizontale disponible séparément', () => {
        assert(!el('slice-control').hidden && el('opacity-control').hidden && /coupe horizontale/.test(el('calculation-status').textContent), 'coupe non accessible');
      });
      change('heatmap-mode', 'volume');
      await new Promise(resolve => setTimeout(resolve, 200));
      test('interface : retour au volume complet', () => {
        assert(el('slice-control').hidden && /20 × 16 × 12/.test(el('calculation-status').textContent), 'volume non restauré');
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
      await testAsync('langue : interface et messages dynamiques sans modifier le projet ou les saisies', async () => {
        const before = await savedProject(), label = el('mic-x-unit').getAttribute('aria-label');
        const tick = () => new Promise(resolve => setTimeout(resolve, 0));
        try {
          el('language-toggle').click();
          assert(doc.documentElement.lang === 'en' && doc.title === 'Subwoofer Placement in a Room', 'langue ou titre anglais absent');
          assert(el('edit-room').textContent === 'Edit' && el('mic-title').textContent === 'Measurement microphone' && el('view-top').textContent === 'Ceiling', 'interface partiellement traduite');
          assert(el('driver-preset').value === 'Flat baseline (0 dB)' && /Unit/.test(el('mic-x-unit').getAttribute('aria-label')), 'valeur descriptive ou accessibilité non traduite');
          assert(JSON.stringify(await savedProject()) === JSON.stringify(before), 'traduction modifiant le projet');
          el('add').click(); await tick();
          assert(el('sub-dialog-title').textContent === 'Create S2' && el('sub-list').lastElementChild.getAttribute('aria-label') === 'Edit S2', 'nouveaux éléments non traduits');
          el('sub-cancel').click(); el('edit-room').click();
          input('room-x', 50); await tick();
          assert(/outside allowed range/.test(el('error').textContent) && /Correct the fields/.test(el('error').textContent), 'erreur dynamique non traduite');
          el('language-toggle').click();
          assert(doc.documentElement.lang === 'fr' && el('room-dialog').open && el('room-x').value === '50', 'changement de langue perdant la saisie ou fermant la fenêtre');
          assert(/valeur hors limites/.test(el('error').textContent) && el('edit-room').textContent === 'Modifier', 'retour au français non fidèle');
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
        const calculated = new Promise((resolve, reject) => {
          const observer = new win.MutationObserver(() => {
            const text = el('calculation-status').textContent;
            if (/Volumes finis|Calcul impossible/.test(text)) { observer.disconnect(); clearTimeout(timeout); resolve(text); }
          });
          const timeout = setTimeout(() => { observer.disconnect(); reject(new Error('Calcul de la pièce non terminé.')); }, 30000);
          observer.observe(el('calculation-status'), { childList: true });
        });
        await upload(JSON.stringify(grouped));
        await testAsync('interface : JSON arrays et pièce en L à toit incliné avec calcul adapté', async () => {
          const status = await calculated;
          assert(/Volumes finis 3D/.test(status) && /résidu/.test(status), status);
          assert(/Array A/.test(el('selection-status').textContent) && /toit à deux pans/.test(el('room-name').textContent), 'géométrie ou array perdu à l’import');
          const roundtrip = await savedProject();
          assert(JSON.stringify(roundtrip) === JSON.stringify(grouped), 'array ou géométrie non sauvegardé fidèlement');
        });
      }
      await testAsync('clavier : suppression du seul membre choisi, pièce vide, JSON et recréation', async () => {
        const backup = await savedProject();
        while (el('sub-list').children.length) {
          change('box-select', 0); if (!el('unlock-sub').disabled) el('unlock-sub').click();
          const count = el('sub-list').children.length;
          key('Delete');
          assert(el('sub-list').children.length === count - 1, 'suppression du sub choisi impossible');
          key('Delete', { repeat: true });
          assert(el('sub-list').children.length === count - 1, 'suppression répétée des subs voisins');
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
      await testAsync('micro : balayage 15–100 Hz, référence unique et annulation', async () => {
        const s = scene(), point = { x: .6, y: .8, z: .7 };
        const curve = await Acoustics.measureResponse(s, point);
        assert(curve.length === 86 && curve[0].frequency === 15 && curve[85].frequency === 100, 'bande ou pas incorrect');
        assert(curve.every(p => Number.isFinite(p.db)) && Math.max(...curve.map(p => p.db)) === 0, 'référence ou valeurs invalides');
        const a = Acoustics.pressure({ ...s, frequency: 30 }, point), b = Acoustics.pressure({ ...s, frequency: 60 }, point);
        assert(near(curve[15].db - curve[45].db, 20 * Math.log10(Math.hypot(a.re, a.im) / Math.hypot(b.re, b.im)), 1e-8), 'normalisation indépendante par fréquence');
        const moved = await Acoustics.measureResponse(s, { ...point, x: 2, z: 1.8 });
        assert(curve.some((p, i) => Math.abs(p.db - moved[i].db) > 1), 'position ou hauteur du micro sans effet');
        let count = 0, aborted = false;
        try { await Acoustics.measureResponse(s, point, () => count >= 2, done => { count = done; }); }
        catch (error) { aborted = error.name === 'AbortError'; }
        assert(aborted && count === 2, 'balayage obsolète non annulé');
      });
      await testAsync('micro interface : on/off, hauteur, déplacement sans déplacer le sub et JSON', async () => {
        changeUnit('mm');
        assert(!el('mic-enabled').checked && el('mic-response').hidden && el('mic-controls').hidden && el('mic-power-state').textContent === 'Off', 'ancien projet activant le micro ou affichant ses réglages');
        const finished = new Promise((resolve, reject) => {
          const observer = new win.MutationObserver(() => {
            if (/^86 points|Mesure impossible/.test(el('mic-status').textContent)) { observer.disconnect(); clearTimeout(timeout); resolve(el('mic-status').textContent); }
          });
          const timeout = setTimeout(() => { observer.disconnect(); reject(new Error('Mesure micro non terminée.')); }, 20000);
          observer.observe(el('mic-status'), { childList: true });
        });
        el('mic-enabled').checked = true; el('mic-enabled').dispatchEvent(new win.Event('change', { bubbles: true }));
        const status = await finished;
        assert(/^86 points/.test(status) && !el('mic-response').hidden && !el('mic-controls').hidden && el('mic-power-state').textContent === 'On', status);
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
        el('view-reset').click();
      });
      await testAsync('micro numérique : balayage complet dans une pièce en L avec toit incliné', async () => {
        const s = scene();
        s.room = RoomShape.normalize({ x: 2, y: 2, z: 1.8, q: 20, shape: 'l', notchX: .6, notchY: .6, roof: 'gable', eaveZ: 1.2 });
        s.boxes[0].x = .2; s.boxes[0].y = .2;
        const curve = await Acoustics.measureResponse(s, { x: .9, y: .9, z: 1.1 });
        assert(curve.length === 86 && curve.every(p => Number.isFinite(p.db)) && Math.max(...curve.map(p => p.db)) === 0, 'balayage irrégulier incomplet ou invalide');
      });
      await testAsync('acoustique numérique : L et toit, résidu, masque et annulation', async () => {
        const s = scene(); s.room = RoomShape.normalize({ ...s.room, shape: 'l', notchX: 2, notchY: 2, roof: 'gable', eaveZ: 1.8 });
        s.frequency = 50;
        const map = await Acoustics.calculateVolume(s);
        const p = await Acoustics.pressure(s, { x: .8, y: 1.3, z: 1.1 });
        assert(Number.isFinite(p.re) && Number.isFinite(p.im) && p.residual <= 1e-5, 'mesure ponctuelle numérique invalide');
        assert(map.method === 'Volumes finis 3D' && map.residual <= 1e-5 && map.values.some(v => v === null), 'solveur absent, champ hors pièce ou résidu insuffisant');
        assert(map.values.filter(v => v !== null).every(v => Number.isFinite(v) && v >= -30 && v <= 0), 'champ numérique invalide');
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
        for (const frequency of [15, 100]) {
          s.frequency = frequency; s.room.q = frequency === 100 ? 100 : 20; const map = await Acoustics.calculateVolume(s);
          for (let k = 0; k < map.nz; k++) for (let j = 0; j < map.ny; j++) for (let i = 0; i < map.nx; i++) {
            const a = map.values[(k * map.ny + j) * map.nx + i], b = map.values[(k * map.ny + j) * map.nx + map.nx - 1 - i];
            assert(a === null ? b === null : b !== null && near(a, b, 2e-3), 'symétrie latérale perdue sous le toit');
          }
          assert(map.residual <= 1e-5, 'convergence insuffisante à ' + frequency + ' Hz');
        }
      });
      await upload('{');
      test('interface : ouverture invalide sans perte du projet', () => assert(!el('error').hidden && Number(el('room-q').value) === 44, 'fichier invalide non signalé ou projet modifié'));
      results.textContent = lines.join('\n') + '\n\n' + (failures ? failures + ' échec(s)' : 'Tous les tests ont réussi.');
      document.body.dataset.result = failures ? 'failed' : 'passed';
    }, 500);
  });
})();
