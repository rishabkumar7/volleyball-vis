import * as THREE from 'three';
import { radialTexture } from './court.js';

const RADIUS = 0.15; // drawn a little larger than real (0.105 m) so it reads on screen

function ballTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  const bands = ['#ffd21f', '#1f5bff', '#ffffff', '#ffd21f', '#1f5bff', '#ffffff'];
  // Curved panels: draw sine-warped bands across the equirectangular map.
  for (let y = 0; y < c.height; y++) {
    for (let i = 0; i < bands.length; i++) {
      g.fillStyle = bands[i];
      const x0 = (i / bands.length) * c.width + Math.sin((y / c.height) * Math.PI * 2) * 30;
      g.fillRect(x0, y, c.width / bands.length + 1, 1);
      g.fillRect(x0 - c.width, y, c.width / bands.length + 1, 1);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class Ball {
  constructor(scene) {
    this.mesh = new THREE.Mesh(
      new THREE.SphereGeometry(RADIUS, 28, 18),
      new THREE.MeshStandardMaterial({ map: ballTexture(), roughness: 0.45, emissive: 0xffffff, emissiveIntensity: 0.25, emissiveMap: null }),
    );
    this.mesh.visible = false;
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6),
      new THREE.MeshBasicMaterial({ map: radialTexture('rgba(0,0,0,0.9)'), transparent: true, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.visible = false;
    this.scene = scene;
    scene.add(this.mesh, this.shadow);

    this.flight = null;
    this.holder = null;
    this.trails = [];
    this.spin = new THREE.Vector3();
    this.visible = false;
  }

  get position() { return this.mesh.position; }

  place(p) {
    this.flight = null;
    this.holder = null;
    this.mesh.position.set(p[0], p[1], p[2]);
    this.setVisible(true);
  }

  hold(player) {
    this.flight = null;
    this.holder = player;
    this.setVisible(true);
  }

  setVisible(on) {
    this.visible = on;
    this.mesh.visible = on;
    this.shadow.visible = on;
  }

  // Fly along a quadratic Bezier. `apex` is the absolute peak height; `arc` is an
  // offset for the control point when the path should be flatter (spikes).
  fly({ to, dur = 1, apex, arc = 0.25, bounce = false, onLand }) {
    this.holder = null;
    const from = this.mesh.position.clone();
    const end = new THREE.Vector3(...to);
    const ctrl = from.clone().add(end).multiplyScalar(0.5);
    if (apex != null && apex > Math.max(from.y, end.y)) ctrl.y = 2 * apex - (from.y + end.y) / 2;
    else ctrl.y += arc;
    this.flight = { from, ctrl, end, t: 0, dur: Math.max(dur, 0.05), bounce, onLand };
    this.setVisible(true);

    const pts = [];
    for (let i = 0; i <= 48; i++) pts.push(this.bezier(this.flight, i / 48));
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const line = new THREE.Line(geo, new THREE.LineDashedMaterial({
      color: 0xffe14d, dashSize: 0.22, gapSize: 0.14, transparent: true, opacity: 0.9, toneMapped: false,
    }));
    line.computeLineDistances();
    geo.setDrawRange(0, 0);
    this.scene.add(line);
    this.trails.forEach((t) => { t.material.opacity *= 0.55; });
    this.trails.push(line);
    this.flight.trail = line;

    const dir = end.clone().sub(from);
    this.spin.set(dir.z, 0, -dir.x).normalize().multiplyScalar(12 / this.flight.dur);
  }

  bezier(f, u) {
    const a = (1 - u) * (1 - u), b = 2 * (1 - u) * u, c = u * u;
    return new THREE.Vector3(
      a * f.from.x + b * f.ctrl.x + c * f.end.x,
      a * f.from.y + b * f.ctrl.y + c * f.end.y,
      a * f.from.z + b * f.ctrl.z + c * f.end.z,
    );
  }

  clearTrails() {
    this.trails.splice(0).forEach((t) => { this.scene.remove(t); t.geometry.dispose(); t.material.dispose(); });
  }

  update(dt) {
    if (this.holder) {
      this.holder.handWorld(this.holder.ballHand ?? 0, this.mesh.position);
      this.mesh.position.y += 0.05;
    } else if (this.flight) {
      const f = this.flight;
      f.t += dt;
      const u = Math.min(1, f.t / f.dur);
      this.mesh.position.copy(this.bezier(f, u));
      f.trail.geometry.setDrawRange(0, Math.ceil(u * 49));
      this.mesh.rotation.x += this.spin.x * dt;
      this.mesh.rotation.z += this.spin.z * dt;
      if (u >= 1) {
        this.flight = null;
        f.onLand?.(this.mesh.position.clone());
        if (f.bounce && f.end.y < 0.3) {
          const d = f.end.clone().sub(f.from).setY(0).normalize().multiplyScalar(2.6);
          const to = f.end.clone().add(d);
          this.fly({ to: [to.x, RADIUS, to.z], dur: 0.75, apex: 1.1 });
          this.flight.trail.visible = false;
        }
      }
    }
    if (this.mesh.position.y < RADIUS) this.mesh.position.y = RADIUS;
    const p = this.mesh.position;
    this.shadow.position.set(p.x, 0.018, p.z);
    const s = Math.max(0.35, 1 - p.y * 0.12);
    this.shadow.scale.set(s, s, s);
    this.shadow.material.opacity = 0.8 * s;
  }
}
