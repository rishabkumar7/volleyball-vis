import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { radialTexture } from './court.js';

// Limb lengths (meters). A standing player is roughly 1.9 m tall.
const THIGH = 0.5, SHIN = 0.5, FOOT = 0.04;
const UPPER = 0.32, FORE = 0.31;

// Joint angles in radians. Pairs are [left, right].
//  spine  < 0 leans forward          sh  > 0 raises the arm forward (PI = straight up)
//  abd    > 0 moves a limb outward   el  > 0 bends the elbow
//  th     > 0 swings the leg forward kn  < 0 bends the knee
const base = { spine: 0, neck: 0, sh: [0.12, 0.12], abd: [0.14, 0.14], el: [0.25, 0.25], th: [0, 0], hip: [0.07, 0.07], kn: [0, 0] };
const pose = (o) => ({ ...base, ...o });

export const POSES = {
  stand: pose({}),
  ready: pose({ spine: -0.38, neck: 0.3, sh: [0.6, 0.6], abd: [0.22, 0.22], el: [0.95, 0.95], th: [0.78, 0.78], hip: [0.24, 0.24], kn: [-1.2, -1.2] }),
  pass: pose({ spine: -0.45, neck: 0.4, sh: [1.0, 1.0], abd: [-0.3, -0.3], el: [0.05, 0.05], th: [0.72, 0.72], hip: [0.26, 0.26], kn: [-1.1, -1.1] }),
  dig: pose({ spine: -0.65, neck: 0.55, sh: [0.8, 0.8], abd: [-0.3, -0.3], el: [0, 0], th: [1.2, 0.55], hip: [0.42, 0.36], kn: [-1.7, -0.85] }),
  set: pose({ spine: -0.05, neck: -0.3, sh: [2.55, 2.55], abd: [0.32, 0.32], el: [1.25, 1.25], th: [0.3, 0.3], hip: [0.12, 0.12], kn: [-0.5, -0.5] }),
  spikeLoad: pose({ spine: 0.22, neck: -0.35, sh: [2.6, 3.05], abd: [0.12, 0.38], el: [0.25, 1.9], th: [0.4, 0.15], hip: [0.1, 0.1], kn: [-1.05, -0.65] }),
  spike: pose({ spine: -0.38, neck: -0.05, sh: [0.9, 2.2], abd: [0.15, 0.1], el: [0.35, 0.05], th: [0.55, 0.3], hip: [0.1, 0.1], kn: [-0.75, -0.5] }),
  tip: pose({ spine: -0.05, neck: -0.35, sh: [1.3, 2.95], abd: [0.2, 0.05], el: [0.6, 0.15], th: [0.35, 0.2], hip: [0.1, 0.1], kn: [-0.8, -0.5] }),
  block: pose({ spine: -0.08, neck: -0.15, sh: [2.75, 2.75], abd: [0.12, 0.12], el: [0.05, 0.05], th: [0.12, 0.12], hip: [0.1, 0.1], kn: [-0.25, -0.25] }),
  toss: pose({ spine: 0.05, neck: -0.4, sh: [2.5, 2.9], abd: [0.15, 0.35], el: [0.1, 1.85], th: [0.25, -0.1], hip: [0.1, 0.1], kn: [-0.3, -0.1] }),
  serve: pose({ spine: -0.2, neck: -0.2, sh: [0.7, 2.4], abd: [0.2, 0.1], el: [0.4, 0.05], th: [0.4, -0.2], hip: [0.1, 0.1], kn: [-0.4, -0.2] }),
  underhand: pose({ spine: -0.3, neck: 0.1, sh: [0.4, 1.2], abd: [0.3, 0.05], el: [0.5, 0.05], th: [0.5, 0.1], hip: [0.15, 0.1], kn: [-0.8, -0.3] }),
  cheer: pose({ spine: 0.1, neck: -0.3, sh: [2.85, 2.85], abd: [0.6, 0.6], el: [0.15, 0.15], th: [0.05, 0.05], hip: [0.12, 0.12], kn: [-0.1, -0.1] }),
};

const JOINTS = ['spine', 'neck', 'sh0', 'sh1', 'abd0', 'abd1', 'el0', 'el1', 'th0', 'th1', 'hip0', 'hip1', 'kn0', 'kn1'];
function flatten(p) {
  return {
    spine: p.spine, neck: p.neck, sh0: p.sh[0], sh1: p.sh[1], abd0: p.abd[0], abd1: p.abd[1],
    el0: p.el[0], el1: p.el[1], th0: p.th[0], th1: p.th[1], hip0: p.hip[0], hip1: p.hip[1], kn0: p.kn[0], kn1: p.kn[1],
  };
}

const ease = (u) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);
const shadowTex = radialTexture('rgba(0,0,0,0.85)');

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class Player {
  constructor(def, scene) {
    this.def = def;
    this.id = def.id;
    this.team = def.team;
    this.netDir = def.team === 'home' ? -1 : 1; // which way along z is "toward the net"
    this.baseFacing = def.team === 'home' ? 0 : Math.PI;
    this.facing = this.baseFacing;
    this.faceOverride = null;

    const color = new THREE.Color(def.color);
    this.material = new THREE.MeshStandardMaterial({
      color, emissive: color, emissiveIntensity: def.team === 'home' ? (def.id === 'L' ? 0.3 : 0.45) : 0.18,
      roughness: 0.6, metalness: 0, transparent: true, opacity: 1,
    });

    this.root = new THREE.Group();
    this.hips = new THREE.Group();
    this.root.add(this.hips);
    this.meshes = [];
    const cap = (r, len, parent, y) => {
      const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 10), this.material);
      m.position.y = y;
      m.userData.player = this;
      parent.add(m);
      this.meshes.push(m);
      return m;
    };

    // Torso and head
    this.spine = new THREE.Group();
    this.hips.add(this.spine);
    const pelvis = cap(0.15, 0.06, this.hips, 0.02);
    pelvis.scale.set(1.15, 0.9, 0.8);
    const torso = cap(0.16, 0.34, this.spine, 0.32);
    torso.scale.set(1.22, 1, 0.72);
    this.neck = new THREE.Group();
    this.neck.position.y = 0.6;
    this.spine.add(this.neck);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 16, 12), this.material);
    head.position.y = 0.13;
    head.userData.player = this;
    this.neck.add(head);
    this.meshes.push(head);

    // Arms
    this.shoulders = [];
    this.elbows = [];
    this.hands = [];
    for (const side of [-1, 1]) {
      const sh = new THREE.Group();
      sh.position.set(side * 0.22, 0.52, 0);
      this.spine.add(sh);
      cap(0.055, UPPER - 0.08, sh, -UPPER / 2);
      const el = new THREE.Group();
      el.position.y = -UPPER;
      sh.add(el);
      cap(0.048, FORE - 0.08, el, -FORE / 2);
      const hand = new THREE.Object3D();
      hand.position.y = -FORE - 0.04;
      el.add(hand);
      this.shoulders.push(sh);
      this.elbows.push(el);
      this.hands.push(hand);
    }

    // Legs
    this.thighs = [];
    this.knees = [];
    for (const side of [-1, 1]) {
      const hip = new THREE.Group();
      hip.position.set(side * 0.1, 0, 0);
      this.hips.add(hip);
      cap(0.08, THIGH - 0.12, hip, -THIGH / 2);
      const knee = new THREE.Group();
      knee.position.y = -THIGH;
      hip.add(knee);
      cap(0.065, SHIN - 0.1, knee, -SHIN / 2);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.25), this.material);
      foot.position.set(0, -SHIN - 0.01, -0.06);
      foot.userData.player = this;
      knee.add(foot);
      this.meshes.push(foot);
      this.thighs.push(hip);
      this.knees.push(knee);
    }

    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.7 }));
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.016;

    const el = document.createElement('div');
    el.className = `player-label ${def.team}`;
    el.textContent = def.label;
    el.style.setProperty('--c', def.color);
    this.labelEl = el;
    this.label = new CSS2DObject(el);
    this.label.center.set(0.5, 0);

    scene.add(this.root, this.shadow, this.label);

    this.cur = flatten(POSES.ready);
    this.target = flatten(POSES.ready);
    this.poseName = 'ready';
    this.pos = new THREE.Vector2(0, 0);
    this.move = null;
    this.jumpState = null;
    this.runPhase = 0;
    this.speed = 0;
    this.opacity = 0;
    this.opacityTarget = 0;
    this.labelVisible = true;
    this.root.visible = false;
    this.applyPose(0);
  }

  get position() { return new THREE.Vector3(this.pos.x, this.root.position.y, this.pos.y); }

  // Where the player will be standing once the current move finishes.
  get destination() { return this.move ? this.move.to.clone() : this.pos.clone(); }

  setPose(name, rate = 14) {
    if (!POSES[name]) return;
    this.poseName = name;
    this.target = flatten(POSES[name]);
    this.poseRate = rate;
  }

  snapTo([x, z]) {
    this.pos.set(x, z);
    this.move = null;
  }

  moveTo([x, z], dur = 1, opts = {}) {
    const to = new THREE.Vector2(x, z);
    if (to.distanceTo(this.pos) < 0.01) { this.move = null; return; }
    this.move = { from: this.pos.clone(), to, t: 0, dur: Math.max(dur, 0.05), faceMove: opts.faceMove ?? to.distanceTo(this.pos) > 2.2 };
    if (opts.pose) this.setPose(opts.pose);
  }

  jump(dur = 0.95, h = 0.85, poseName = 'spikeLoad', land = 'ready') {
    this.jumpState = { t: 0, dur, h, land };
    this.setPose(poseName, 18);
  }

  face(target) {
    if (target == null) this.faceOverride = null;
    else if (Array.isArray(target)) this.faceOverride = { point: new THREE.Vector2(target[0], target[1]) };
    else this.faceOverride = { angle: target };
  }

  show(on) { this.opacityTarget = on ? (this.dimmed ? 0.16 : 1) : 0; this.shown = on; }

  dim(on) { this.dimmed = on; if (this.shown) this.opacityTarget = on ? 0.16 : 1; }

  handWorld(i = 1, out = new THREE.Vector3()) {
    this.root.updateMatrixWorld(true);
    return this.hands[i].getWorldPosition(out);
  }

  applyPose(dt) {
    const k = dt === 0 ? 1 : 1 - Math.exp(-dt * (this.poseRate || 14));
    for (const j of JOINTS) this.cur[j] += (this.target[j] - this.cur[j]) * k;
    const c = { ...this.cur };

    // Running: swing legs and arms while moving along the floor.
    const run = Math.min(1, this.speed / 2.5) * (this.jumpState ? 0 : 1);
    if (run > 0.01) {
      const s = Math.sin(this.runPhase);
      c.th0 += s * 0.7 * run; c.th1 -= s * 0.7 * run;
      c.kn0 -= Math.max(0, -s) * 0.9 * run; c.kn1 -= Math.max(0, s) * 0.9 * run;
      c.sh0 -= s * 0.5 * run; c.sh1 += s * 0.5 * run;
      c.spine -= 0.1 * run;
    }

    this.spine.rotation.x = c.spine;
    this.neck.rotation.x = c.neck;
    this.shoulders[0].rotation.set(c.sh0, 0, -c.abd0);
    this.shoulders[1].rotation.set(c.sh1, 0, c.abd1);
    this.elbows[0].rotation.x = c.el0;
    this.elbows[1].rotation.x = c.el1;
    this.thighs[0].rotation.set(c.th0, 0, -c.hip0);
    this.thighs[1].rotation.set(c.th1, 0, c.hip1);
    this.knees[0].rotation.x = c.kn0;
    this.knees[1].rotation.x = c.kn1;

    const legY = (th, kn, abd) => (THIGH * Math.cos(th) + SHIN * Math.cos(th + kn)) * Math.cos(abd) + FOOT;
    this.hips.position.y = Math.max(legY(c.th0, c.kn0, c.hip0), legY(c.th1, c.kn1, c.hip1));
  }

  update(dt, ctx) {
    // Movement along the floor
    const prev = this.pos.clone();
    if (this.move) {
      const m = this.move;
      m.t += dt;
      const u = Math.min(1, m.t / m.dur);
      this.pos.lerpVectors(m.from, m.to, ease(u));
      if (u >= 1) this.move = null;
    }
    const v = dt > 0 ? this.pos.distanceTo(prev) / dt : 0;
    this.speed += (v - this.speed) * Math.min(1, dt * 10);
    this.runPhase += dt * (5 + this.speed * 2.2);

    // Jumping
    let y = 0;
    if (this.jumpState) {
      const j = this.jumpState;
      j.t += dt;
      const u = Math.min(1, j.t / j.dur);
      y = j.h * Math.sin(Math.PI * u);
      if (u >= 1) { this.jumpState = null; this.setPose(j.land); }
    }

    // Facing: explicit override, else direction of a long run, else track the ball.
    let want = this.baseFacing;
    if (this.faceOverride?.angle != null) want = this.faceOverride.angle;
    else if (this.faceOverride?.point) {
      const d = this.faceOverride.point.clone().sub(this.pos);
      want = Math.atan2(-d.x, -d.y);
    } else if (this.move?.faceMove && this.speed > 1) {
      const d = this.move.to.clone().sub(this.move.from);
      want = Math.atan2(-d.x, -d.y);
    } else if (ctx.ball) {
      const dx = ctx.ball.x - this.pos.x, dz = ctx.ball.z - this.pos.y;
      if (dx * dx + dz * dz > 0.3) {
        const a = wrapAngle(Math.atan2(-dx, -dz) - this.baseFacing);
        want = this.baseFacing + THREE.MathUtils.clamp(a, -1.25, 1.25);
      }
    }
    this.facing += wrapAngle(want - this.facing) * Math.min(1, dt * 7);

    this.applyPose(dt);
    this.root.position.set(this.pos.x, y, this.pos.y);
    this.root.rotation.y = this.facing;

    this.opacity += (this.opacityTarget - this.opacity) * Math.min(1, dt * 6);
    this.material.opacity = this.opacity;
    this.material.depthWrite = this.opacity > 0.9;
    this.root.visible = this.opacity > 0.01;

    this.shadow.position.set(this.pos.x, 0.016, this.pos.y);
    const s = 1 - Math.min(y, 1.2) * 0.35;
    this.shadow.scale.set(s, s, s);
    this.shadow.material.opacity = 0.7 * this.opacity * s;

    const lz = this.pos.y - this.netDir * 0.62;
    this.label.position.set(this.pos.x, 0.02, lz);
    const lo = this.labelVisible ? this.opacity : 0;
    this.labelEl.style.opacity = lo.toFixed(3);
    this.label.visible = lo > 0.02;
  }
}
