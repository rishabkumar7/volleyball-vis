import * as THREE from 'three';

// Court coordinates: net on the X axis at z = 0. The home team plays the near
// half (z > 0) and faces -z; the away team plays z < 0. Units are meters.
export const COURT = { halfW: 4.5, halfL: 9, attack: 3, netH: 2.43 };

const NEON = 0x3cff3c;
const FILL = 0x0d3f11;
const HIGHLIGHT = {
  green: { fill: 0x1d8a22, frame: 0x7dff6a },
  yellow: { fill: 0x6b5f00, frame: 0xffe14d },
  red: { fill: 0x6e1010, frame: 0xff3b3b },
  blue: { fill: 0x0f3a6e, frame: 0x52b4ff },
};

// Zone rectangles for the home side as [x0, x1, z0, z1]. Away zones are mirrored.
const HOME_ZONES = {
  4: [-4.5, -1.5, 0, 3], 3: [-1.5, 1.5, 0, 3], 2: [1.5, 4.5, 0, 3],
  5: [-4.5, -1.5, 3, 9], 6: [-1.5, 1.5, 3, 9], 1: [1.5, 4.5, 3, 9],
};

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function radialTexture(inner = 'rgba(0,0,0,0.75)', outer = 'rgba(0,0,0,0)') {
  return canvasTexture(128, 128, (g, w, h) => {
    const grd = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    grd.addColorStop(0, inner);
    grd.addColorStop(1, outer);
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
  });
}

function flat(mesh, y) {
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  return mesh;
}

function rectFrame(w, d, t) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, -d / 2); s.lineTo(w / 2, -d / 2); s.lineTo(w / 2, d / 2); s.lineTo(-w / 2, d / 2); s.closePath();
  const hole = new THREE.Path();
  hole.moveTo(-w / 2 + t, -d / 2 + t); hole.lineTo(-w / 2 + t, d / 2 - t); hole.lineTo(w / 2 - t, d / 2 - t); hole.lineTo(w / 2 - t, -d / 2 + t); hole.closePath();
  s.holes.push(hole);
  return new THREE.ShapeGeometry(s);
}

function numberTexture(n) {
  return canvasTexture(256, 256, (g, w, h) => {
    g.font = '900 190px Archivo, Arial Black, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#c8ffb8';
    g.shadowColor = 'rgba(80,255,80,0.6)';
    g.shadowBlur = 18;
    g.fillText(String(n), w / 2, h / 2 + 10);
  });
}

function netTexture() {
  const tex = canvasTexture(32, 32, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,0.9)';
    g.lineWidth = 3;
    g.strokeRect(0, 0, w, h);
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function stripeTexture() {
  const tex = canvasTexture(8, 32, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ff2222'; g.fillRect(0, 0, w, h / 2);
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 9);
  return tex;
}

function chevronTexture() {
  const tex = canvasTexture(128, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = '#ffe14d';
    g.lineWidth = 12;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(40, 12); g.lineTo(76, 32); g.lineTo(40, 52);
    g.stroke();
  });
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

// A flat ribbon that follows a closed path on the floor, textured with moving chevrons.
function ribbon(points, width) {
  const curve = new THREE.CatmullRomCurve3(points, true, 'catmullrom', 0.2);
  const samples = curve.getSpacedPoints(160);
  const pos = [], uv = [], idx = [];
  let dist = 0;
  for (let i = 0; i < samples.length; i++) {
    const p = samples[i];
    const next = samples[(i + 1) % samples.length];
    const prev = samples[(i - 1 + samples.length) % samples.length];
    const dir = next.clone().sub(prev).normalize();
    const n = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(width / 2);
    if (i > 0) dist += p.distanceTo(samples[i - 1]);
    pos.push(p.x + n.x, p.y, p.z + n.z, p.x - n.x, p.y, p.z - n.z);
    uv.push(dist / 0.9, 0, dist / 0.9, 1);
    if (i < samples.length - 1) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

export function buildCourt(scene) {
  const root = new THREE.Group();
  scene.add(root);

  // Soft dark floor so the court reads as sitting on something.
  const floor = flat(new THREE.Mesh(
    new THREE.PlaneGeometry(34, 44),
    new THREE.MeshBasicMaterial({ map: radialTexture('rgba(0,0,0,0.8)', 'rgba(0,0,0,0)'), transparent: true, depthWrite: false }),
  ), -0.02);
  root.add(floor);

  // ---- zone tiles -------------------------------------------------------
  const zones = { home: {}, away: {} };
  const inset = 0.07;
  for (const side of ['home', 'away']) {
    const sign = side === 'home' ? 1 : -1;
    for (const [k, [x0, x1, z0, z1]] of Object.entries(HOME_ZONES)) {
      const w = x1 - x0, d = z1 - z0;
      const cx = sign * (x0 + x1) / 2, cz = sign * (z0 + z1) / 2;
      const group = new THREE.Group();
      group.position.set(cx, 0, cz);
      const fillMat = new THREE.MeshBasicMaterial({ color: FILL, transparent: true, opacity: side === 'home' ? 0.9 : 0.7, depthWrite: false });
      const fill = flat(new THREE.Mesh(new THREE.PlaneGeometry(w - inset * 2, d - inset * 2), fillMat), 0.004);
      const frameMat = new THREE.MeshBasicMaterial({ color: NEON, toneMapped: false, transparent: true, opacity: side === 'home' ? 1 : 0.7 });
      const frame = flat(new THREE.Mesh(rectFrame(w - inset * 2, d - inset * 2, 0.085), frameMat), 0.008);
      const numMat = new THREE.MeshBasicMaterial({ map: numberTexture(k), transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
      const num = flat(new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), numMat), 0.012);
      group.add(fill, frame, num);
      root.add(group);
      zones[side][k] = { group, fill, frame, num, baseOpacity: fillMat.opacity, state: null, numTarget: 0, center: [cx, cz] };
    }
  }

  // ---- white lines ------------------------------------------------------
  const lineMat = () => new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const lines = { boundary: [], center: [], attack: [], end: [] };
  const addLine = (group, x, z, w, d) => {
    const m = flat(new THREE.Mesh(new THREE.PlaneGeometry(w, d), lineMat()), 0.014);
    m.position.x = x; m.position.z = z;
    root.add(m);
    lines[group].push(m);
    return m;
  };
  const lw = 0.08;
  addLine('boundary', -4.5, 0, lw, 18 + lw);
  addLine('boundary', 4.5, 0, lw, 18 + lw);
  addLine('end', 0, 9, 9 + lw, lw);
  addLine('end', 0, -9, 9 + lw, lw);
  addLine('center', 0, 0, 9 + lw, lw);
  for (const z of [3, -3]) {
    addLine('attack', 0, z, 9, 0.05).material.opacity = 0;
    for (const side of [-1, 1]) {
      for (let i = 0; i < 5; i++) addLine('attack', side * (4.5 + 0.2 + i * 0.35 + 0.075), z, 0.15, lw);
    }
  }
  lines.attack.forEach((m) => { m.material.transparent = true; });
  lines.attack[0].material.opacity = 0;
  lines.attack[11].material.opacity = 0;

  // ---- service zones / crossing space ----------------------------------
  const glowMat = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const service = {
    home: flat(new THREE.Mesh(new THREE.PlaneGeometry(9, 3), glowMat(0xffe14d, 0)), 0.006),
    away: flat(new THREE.Mesh(new THREE.PlaneGeometry(9, 3), glowMat(0xffe14d, 0)), 0.006),
  };
  service.home.position.z = 10.5;
  service.away.position.z = -10.5;
  root.add(service.home, service.away);

  const crossTex = canvasTexture(4, 128, (g, w, h) => {
    const grd = g.createLinearGradient(0, h, 0, 0);
    grd.addColorStop(0, 'rgba(255,225,77,0.65)');
    grd.addColorStop(1, 'rgba(255,225,77,0)');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
  });
  const crossing = new THREE.Mesh(new THREE.PlaneGeometry(9, 3.2),
    new THREE.MeshBasicMaterial({ map: crossTex, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  crossing.position.set(0, COURT.netH + 1.6, 0);

  // ---- net --------------------------------------------------------------
  const net = new THREE.Group();
  root.add(net);
  net.add(crossing);
  const netTex = netTexture();
  netTex.repeat.set(97 / 1.6, 10 / 1.6);
  const meshMat = new THREE.MeshBasicMaterial({ map: netTex, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false, color: 0xffffff });
  const netMesh = new THREE.Mesh(new THREE.PlaneGeometry(9.7, 0.95), meshMat);
  netMesh.position.y = COURT.netH - 0.5;
  net.add(netMesh);
  const white = new THREE.MeshStandardMaterial({ color: 0xdedede, emissive: 0xffffff, emissiveIntensity: 0.18, roughness: 0.5 });
  const band = (w, h, y) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.03), white); m.position.y = y; net.add(m); return m; };
  band(9.7, 0.07, COURT.netH - 0.035);
  band(9.7, 0.05, COURT.netH - 0.975);
  for (const x of [-4.5, 4.5]) {
    const sb = band(0.05, 1.0, COURT.netH - 0.5);
    sb.position.x = x;
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.8, 10),
      new THREE.MeshBasicMaterial({ map: stripeTexture(), toneMapped: false }));
    ant.position.set(x + Math.sign(x) * 0.03, COURT.netH - 0.1, 0);
    net.add(ant);
  }
  const cableMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6 });
  for (const x of [-1, 1]) {
    for (const y of [COURT.netH - 0.02, COURT.netH - 0.97]) {
      const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x * 4.85, y, 0), new THREE.Vector3(x * 5.5, y, 0)]);
      net.add(new THREE.Line(g, cableMat));
    }
  }
  const postMat = white;
  for (const x of [-5.5, 5.5]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 2.75, 14), postMat);
    post.position.set(x, 1.375, 0);
    root.add(post);
    const base = flat(new THREE.Mesh(new THREE.CircleGeometry(0.28, 20), new THREE.MeshBasicMaterial({ map: radialTexture('rgba(0,0,0,0.7)'), transparent: true, depthWrite: false })), 0.01);
    base.position.x = x;
    root.add(base);
  }

  // ---- rotation arrows (home side) -------------------------------------
  // The path runs 2 -> 1 -> 6 -> 5 -> 4 -> 3, so the chevrons travel clockwise.
  const ringPts = [[3, 1.6], [3.2, 4], [3, 6.3], [0, 6.6], [-3, 6.3], [-3.2, 4], [-3, 1.6], [0, 1.4]]
    .map(([x, z]) => new THREE.Vector3(x, 0.02, z));
  const chev = chevronTexture();
  const arrows = new THREE.Mesh(ribbon(ringPts, 0.55),
    new THREE.MeshBasicMaterial({ map: chev, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
  root.add(arrows);

  // ---- landing marks ----------------------------------------------------
  const marks = [];
  const ringGeo = new THREE.RingGeometry(0.22, 0.3, 32);

  // ---- tweens -----------------------------------------------------------
  const state = { netY: 0, netTargetY: 0, flash: 0, arrowsTarget: 0, serviceTarget: { home: 0, away: 0 }, crossingTarget: 0, lineHL: new Set() };

  function highlightZones(spec = {}) {
    const color = HIGHLIGHT[spec.color || 'green'];
    for (const side of ['home', 'away']) {
      const list = spec[side] || [];
      for (const [k, z] of Object.entries(zones[side])) {
        z.state = list.includes(Number(k)) ? color : null;
        z.frame.material.color.setHex(z.state ? z.state.frame : NEON);
        z.fill.material.color.setHex(z.state ? z.state.fill : FILL);
      }
    }
  }

  function showNumbers(sides = []) {
    for (const side of ['home', 'away']) {
      for (const z of Object.values(zones[side])) z.numTarget = sides.includes(side) ? 1 : 0;
    }
  }

  function highlightLines(names = []) {
    state.lineHL = new Set(names);
    for (const [name, list] of Object.entries(lines)) {
      const on = state.lineHL.has(name);
      list.forEach((m) => m.material.color.setHex(on ? 0xffe14d : 0xffffff));
    }
    const atk = state.lineHL.has('attack');
    lines.attack[0].material.opacity = atk ? 1 : 0;
    lines.attack[11].material.opacity = atk ? 1 : 0;
  }

  function addMark(x, z, color = 0x3cff3c) {
    const m = flat(new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1, toneMapped: false, depthWrite: false })), 0.02);
    m.position.x = x; m.position.z = z;
    m.userData.born = performance.now();
    root.add(m);
    marks.push(m);
  }

  function clearMarks() {
    marks.splice(0).forEach((m) => { root.remove(m); m.material.dispose(); });
  }

  function update(dt, time) {
    state.netY += (state.netTargetY - state.netY) * Math.min(1, dt * 3);
    net.position.y = state.netY;
    if (state.flash > 0) {
      state.flash = Math.max(0, state.flash - dt);
      const on = Math.floor(state.flash * 8) % 2 === 0;
      meshMat.color.setHex(on ? 0xff3b3b : 0xffffff);
      meshMat.opacity = on ? 0.95 : 0.55;
    }
    const pulse = 0.65 + 0.35 * Math.sin(time * 4);
    for (const side of ['home', 'away']) {
      for (const z of Object.values(zones[side])) {
        z.fill.material.opacity = z.state ? z.baseOpacity * (0.75 + 0.25 * pulse) : z.baseOpacity;
        z.num.material.opacity += (z.numTarget - z.num.material.opacity) * Math.min(1, dt * 5);
      }
    }
    arrows.material.opacity += (state.arrowsTarget - arrows.material.opacity) * Math.min(1, dt * 4);
    chev.offset.x -= dt * 0.9;
    for (const side of ['home', 'away']) {
      const m = service[side].material;
      m.opacity += (state.serviceTarget[side] * (0.18 + 0.08 * pulse) - m.opacity) * Math.min(1, dt * 5);
    }
    crossing.material.opacity += (state.crossingTarget - crossing.material.opacity) * Math.min(1, dt * 4);
    if (state.lineHL.size) {
      for (const name of state.lineHL) lines[name].forEach((m) => m.material.color.setRGB(1, 0.75 + 0.25 * pulse, 0.3 * pulse));
    }
    const now = performance.now();
    for (const m of marks) {
      const age = (now - m.userData.born) / 1000;
      const s = 1 + Math.min(age, 0.4) * 2;
      m.scale.set(s, s, s);
    }
  }

  return {
    root,
    zones,
    highlightZones,
    showNumbers,
    highlightLines,
    addMark,
    clearMarks,
    update,
    setNetHeight(h) { state.netTargetY = h - COURT.netH; },
    flashNet() { state.flash = 1.2; },
    setArrows(on) { state.arrowsTarget = on ? 0.95 : 0; },
    setService(sides = []) { state.serviceTarget = { home: sides.includes('home') ? 1 : 0, away: sides.includes('away') ? 1 : 0 }; },
    setCrossing(on) { state.crossingTarget = on ? 1 : 0; },
    reset() {
      highlightZones();
      showNumbers();
      highlightLines();
      clearMarks();
      state.arrowsTarget = 0;
      state.serviceTarget = { home: 0, away: 0 };
      state.crossingTarget = 0;
      state.flash = 0;
      meshMat.color.setHex(0xffffff);
      meshMat.opacity = 0.55;
    },
  };
}
