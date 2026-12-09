import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { buildCourt } from './court.js';
import { Player } from './player.js';
import { Ball } from './ball.js';
import { Director } from './director.js';
import { CHAPTERS, ROSTER } from './lessons.js';
import { UI } from './ui.js';
import { Account } from './account.js';
import { getPlay, PlayError } from './plays.js';

const stage = document.getElementById('stage');

// ---- renderer ---------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
stage.appendChild(renderer.domElement);

const labelRenderer = new CSS2DRenderer();
labelRenderer.domElement.id = 'labels';
document.body.appendChild(labelRenderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);

scene.add(new THREE.HemisphereLight(0xffffff, 0x1a1a1a, 1.4));
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
sun.position.set(6, 14, 10);
scene.add(sun);

// Grid-paper backdrop drawn to a canvas and used as a screen-space background,
// like the chalkboard grid in the reference video.
function makeBackdrop(w, h) {
  const c = document.createElement('canvas');
  const dpr = Math.min(devicePixelRatio, 2);
  c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
  const g = c.getContext('2d');
  g.scale(dpr, dpr);
  g.fillStyle = '#161616';
  g.fillRect(0, 0, w, h);
  const cell = 56;
  g.strokeStyle = 'rgba(255,255,255,0.085)';
  g.lineWidth = 1.2;
  g.beginPath();
  for (let x = (w / 2) % cell; x < w; x += cell) { g.moveTo(x, 0); g.lineTo(x, h); }
  for (let y = (h / 2) % cell; y < h; y += cell) { g.moveTo(0, y); g.lineTo(w, y); }
  g.stroke();
  // chalk dust
  for (let i = 0; i < 160; i++) {
    g.fillStyle = `rgba(255,255,255,${Math.random() * 0.05})`;
    g.beginPath();
    g.arc(Math.random() * w, Math.random() * h, Math.random() * 2.4, 0, Math.PI * 2);
    g.fill();
  }
  const v = g.createRadialGradient(w / 2, h * 0.55, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.75);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(0,0,0,0.6)');
  g.fillStyle = v;
  g.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.42, 0.4, 0.88);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// ---- world ------------------------------------------------------------
const court = buildCourt(scene);
const players = Object.fromEntries(ROSTER.map((d) => [d.id, new Player(d, scene)]));
const ball = new Ball(scene);
let ui;
const director = new Director({ scene, court, players, ball, ui: { stamp: (...a) => ui.stamp(...a), setScore: (s) => ui.setScore(s), bumpScore: (...a) => ui.bumpScore(...a) } });

// ---- camera -----------------------------------------------------------
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 3;
controls.maxDistance = 60;
controls.maxPolarAngle = Math.PI * 0.495;
controls.target.set(0, 1, 0);

const CAMERAS = {
  broadcast: { pos: [0, 11.5, 23], target: [0, 0.4, 0.6] },
  overview: { pos: [15, 17, 21], target: [0, 0, 0.5] },
  top: { pos: [0, 34, 4], target: [0, 0, 0.6] },
  topHome: { pos: [0, 17, 12], target: [0, 0, 4.0] },
  side: { pos: [19, 6.0, 2.5], target: [0, 1.4, 0.8] },
  net: { pos: [9, 4.2, 6.5], target: [0.5, 2.0, 0] },
  opp: { pos: [0, 11.5, -23], target: [0, 0.4, -0.6] },
  serve: { pos: [9, 8, 22], target: [0, 0.6, 0.5] },
  serveClose: { pos: [7.5, 3.0, 14], target: [2.0, 1.4, 7.5] },
  under: { pos: [6.5, 1.6, 3.2], target: [0.8, 0.5, 0] },
  lines: { pos: [10.5, 6.5, -16], target: [3.5, 0.5, -4.0] },
};

let camTween = null;
let camName = 'broadcast';
function aspectScale() {
  const a = innerWidth / innerHeight;
  return a < 1.35 ? Math.min(1.8, 1.35 / a) : 1;
}
function goCamera(spec, dur = 1.4) {
  const name = typeof spec === 'string' ? spec : null;
  const c = name ? CAMERAS[name] : spec;
  if (!c) return;
  const target = new THREE.Vector3(...c.target);
  const pos = new THREE.Vector3(...c.pos).sub(target).multiplyScalar(aspectScale()).add(target);
  camTween = { fromPos: camera.position.clone(), fromTarget: controls.target.clone(), pos, target, t: 0, dur };
  camName = name;
  ui?.setCamera(name);
}
controls.addEventListener('start', () => { camTween = null; });

// ---- navigation -------------------------------------------------------
// state.play is set while a saved play (#play/<id>) is on court instead of a lesson step.
const state = { ci: 0, bi: 0, auto: false, labels: true, speed: 1, play: null };
const SPEEDS = [1, 0.5, 0.25];

function beatAt(ci, bi) { return CHAPTERS[ci].beats[bi]; }

function go(ci, bi, { replay = false } = {}) {
  state.ci = ci; state.bi = bi; state.play = null;
  const beat = beatAt(ci, bi);
  ui.setBeat(ci, bi);
  ui.tooltip(null);
  director.load(beat, { replay });
  if (!replay) goCamera(beat.camera || 'broadcast');
  history.replaceState(null, '', `#${CHAPTERS[ci].id}/${bi + 1}`);
}

function playKicker(play) {
  return play.owner_id && play.owner_id === account?.user?.id ? 'My play' : 'Shared play';
}

function showPlay(play, { replay = false } = {}) {
  state.play = play;
  ui.setPlay(play, playKicker(play));
  ui.tooltip(null);
  director.load(play.beat, { replay });
  if (!replay) goCamera(play.beat.camera || 'broadcast');
}

let playRequest = 0;
async function loadPlay(id) {
  const req = ++playRequest;
  try {
    const play = await getPlay(id);
    if (req === playRequest) showPlay(play);
  } catch (err) {
    if (req !== playRequest) return;
    if (!(err instanceof PlayError)) console.error(err);
    go(state.ci, state.bi);
    ui.stamp('Play unavailable', 'fault', err instanceof PlayError ? err.message : 'Something went wrong loading that play.');
  }
}

function openPlay(id) {
  if (location.hash === `#play/${id}`) loadPlay(id);
  else location.hash = `play/${id}`;
}

function step(d) {
  if (state.play) { go(state.ci, state.bi); return; } // leave the play, back to the lesson
  let { ci, bi } = state;
  bi += d;
  if (bi >= CHAPTERS[ci].beats.length) { if (ci < CHAPTERS.length - 1) { ci += 1; bi = 0; } else return; }
  if (bi < 0) { if (ci > 0) { ci -= 1; bi = CHAPTERS[ci].beats.length - 1; } else return; }
  go(ci, bi);
}

ui = new UI(CHAPTERS, {
  chapter: (i) => go(i, 0),
  beat: (i) => go(state.ci, i),
  next: () => step(1),
  prev: () => step(-1),
  replay: () => (state.play ? showPlay(state.play, { replay: true }) : go(state.ci, state.bi, { replay: true })),
  toggleAuto: () => { state.auto = !state.auto; ui.setAuto(state.auto); if (state.auto && director.ended) advance(); },
  toggleLabels: () => { state.labels = !state.labels; director.setLabels(state.labels); ui.setLabels(state.labels); },
  camera: (name) => goCamera(name),
  toggleSpeed: () => {
    state.speed = SPEEDS[(SPEEDS.indexOf(state.speed) + 1) % SPEEDS.length];
    ui.setSpeed(state.speed);
  },
});
ui.setLabels(true);

// Autoplay: lessons move on to the next step; a saved play loops.
function advance() { if (state.play) showPlay(state.play, { replay: true }); else step(1); }
director.onEnd = () => { if (state.auto) advance(); };

const account = new Account({
  currentStep: () => (state.play
    ? { title: state.play.title, beat: state.play.beat }
    : { title: beatAt(state.ci, state.bi).title, beat: beatAt(state.ci, state.bi) }),
  openPlay,
  onUserChange: () => { if (state.play) ui.setPlay(state.play, playKicker(state.play)); },
});

// ---- picking ----------------------------------------------------------
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let downAt = null;
renderer.domElement.addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) return;
  const r = renderer.domElement.getBoundingClientRect();
  pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const meshes = Object.values(players).filter((p) => p.root.visible && p.opacity > 0.5).flatMap((p) => p.meshes);
  const hit = raycaster.intersectObjects(meshes, false)[0];
  ui.tooltip(hit ? hit.object.userData.player : null, e.clientX, e.clientY);
});
renderer.domElement.addEventListener('pointermove', (e) => {
  const r = renderer.domElement.getBoundingClientRect();
  pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const meshes = Object.values(players).filter((p) => p.root.visible && p.opacity > 0.5).flatMap((p) => p.meshes);
  renderer.domElement.style.cursor = raycaster.intersectObjects(meshes, false).length ? 'pointer' : '';
});

// ---- layout -----------------------------------------------------------
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h);
  composer.setSize(w, h);
  labelRenderer.setSize(w, h);
  camera.aspect = w / h;
  // Center the court in the space between the side panels and below the caption.
  const css = getComputedStyle(document.body);
  const left = parseFloat(css.getPropertyValue('--frame-left')) || 0;
  const right = parseFloat(css.getPropertyValue('--frame-right')) || 0;
  const down = parseFloat(css.getPropertyValue('--frame-down')) || 0;
  camera.setViewOffset(w, h, -(left - right) / 2, -down * h, w, h);
  camera.updateProjectionMatrix();
  scene.background?.dispose?.();
  scene.background = makeBackdrop(w, h);
}
let resizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { resize(); if (camName) goCamera(camName, 0.6); }, 80);
});
resize();

// ---- start ------------------------------------------------------------
camera.position.set(26, 22, 34);
controls.update();
function fromHash() {
  const [hashCh, hashBeat] = location.hash.slice(1).split('/');
  if (hashCh === 'play') { loadPlay(hashBeat); return; }
  const ci = Math.max(0, CHAPTERS.findIndex((c) => c.id === hashCh));
  const bi = Math.min(Math.max(0, (Number(hashBeat) || 1) - 1), CHAPTERS[ci].beats.length - 1);
  go(ci, bi);
}
window.addEventListener('hashchange', fromHash);
if (location.hash.startsWith('#play/')) {
  const link = location.hash;
  go(0, 0); // something on court while the play loads (go() rewrites the hash, so put the link back)
  history.replaceState(null, '', link);
}
fromHash();
account.init().catch((err) => console.error('Could not read the session', err));
window.__vv = { director, players, ball, go, goCamera, CHAPTERS, state }; // handy for poking at it from the console
setTimeout(() => ui.hideIntro(), 4500);
renderer.domElement.addEventListener('pointerdown', () => ui.hideIntro(), { once: true });

const clock = new THREE.Clock();
const ease = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
function frame() {
  const realDt = Math.min(clock.getDelta(), 1 / 20);
  const dt = realDt * state.speed;
  const time = clock.elapsedTime;

  if (camTween) {
    camTween.t += realDt;
    const u = ease(Math.min(1, camTween.t / camTween.dur));
    camera.position.lerpVectors(camTween.fromPos, camTween.pos, u);
    controls.target.lerpVectors(camTween.fromTarget, camTween.target, u);
    if (u >= 1) camTween = null;
  }
  controls.update();

  director.update(dt);
  ball.update(dt);
  const ctx = { ball: ball.visible ? ball.position : null };
  for (const p of Object.values(players)) p.update(dt, ctx);
  court.update(dt, time);
  ui.setProgress(director.progress);

  composer.render();
  labelRenderer.render(scene, camera);
  requestAnimationFrame(frame);
}
frame();
