import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

const LINK_COLORS = { yellow: 0xffe14d, green: 0x3cff3c, red: 0xff3b3b, white: 0xffffff };

// Plays a "beat": a starting formation plus a timeline of events (moves, jumps,
// ball flights, highlights, stamps). Times are seconds after the setup settles.
export class Director {
  constructor({ scene, court, players, ball, ui }) {
    Object.assign(this, { scene, court, players, ball, ui });
    this.events = [];
    this.idx = 0;
    this.clock = 0;
    this.endT = 0;
    this.links = [];
    this.overlays = [];
    this.labelsOn = true;
    this.onEnd = null;
    this.linkGeo = new THREE.BoxGeometry(1, 0.02, 0.07);
  }

  load(beat, { replay = false } = {}) {
    this.beat = beat;
    this.clearOverlays();
    this.ball.clearTrails();
    this.court.reset();
    this.ui.stamp(null);

    const c = this.court;
    c.highlightZones(beat.zones);
    c.showNumbers(beat.numbers === true ? ['home'] : beat.numbers || []);
    c.highlightLines(beat.lines);
    c.setArrows(!!beat.arrows);
    c.setService(beat.service || []);
    c.setCrossing(!!beat.crossing);
    c.setNetHeight(beat.net ?? 2.43);

    // Players: listed ones walk (or snap) to their spots, the rest fade out.
    const spec = beat.players || {};
    let delay = 0;
    for (const p of Object.values(this.players)) {
      const s = spec[p.id];
      if (!s) { p.show(false); continue; }
      const o = Array.isArray(s) ? { at: s } : s;
      const wasShown = p.shown && p.opacity > 0.3;
      p.show(true);
      p.dim(!!beat.focus && !beat.focus.includes(p.id));
      p.face(o.face ?? null);
      p.jumpState = null;
      p.setPose(o.pose || 'ready');
      p.ballHand = 0;
      if (replay || !wasShown) {
        p.snapTo(o.at);
      } else {
        const d = p.pos.distanceTo(new THREE.Vector2(o.at[0], o.at[1]));
        const dur = THREE.MathUtils.clamp(d / 4, 0.35, 1.5);
        p.moveTo(o.at, dur);
        delay = Math.max(delay, dur);
      }
      p.labelVisible = this.labelsOn && o.label !== false && (p.team === 'home' || beat.awayLabels);
    }

    // Ball
    const b = beat.ball;
    if (!b) this.ball.setVisible(false);
    else if (b.hold) this.ball.hold(this.players[b.hold]);
    else this.ball.place(b);

    this.links = (beat.links || []).map((l) => this.makeLink(l));
    (beat.tags || []).forEach((t) => this.addTag(t));

    if (beat.score) this.ui.setScore(beat.score);
    else this.ui.setScore(null);

    this.events = [...(beat.events || [])].sort((a, b2) => a.t - b2.t);
    this.idx = 0;
    this.clock = replay ? -0.25 : -(delay + 0.25);
    this.endT = this.events.reduce((m, e) => Math.max(m, e.t + (e.dur || 0)), 0) + 0.4;
    this.ended = false;
  }

  setLabels(on) {
    this.labelsOn = on;
    const spec = this.beat?.players || {};
    for (const p of Object.values(this.players)) {
      const s = spec[p.id];
      const o = s && !Array.isArray(s) ? s : {};
      p.labelVisible = on && o.label !== false && (p.team === 'home' || this.beat?.awayLabels);
    }
  }

  // Resolve a ball target. Either [x, y, z] or { p: playerId, y, fwd, dx, dz } meaning
  // "where that player will be standing when the ball arrives".
  resolve(to, arrival) {
    if (Array.isArray(to)) return to;
    const p = this.players[to.p];
    let dest = null;
    for (const e of this.events) {
      if (e.type === 'move' && e.id === to.p && e.t + (e.dur ?? 1) <= arrival + 0.03) dest = e.to;
    }
    if (!dest) { const d = p.destination; dest = [d.x, d.y]; }
    const fwd = (to.fwd ?? 0.3) * p.netDir;
    return [dest[0] + (to.dx || 0), to.y ?? 1, dest[1] + fwd + (to.dz || 0)];
  }

  fire(e) {
    const P = this.players;
    switch (e.type) {
      case 'move': P[e.id].moveTo(e.to, e.dur ?? 1, e); break;
      case 'pose': P[e.id].setPose(e.name, e.rate); break;
      case 'jump': P[e.id].jump(e.dur, e.h, e.pose, e.land); break;
      case 'face': P[e.id].face(e.to); break;
      case 'show': P[e.id].show(true); break;
      case 'hide': P[e.id].show(false); break;
      case 'hold': P[e.id].ballHand = e.hand ?? 1; this.ball.hold(P[e.id]); break;
      case 'ball': {
        if (e.touch) this.addTouch(e.touch, this.ball.position.clone(), e.touchKind);
        const to = this.resolve(e.to, e.t + e.dur);
        this.ball.fly({
          to, dur: e.dur, apex: e.apex, arc: e.arc, bounce: e.bounce,
          onLand: e.mark ? (p) => this.court.addMark(p.x, p.z, e.mark === 'out' ? 0xff3b3b : 0x3cff3c) : null,
        });
        break;
      }
      case 'stamp': this.ui.stamp(e.text, e.kind || 'good', e.sub); break;
      case 'zones': this.court.highlightZones(e.spec); break;
      case 'lines': this.court.highlightLines(e.names); break;
      case 'links':
        this.links.forEach((l) => this.scene.remove(l.mesh));
        this.links = e.links.map((l) => this.makeLink(l));
        break;
      case 'net':
        if (e.flash) this.court.flashNet();
        if (e.h) this.court.setNetHeight(e.h);
        break;
      case 'score': this.ui.bumpScore(e.side, e.set); break;
      case 'tag': this.addTag(e); break;
      case 'focus':
        for (const p of Object.values(P)) if (p.shown) p.dim(!!e.ids && !e.ids.includes(p.id));
        break;
      case 'numbers': this.court.showNumbers(e.sides); break;
      case 'arrows': this.court.setArrows(e.on); break;
      default: break;
    }
  }

  makeLink([a, b, color = 'yellow']) {
    const mesh = new THREE.Mesh(this.linkGeo, new THREE.MeshBasicMaterial({ color: LINK_COLORS[color], toneMapped: false, transparent: true, opacity: 0.95 }));
    this.scene.add(mesh);
    return { a, b, mesh };
  }

  addTag({ at, text, kind = '' }) {
    const el = document.createElement('div');
    el.className = `tag ${kind}`;
    el.textContent = text;
    const obj = new CSS2DObject(el);
    obj.position.set(...at);
    this.scene.add(obj);
    this.overlays.push(obj);
  }

  addTouch(text, pos, kind = '') {
    const el = document.createElement('div');
    el.className = `touch ${kind}`;
    el.textContent = text;
    const obj = new CSS2DObject(el);
    obj.position.copy(pos).add(new THREE.Vector3(0, 0.55, 0));
    this.scene.add(obj);
    this.overlays.push(obj);
  }

  clearOverlays() {
    this.overlays.splice(0).forEach((o) => { this.scene.remove(o); o.element.remove(); });
    this.links.forEach((l) => { this.scene.remove(l.mesh); l.mesh.material.dispose(); });
    this.links = [];
  }

  update(dt) {
    this.clock += dt;
    while (this.idx < this.events.length && this.events[this.idx].t <= this.clock) this.fire(this.events[this.idx++]);
    if (!this.ended && this.clock > this.endT + 1.6) {
      this.ended = true;
      this.onEnd?.();
    }
    for (const l of this.links) {
      const a = this.players[l.a].pos, b = this.players[l.b].pos;
      const dx = b.x - a.x, dz = b.y - a.y;
      const len = Math.hypot(dx, dz);
      l.mesh.position.set((a.x + b.x) / 2, 0.03, (a.y + b.y) / 2);
      l.mesh.scale.set(Math.max(len - 0.6, 0.01), 1, 1);
      l.mesh.rotation.y = -Math.atan2(dz, dx);
    }
  }

  // 0..1 progress through the current beat, for the UI.
  get progress() { return THREE.MathUtils.clamp(this.clock / this.endT, 0, 1); }
}
