// Saved plays: rows in the `plays` table (see migrations/). Each row holds one "beat" in the
// same shape as src/lessons.js, so the Director plays a saved play exactly like a lesson step.
import { backend } from './backend.js';
import { ROSTER } from './lessons.js';

const PLAYER_IDS = new Set(ROSTER.map((r) => r.id));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EVENT_TYPES = new Set([
  'move', 'pose', 'jump', 'face', 'show', 'hide', 'hold', 'ball', 'stamp', 'zones', 'lines',
  'links', 'net', 'score', 'tag', 'focus', 'numbers', 'arrows',
]);
const NEEDS_PLAYER = new Set(['move', 'pose', 'jump', 'face', 'show', 'hide', 'hold']);
const MAX_EVENTS = 400;

export const isPlayId = (id) => UUID.test(id || '');

export class PlayError extends Error {}

function fail(why) { throw new PlayError(why); }
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const point = (v, n) => Array.isArray(v) && v.length === n && v.every(num);

// Check a beat that came from the database (anyone can share one) before the Director runs it.
// Text is rendered with textContent or escaped by the UI, so this guards the 3D side: unknown
// player ids, malformed coordinates and runaway timelines would otherwise throw mid-animation.
export function checkBeat(beat) {
  if (!beat || typeof beat !== 'object' || Array.isArray(beat)) fail('The play has no content.');
  for (const k of ['caption', 'title', 'body']) {
    if (beat[k] != null && typeof beat[k] !== 'string') fail(`The play's ${k} is not text.`);
  }
  if (beat.facts != null && !(Array.isArray(beat.facts) && beat.facts.every((f) => typeof f === 'string'))) fail('The play\'s facts are not a list of text.');

  for (const [id, spot] of Object.entries(beat.players || {})) {
    if (!PLAYER_IDS.has(id)) fail(`Unknown player "${id}".`);
    const at = Array.isArray(spot) ? spot : spot?.at;
    if (!point(at, 2)) fail(`Player ${id} has no valid court position.`);
  }
  if (beat.ball && !beat.ball.hold && !point(beat.ball, 3)) fail('The ball\'s starting position is not valid.');
  if (beat.ball?.hold && !PLAYER_IDS.has(beat.ball.hold)) fail(`Unknown player "${beat.ball.hold}" holds the ball.`);
  if (beat.camera != null && typeof beat.camera !== 'string' && !(point(beat.camera.pos, 3) && point(beat.camera.target, 3))) fail('The play\'s camera is not valid.');
  if (beat.score &&!(num(beat.score.home) && num(beat.score.away) && point(beat.score.sets, 2))) fail('The play\'s scoreboard is not valid.');
  for (const l of beat.links || []) if (!PLAYER_IDS.has(l?.[0]) || !PLAYER_IDS.has(l?.[1])) fail('A link joins an unknown player.');

  const events = beat.events || [];
  if (!Array.isArray(events)) fail('The play\'s timeline is not a list.');
  if (events.length > MAX_EVENTS) fail(`The play has more than ${MAX_EVENTS} timeline events.`);
  for (const e of events) {
    if (!e || !EVENT_TYPES.has(e.type)) fail(`Unknown timeline event "${e?.type}".`);
    if (!num(e.t) || e.t < 0 || e.t > 120) fail('A timeline event has an invalid time.');
    if (NEEDS_PLAYER.has(e.type) && !PLAYER_IDS.has(e.id)) fail(`A ${e.type} event names an unknown player.`);
    if (e.type === 'move' && !point(e.to, 2)) fail('A move has no valid destination.');
    if (e.type === 'ball') {
      if (!num(e.dur) || e.dur <= 0) fail('A ball flight has no valid duration.');
      if (!(point(e.to, 3) || PLAYER_IDS.has(e.to?.p))) fail('A ball flight has no valid target.');
    }
    if (e.type === 'links' && !(e.links || []).every((l) => PLAYER_IDS.has(l?.[0]) && PLAYER_IDS.has(l?.[1]))) fail('A link joins an unknown player.');
    if (e.type === 'tag' && !point(e.at, 3)) fail('A label has no valid position.');
  }
  return beat;
}

function need() {
  if (!backend) throw new PlayError('Saved plays need the backend. Start the app with `aws amplifygen3 local run`.');
  return backend;
}

// PostgREST-style results: { data, error }. Turn an error into one sentence a coach can act on.
function unwrap({ data, error }, action) {
  if (!error) return data;
  if (error.status === 0 || /fetch/i.test(error.message || '')) throw new PlayError(`Couldn't reach the server to ${action}. Check your connection and try again.`);
  if (error.code === '42501' || error.code === 'WRITE_CONFLICT') throw new PlayError(`You don't have permission to ${action}. Try signing in again.`);
  throw new PlayError(`Couldn't ${action}: ${error.message || 'unknown error'}.`);
}

export async function listMyPlays(userId) {
  const res = await need().from('plays')
    .select('id, title, is_shared, updated_at')
    .eq('owner_id', userId) // RLS would also return other coaches' shared plays
    .order('updated_at', { ascending: false });
  return unwrap(res, 'load your plays');
}

export async function getPlay(id) {
  if (!isPlayId(id)) throw new PlayError('That play link is not valid.');
  const res = await need().from('plays')
    .select('id, owner_id, title, description, beat, is_shared')
    .eq('id', id)
    .maybeSingle();
  const play = unwrap(res, 'load the play');
  if (!play) throw new PlayError('This play is private or was deleted.');
  checkBeat(play.beat);
  return play;
}

export async function savePlay({ title, beat }) {
  checkBeat(beat);
  const clean = (title || '').trim().slice(0, 120) || 'Untitled play';
  const res = await need().from('plays')
    .insert({ title: clean, description: beat.body || '', beat })
    .select('id, title, is_shared, updated_at')
    .single();
  return unwrap(res, 'save the play');
}

export async function setShared(id, isShared) {
  const res = await need().from('plays')
    .update({ is_shared: isShared, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('id, is_shared');
  const rows = unwrap(res, isShared ? 'share the play' : 'stop sharing the play');
  if (!rows?.length) throw new PlayError('That play no longer exists.');
  return rows[0];
}

export async function deletePlay(id) {
  const res = await need().from('plays').delete().eq('id', id).select('id');
  unwrap(res, 'delete the play');
}

export const shareUrl = (id) => `${location.origin}${location.pathname}#play/${id}`;
