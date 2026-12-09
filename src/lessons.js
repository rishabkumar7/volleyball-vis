// Lesson content: chapters made of beats. Each beat is a starting formation plus a
// timeline of events that the Director plays. Coordinates are meters; the home team
// plays z > 0 and faces the net at z = 0.

export const ROSTER = [
  { id: 'S', team: 'home', label: 'SETTER', role: 'Setter', color: '#ff3df0', about: 'Takes the second touch on almost every rally and decides who attacks. In a 5-1 system there is one setter who plays all six rotations.' },
  { id: 'OH1', team: 'home', label: 'OUTSIDE', role: 'Outside hitter', color: '#3cff3c', about: 'Attacks from the left side, passes serve and plays defense. Usually gets the most sets, especially when the pass is off target.' },
  { id: 'MB1', team: 'home', label: 'MIDDLE', role: 'Middle blocker', color: '#ff8a1c', about: 'Reads the opposing setter and closes the block along the net. On offense hits fast tempo sets like the quick and the slide.' },
  { id: 'OPP', team: 'home', label: 'RIGHT-SIDE', role: 'Opposite / right-side hitter', color: '#ff2d2d', about: 'Lines up opposite the setter. Attacks from the right side and from zone 1, and blocks the other team\'s outside hitter.' },
  { id: 'OH2', team: 'home', label: 'OUTSIDE', role: 'Outside hitter', color: '#3cff3c', about: 'The second outside hitter, opposite OH1 in the rotation, so there is always one outside in the front row.' },
  { id: 'MB2', team: 'home', label: 'MIDDLE', role: 'Middle blocker', color: '#ff8a1c', about: 'The second middle, opposite MB1 in the rotation. Replaced by the libero whenever the middle rotates to the back row.' },
  { id: 'L', team: 'home', label: 'LIBERO', role: 'Libero', color: '#ffe14d', about: 'Back-row defensive specialist in a contrasting jersey. Cannot attack above the net, block, or (under FIVB rules) serve.' },
  ...['S', 'OH1', 'MB1', 'OPP', 'OH2', 'MB2'].map((r) => ({ id: `a${r}`, team: 'away', label: { S: 'SETTER', OH1: 'OUTSIDE', MB1: 'MIDDLE', OPP: 'RIGHT-SIDE', OH2: 'OUTSIDE', MB2: 'MIDDLE' }[r], role: 'Opponent', color: '#8e9ab0', about: 'The other team.' })),
];

// ---------------------------------------------------------------------------
// Spots and formations

const HZ = { 1: [3, 6.2], 2: [3, 1.6], 3: [0, 1.6], 4: [-3, 1.6], 5: [-3, 6.2], 6: [0, 6.6] };
const BENCH_L = [-5.7, 4.3];
const BENCH_MB = [-5.7, 5.8];
const ORDER = ['S', 'OH1', 'MB1', 'OPP', 'OH2', 'MB2'];
const mod = (n, m) => ((n % m) + m) % m;

// Positions for rotation r (0 = setter in zone 1). Players rotate 2 -> 1 -> 6 -> 5 -> 4 -> 3.
function rotation(r, { libero = false } = {}) {
  const pos = {}, zoneOf = {};
  ORDER.forEach((id, i) => { const z = mod(i - r, 6) + 1; pos[id] = HZ[z]; zoneOf[id] = z; });
  if (libero) {
    const mb = ['MB1', 'MB2'].find((id) => [1, 5, 6].includes(zoneOf[id]));
    pos.L = pos[mb];
    zoneOf.L = zoneOf[mb];
    pos[mb] = BENCH_MB;
  }
  return { pos, zoneOf };
}

const RECEIVE = { S: [3.9, 7.6], OH1: [2.7, 5.8], MB1: [0.7, 1.0], OPP: [-2.3, 1.0], OH2: [-2.8, 5.8], L: [0, 6.3] };
const BASE = { S: [1.0, 0.9], OH1: [-3.9, 3.3], MB1: [0.1, 2.7], OPP: [3.9, 3.2], OH2: [-2.8, 6.5], L: [0.3, 7.0] };
const DEFENSE = { MB1: [2.35, 0.5], OPP: [4.15, 0.5], OH1: [-3.4, 2.9], OH2: [-3.4, 6.6], L: [0.5, 7.9], S: [3.4, 6.5] };

// Mirror a home formation onto the away side (the away team has no libero).
const mirror = (f) => Object.fromEntries(Object.entries(f).map(([k, [x, z]]) => [k === 'L' ? 'aMB2' : `a${k}`, [-x, -z]]));
const AWAY_BASE = mirror(BASE);
const AWAY_RECEIVE = mirror(RECEIVE);
const AWAY_DEFENSE = mirror(DEFENSE);
const AWAY_SERVING = { aOH2: [-2.6, -10.2], aS: [-3.0, -5.6], aOH1: [3.0, -1.3], aMB1: [0, -1.0], aOPP: [-3.0, -1.3], aMB2: [0.2, -6.4] };

// ---------------------------------------------------------------------------
// Event helpers

const mv = (t, id, to, dur = 0.9, extra = {}) => ({ type: 'move', t, id, to, dur, ...extra });
const ps = (t, id, name) => ({ type: 'pose', t, id, name });
const jp = (t, id, dur = 0.85, h = 0.7, pose = 'block', land = 'ready') => ({ type: 'jump', t, id, dur, h, pose, land });
const st = (t, text, kind = 'good', sub) => ({ type: 'stamp', t, text, kind, sub });
const sc = (t, side, set) => ({ type: 'score', t, side, set });
const at = (p, y = 1, fwd = 0.3, dx = 0, dz = 0) => ({ p, y, fwd, dx, dz });
const moveAll = (t, f, dur = 1.1) => Object.entries(f).map(([id, to]) => mv(t, id, to, dur));
const block2 = (t, a, b) => [jp(t, a), jp(t, b)];

const HIT_Y = 3.05;

// Turn a list of ball contacts into events. Each step is a contact at time t by a
// player; the ball then flies to `to` and arrives when the next step begins.
function rally(steps) {
  const ev = [];
  steps.forEach((s, i) => {
    const next = steps[i + 1];
    const dur = s.dur ?? (next ? next.t - s.t : 0.8);
    const { t, by, kind } = s;
    const away = by?.startsWith('a');
    switch (kind) {
      case 'serve':
        ev.push(ps(t - 0.85, by, 'toss'));
        ev.push({ type: 'ball', t: t - 0.8, to: at(by, 2.75, 0.25), apex: 3.7, dur: 0.8 });
        ev.push(ps(t - 0.05, by, 'serve'), ps(t + 0.55, by, 'ready'));
        break;
      case 'jumpserve': {
        ev.push(ps(t - 1.6, by, 'toss'));
        ev.push({ type: 'ball', t: t - 1.55, to: [s.approach[0], 3.15, s.approach[1] + (away ? 0.35 : -0.35)], apex: 5.4, dur: 1.55 });
        ev.push(mv(t - 1.1, by, s.approach, 0.65, { faceMove: false }));
        ev.push(jp(t - 0.45, by, 0.95, 0.8, 'spikeLoad'), ps(t - 0.04, by, 'spike'));
        break;
      }
      case 'pass': ev.push(ps(t - 0.3, by, 'pass'), ps(t + 0.45, by, 'ready')); break;
      case 'dig': ev.push(ps(t - 0.25, by, 'dig'), ps(t + 0.7, by, 'ready')); break;
      case 'free': ev.push(ps(t - 0.3, by, 'underhand'), ps(t + 0.5, by, 'ready')); break;
      case 'set': {
        ev.push(ps(t - 0.4, by, 'set'), ps(t + 0.35, by, 'ready'));
        if (s.face !== false) {
          ev.push({ type: 'face', t: t - 0.7, id: by, to: s.face ?? (away ? -Math.PI / 2 : Math.PI / 2) });
          ev.push({ type: 'face', t: t + 0.6, id: by, to: null });
        }
        break;
      }
      case 'catch':
        ev.push(ps(t - 0.4, by, 'set'), { type: 'hold', t, id: by, hand: 1 });
        return; // the ball stays in the player's hands until the next step
      case 'hold':
        ev.push({ type: 'hold', t, id: by, hand: 1 }, ps(t, by, 'set'));
        return;
      case 'spike':
      case 'tip': {
        const jd = s.jump ?? 0.96;
        if (s.approach) ev.push(mv(t - jd / 2 - 0.7, by, s.approach, 0.7, { faceMove: false }));
        ev.push(jp(t - jd / 2, by, jd, s.h ?? 0.9, 'spikeLoad'));
        ev.push(ps(t - 0.04, by, kind === 'tip' ? 'tip' : 'spike'));
        break;
      }
      default: break; // 'none': the ball deflects or continues with no player action
    }
    ev.push({ type: 'ball', t, to: s.to, dur, apex: s.apex, arc: s.arc, bounce: s.bounce, touch: s.touch, touchKind: s.touchKind, mark: s.mark });
  });
  return ev;
}

// A ball comes over the net, the libero passes, the setter sets `hitter`, who attacks.
function offense({ hitter, approach, target, setApex = 5.6, setDur = 1.35, kind = 'spike', mark = 'in', extra = [] }) {
  const hitT = 2.6 + setDur;
  return {
    ball: [-0.8, 3.4, -2.5],
    events: [
      ...rally([
        { t: 0, to: at('L', 0.8, 0.4), apex: 4.2, dur: 1.3 },
        { t: 1.3, by: 'L', kind: 'pass', to: at('S', 2.45, 0.15), apex: 4.4, touch: '1' },
        { t: 2.6, by: 'S', kind: 'set', to: at(hitter, HIT_Y, 0.4), apex: setApex, touch: '2' },
        { t: hitT, by: hitter, kind, approach, to: target, arc: kind === 'tip' ? undefined : 0.1, apex: kind === 'tip' ? 3.7 : undefined, dur: kind === 'tip' ? 0.95 : 0.5, touch: '3', bounce: true, mark },
      ]),
      ...extra,
    ],
    hitT,
  };
}

// Away team serves; home passes, sets the outside, and puts it away.
function sideOut({ extra = [] } = {}) {
  return {
    players: { ...RECEIVE, ...AWAY_SERVING },
    ball: { hold: 'aOH2' },
    events: [
      ...rally([
        { t: 1.0, by: 'aOH2', kind: 'serve', to: at('L', 0.8, 0.45), apex: 3.5 },
        { t: 2.5, by: 'L', kind: 'pass', to: at('S', 2.45, 0.15), apex: 4.4, touch: '1' },
        { t: 3.8, by: 'S', kind: 'set', to: at('OH1', HIT_Y, 0.4), apex: 5.6, touch: '2' },
        { t: 5.15, by: 'OH1', kind: 'spike', approach: [-3.6, 0.95], to: [3.4, 0.15, -5.0], arc: 0.1, dur: 0.5, touch: '3', bounce: true, mark: 'in' },
      ]),
      mv(1.05, 'S', BASE.S, 1.2), mv(1.2, 'OPP', [3.9, 3.1], 1.1), mv(1.1, 'MB1', [0.2, 2.6], 0.8),
      mv(2.3, 'OH1', [-3.9, 3.4], 1.2),
      mv(2.9, 'MB1', [0.7, 0.8], 0.55), jp(3.5, 'MB1', 0.85, 0.75, 'spikeLoad'),
      ...moveAll(1.3, { ...AWAY_DEFENSE, aOPP: [-3.6, -0.5], aMB1: [-2.6, -0.5] }, 1.3),
      ...block2(4.75, 'aOPP', 'aMB1'),
      ps(5.9, 'OH1', 'cheer'),
      ...extra,
    ],
  };
}

const withOffense = (o, rest) => ({ players: { ...BASE }, ball: o.ball, events: o.events, ...rest });

// ---------------------------------------------------------------------------
// Chapters

const rotationBeats = () => {
  const names = ['zone 1', 'zone 6', 'zone 5', 'zone 4', 'zone 3', 'zone 2'];
  const beats = [];
  for (let r = 0; r < 6; r++) {
    const { pos, zoneOf } = rotation(r);
    const front = ORDER.filter((id) => [2, 3, 4].includes(zoneOf[id]));
    const setterFront = [2, 3, 4].includes(zoneOf.S);
    const nice = { S: 'setter', OH1: 'outside', MB1: 'middle', OPP: 'right-side', OH2: 'outside', MB2: 'middle' };
    beats.push({
      caption: r === 0 ? 'The setter starts in *zone 1*' : `Rotate clockwise: setter to *${names[r]}*`,
      title: `Rotation ${r + 1} · setter in ${names[r]}`,
      body: r === 0
        ? 'Before each set, the coach hands in a line-up: who starts in which zone. Rotations are usually named after where the setter stands. When your team wins the serve back from the opponent (a side-out), everyone moves one spot clockwise and the player arriving in zone 1 serves.'
        : `Everyone moves one zone clockwise: 2 → 1 → 6 → 5 → 4 → 3. ${setterFront ? 'The setter is now in the front row, so only two front-row hitters are available, but the setter can attack or dump the second ball.' : 'The setter is in the back row, so all three front-row players can attack.'}`,
      facts: [
        `Front row: ${front.map((id) => nice[id]).join(', ')}`,
        setterFront ? 'Setter front row: 2 front-row attackers' : 'Setter back row: 3 front-row attackers',
        'Rotate only after a side-out, not after every point',
      ],
      camera: 'broadcast',
      numbers: ['home'],
      arrows: r > 0,
      zones: { home: [zoneOf.S], color: 'yellow' },
      players: pos,
    });
  }
  return beats;
};

export const CHAPTERS = [
  {
    id: 'court', title: 'The Court', kicker: '01 · Court',
    beats: [
      {
        caption: 'A volleyball court is *18 × 9* meters',
        title: 'The playing court',
        body: 'Each team defends a 9 × 9 m square. Every line is part of the court, so a ball that touches any part of a line is in. Around the court is a free zone where players may still chase and play the ball.',
        facts: ['Court: 18 m long, 9 m wide', 'Lines are 5 cm wide and count as in', 'Free zone: at least 3 m on every side'],
        camera: 'overview',
        lines: ['boundary', 'end'],
        tags: [{ at: [-5.3, 0.05, -4.5], text: '18 m', kind: 'measure' }, { at: [0, 0.05, 9.7], text: '9 m', kind: 'measure' }, { at: [5.3, 0.05, 4.5], text: '9 m', kind: 'measure' }],
      },
      {
        caption: 'The *net* splits the court in half',
        title: 'Net and antennas',
        body: 'The top of the net is 2.43 m for men and 2.24 m for women. Antennas mark the sidelines and stick up 80 cm above the net. The ball has to pass over the net between the antennas, inside this crossing space.',
        facts: ['Men: 2.43 m · Women: 2.24 m', 'Antennas extend 0.8 m above the net', 'Ball touching an antenna is out'],
        camera: 'net',
        crossing: true,
        tags: [{ at: [4.6, 3.45, 0], text: 'Antenna', kind: '' }],
        events: [
          { type: 'net', t: 0.8, h: 2.24 }, st(0.8, '2.24 m', 'info', 'Women'),
          { type: 'net', t: 3.0, h: 2.43 }, st(3.0, '2.43 m', 'info', 'Men'),
        ],
      },
      {
        caption: 'The *attack line* sits 3 meters from the net',
        title: 'Front zone and back zone',
        body: 'The attack line (also called the 3-meter or 10-foot line) splits each half into a front zone and a back zone. It matters for back-row players: they may not attack a ball above the net from in front of it. The line is extended with short dashes past the sidelines.',
        facts: ['Front zone: net to attack line (3 m)', 'Back zone: attack line to end line (6 m)', 'The zone extends beyond the sidelines'],
        camera: 'broadcast',
        lines: ['attack'],
        zones: { home: [2, 3, 4], away: [2, 3, 4], color: 'yellow' },
      },
      {
        caption: 'Each side is split into *six zones*',
        title: 'Zones 1 to 6',
        body: 'Zones are numbered counter-clockwise starting from the right back, where the server stands. Front row: 4 (left), 3 (middle), 2 (right). Back row: 5 (left), 6 (middle), 1 (right). Coaches use these numbers for everything: rotations, serve targets and set calls.',
        facts: ['Zone 1: right back, the serving spot', 'Zones 2, 3, 4: front row', 'Zones 5, 6, 1: back row'],
        camera: 'broadcast',
        numbers: ['home'],
        events: [1, 2, 3, 4, 5, 6].map((z, i) => ({ type: 'zones', t: 0.4 + i * 0.65, spec: { home: [z], color: 'green' } })).concat([{ type: 'zones', t: 4.5, spec: {} }]),
      },
    ],
  },
  {
    id: 'positions', title: 'Positions', kicker: '02 · Players',
    beats: [
      {
        caption: 'Six players on court, *five roles*',
        title: 'The line-up',
        body: 'A team has six players on court: a setter, two outside hitters, two middle blockers and an opposite (right-side). A libero can replace any back-row player. In a line-up, players sit opposite their partner: setter across from opposite, outside across from outside, middle across from middle.',
        facts: ['Setter ↔ opposite are 3 zones apart', 'Outsides and middles come in pairs', 'Click any player for a role card'],
        camera: 'broadcast',
        players: rotation(0).pos,
      },
      (() => {
        const o = offense({ hitter: 'OH1', approach: [-3.6, 0.95], target: [3.2, 0.15, -5.2] });
        return withOffense(o, {
          caption: 'The *setter* runs the offense',
          title: 'Setter',
          body: 'The setter takes the second contact on nearly every rally and chooses the attacker, much like a quarterback. A good setter delivers a hittable ball from a bad pass and hides the choice from the blockers as long as possible.',
          facts: ['Takes the 2nd touch', 'Hands-only sets: ball must not be caught or double-hit', '5-1: one setter · 6-2: two setters'],
          camera: 'broadcast',
          focus: ['S'],
        });
      })(),
      (() => {
        const o = offense({ hitter: 'OH1', approach: [-3.6, 0.95], target: [-4.0, 0.15, -7.4] });
        return withOffense(o, {
          caption: '*Outside hitters* attack from the left',
          title: 'Outside hitter',
          body: 'Outside hitters attack from zone 4 and usually get the most sets, including high balls when the pass is off. They also share serve receive with the libero, so they are true all-rounders. Here OH1 hits the line shot.',
          facts: ['Attacks from zone 4 (left front)', 'Passes serve receive', 'Plays all six rotations'],
          camera: 'broadcast',
          focus: ['OH1', 'OH2'],
        });
      })(),
      (() => {
        const o = offense({ hitter: 'OPP', approach: [3.5, 0.95], target: [-3.0, 0.15, -5.5], setApex: 5.0, setDur: 1.15 });
        return withOffense(o, {
          caption: 'The *right-side* hits opposite the setter',
          title: 'Opposite / right-side',
          body: 'The opposite plays across from the setter in the rotation. They attack from the right side (from a back set, as here) and from zone 1 in the back row, and block the other team\'s outside hitter. They usually do not pass serve.',
          facts: ['Attacks from zone 2 and zone 1', 'Blocks the opposing outside', 'Often the team\'s top scorer'],
          camera: 'broadcast',
          focus: ['OPP'],
        });
      })(),
      (() => {
        const o = offense({ hitter: 'MB1', approach: [0.4, 0.85], target: [0.6, 0.15, -3.8], setApex: 3.4, setDur: 0.45 });
        return withOffense(o, {
          caption: '*Middles* block and hit the quick',
          title: 'Middle blocker',
          body: 'Middles are usually the tallest players. On defense they read the opposing setter and slide along the net to join every block. On offense they jump before the set arrives and hit a fast, low ball, the quick, so blockers have no time to react.',
          facts: ['Blocks along the whole net', 'Hits quicks and slides', 'Replaced by the libero in the back row'],
          camera: 'broadcast',
          focus: ['MB1', 'MB2'],
        });
      })(),
      {
        caption: 'The *libero* is the defensive specialist',
        title: 'Libero',
        body: 'The libero wears a different color and only plays in the back row. Liberos dig hard attacks and pass serve. They may not attack a ball that is completely above the net, block, or try to block, and under FIVB rules they cannot serve. Libero replacements do not count as substitutions.',
        facts: ['Back row only, contrasting jersey', 'No attacking above the net, no blocking', 'Unlimited replacements, one rally apart'],
        camera: 'broadcast',
        focus: ['L'],
        players: { ...DEFENSE, ...AWAY_BASE },
        ball: { hold: 'aS' },
        events: [
          ...rally([
            { t: 0.6, by: 'aS', kind: 'set', to: at('aOH1', HIT_Y, 0.4), apex: 5.4 },
            { t: 1.95, by: 'aOH1', kind: 'spike', approach: [3.6, -0.95], to: at('L', 0.55, 0.45), arc: 0.1 },
            { t: 2.55, by: 'L', kind: 'dig', to: at('S', 2.45, 0.15), apex: 4.6, touch: 'DIG' },
            { t: 4.05, by: 'S', kind: 'set', to: at('OH1', HIT_Y, 0.4), apex: 5.4, touch: '2' },
            { t: 5.35, by: 'OH1', kind: 'spike', approach: [-3.6, 0.95], to: [2.6, 0.15, -6.0], arc: 0.1, dur: 0.5, touch: '3', bounce: true, mark: 'in' },
          ]),
          ...block2(1.5, 'MB1', 'OPP'),
          mv(2.3, 'S', BASE.S, 1.2),
          mv(2.6, 'OH1', [-3.9, 3.3], 0.8),
        ],
      },
    ],
  },
  {
    id: 'rotation', title: 'Rotation', kicker: '03 · Rotation',
    beats: [
      ...rotationBeats(),
      {
        caption: 'And the *libero* rotates in for the middles when they are *back row*',
        title: 'Libero replacement',
        body: 'Teams use the libero in place of the middle blockers when they rotate to the back row, since middles are tall net players and the libero is a better passer. The swap happens between rallies, in the replacement zone along the sideline between the attack line and the end line.',
        facts: ['Libero takes the back-row middle\'s spot', 'Swap in the replacement zone on the sideline', 'Not counted as a substitution'],
        camera: 'broadcast',
        numbers: ['home'],
        zones: { home: [6], color: 'yellow' },
        players: { ...rotation(0).pos, L: BENCH_L },
        events: [mv(0.6, 'MB2', BENCH_MB, 1.8), mv(0.9, 'L', HZ[6], 1.8)],
      },
      {
        caption: 'When the libero reaches the *front row*, the middle comes back',
        title: 'Following the middles around',
        body: 'The libero can never rotate into the front row. When the libero would move to zone 4, the middle it replaced comes back on court instead. A rotation later, the other middle reaches the back row, serves if it is their turn, and then hands their spot to the libero.',
        facts: ['Libero leaves before reaching zone 4', 'The original middle returns', 'Libero then replaces the other middle'],
        camera: 'broadcast',
        numbers: ['home'],
        arrows: true,
        players: { ...rotation(1, { libero: true }).pos, MB2: BENCH_MB },
        events: [
          ...moveAll(0.6, { ...rotation(2).pos, MB2: HZ[4], L: BENCH_L }, 1.4),
          { type: 'zones', t: 0.6, spec: { home: [4], color: 'yellow' } },
          { type: 'zones', t: 2.6, spec: { home: [1], color: 'yellow' } },
          mv(2.8, 'MB1', BENCH_MB, 2.0), mv(3.0, 'L', HZ[1], 2.0),
        ],
      },
    ],
  },
  {
    id: 'overlap', title: 'Overlap', kicker: '04 · Positional faults',
    beats: [
      {
        caption: 'At the serve, players must stay *in order*',
        title: 'Rotational order',
        body: 'When the ball is served, each player must be in the right place relative to their neighbours. Each back-row player must be farther from the net than the front-row player directly ahead (yellow links). Within a row, left, middle and right must stay in order (green links). It is judged by where the feet touch the floor.',
        facts: ['1 behind 2 · 6 behind 3 · 5 behind 4', '4 left of 3 left of 2, and 5 left of 6 left of 1', 'Only checked at the moment of the serve'],
        camera: 'topHome',
        numbers: ['home'],
        players: rotation(0).pos,
        links: [['OH1', 'S', 'yellow'], ['MB1', 'MB2', 'yellow'], ['OPP', 'OH2', 'yellow'], ['OPP', 'MB1', 'green'], ['MB1', 'OH1', 'green'], ['OH2', 'MB2', 'green'], ['MB2', 'S', 'green']],
      },
      {
        caption: 'Step out of order and it\'s an *overlap* fault',
        title: 'Positional fault',
        body: 'Here the left-back player creeps in front of the left-front player before the serve. That is an overlap, also called a positional fault. The referee whistles, the other team gets the point and the serve, and the players go back to their correct spots.',
        facts: ['Called by the second referee', 'Result: point and serve to the opponent', 'The server is exempt from the order'],
        camera: 'topHome',
        numbers: ['home'],
        players: rotation(0).pos,
        links: [['OH1', 'S', 'yellow'], ['MB1', 'MB2', 'yellow'], ['OPP', 'OH2', 'yellow'], ['OPP', 'MB1', 'green'], ['MB1', 'OH1', 'green'], ['OH2', 'MB2', 'green'], ['MB2', 'S', 'green']],
        events: [
          mv(0.5, 'OH2', [-3.6, 0.85], 1.3),
          { type: 'links', t: 1.8, links: [['OH1', 'S', 'yellow'], ['MB1', 'MB2', 'yellow'], ['OPP', 'OH2', 'red'], ['OPP', 'MB1', 'green'], ['MB1', 'OH1', 'green'], ['OH2', 'MB2', 'green'], ['MB2', 'S', 'green']] },
          { type: 'zones', t: 1.8, spec: { home: [4, 5], color: 'red' } },
          st(1.9, 'Overlap', 'fault', 'Point and serve to the opponent'),
        ],
      },
      {
        caption: 'Stack anywhere, as long as *neighbours* stay in order',
        title: 'Legal serve-receive stack',
        body: 'Players do not have to stand in the middle of their zones. Teams bunch up to hide the setter and put their best passers in front of the serve. This formation looks scrambled, but every link still holds, so it is legal.',
        facts: ['Position only matters relative to neighbours', 'Setter hides at the back right to release fast', 'Three passers: two outsides and the libero'],
        camera: 'topHome',
        numbers: ['home'],
        players: { ...RECEIVE },
        links: [['OH1', 'S', 'yellow'], ['MB1', 'L', 'yellow'], ['OPP', 'OH2', 'yellow'], ['OPP', 'MB1', 'green'], ['MB1', 'OH1', 'green'], ['OH2', 'L', 'green'], ['L', 'S', 'green']],
      },
      (() => {
        const so = sideOut();
        return {
          ...so,
          caption: 'After the serve, players *switch* to their spots',
          title: 'Switching',
          body: 'As soon as the server hits the ball, everyone may move anywhere on their side. The setter sprints to the target near the net, the right-side slides to the right and the outside swings to the left to attack. Back-row players still count as back row for attacking and blocking.',
          facts: ['Order only applies at serve contact', 'Setter "releases" to the target', 'Hitters switch to their best attacking side'],
          camera: 'broadcast',
          links: [['OH1', 'S', 'yellow'], ['MB1', 'L', 'yellow'], ['OPP', 'OH2', 'yellow'], ['OPP', 'MB1', 'green'], ['MB1', 'OH1', 'green'], ['OH2', 'L', 'green'], ['L', 'S', 'green']],
          events: [...so.events, { type: 'links', t: 1.0, links: [] }, st(1.0, 'Serve contact', 'info', 'Free to move')],
        };
      })(),
    ],
  },
  {
    id: 'serve', title: 'Serving', kicker: '05 · Service',
    beats: (() => {
      const servePos = { ...rotation(1, { libero: true }).pos, OH1: [2.6, 10.2], MB2: undefined };
      delete servePos.MB2;
      const players = { ...servePos, ...AWAY_RECEIVE };
      return [
        {
          caption: 'Serve from *behind the end line*',
          title: 'The service',
          body: 'The player in zone 1 serves from anywhere behind the end line, between the sideline extensions. They have 8 seconds after the first referee\'s whistle, get one toss, and must hit the ball with one hand or arm. A serve that lands untouched is an ace.',
          facts: ['8 seconds after the whistle', 'One toss, hit with one hand or arm', 'Teammates may not screen the server'],
          camera: 'serve',
          service: ['home'],
          lines: ['end'],
          players,
          ball: { hold: 'OH1' },
          events: [
            ...rally([{ t: 1.2, by: 'OH1', kind: 'serve', to: [-1.4, 0.15, -8.0], apex: 3.4, dur: 1.5, bounce: true, mark: 'in' }]),
            mv(2.1, 'aOH1', [-1.9, -7.3], 0.55, { pose: 'dig' }),
            st(2.75, 'Ace', 'good', 'Served ball lands untouched'),
          ],
        },
        {
          caption: 'Step on the line and it\'s a *foot fault*',
          title: 'Foot fault',
          body: 'At the moment of contact, the server must not touch the court, including the end line, or the floor outside the service zone. The serve is a fault even if it would have been an ace. After contact the server may step or land inside the court.',
          facts: ['No touching the end line at contact', 'Jump servers must take off behind the line', 'Fault: point and serve to the opponent'],
          camera: 'serveClose',
          service: ['home'],
          lines: ['end'],
          players,
          ball: { hold: 'OH1' },
          events: [
            mv(0.3, 'OH1', [2.6, 9.0], 0.6),
            ...rally([{ t: 1.5, by: 'OH1', kind: 'serve', to: [-0.5, 0.15, -6.5], apex: 3.4, dur: 1.45, bounce: true }]),
            st(1.55, 'Foot fault', 'fault', 'Server touched the end line'),
          ],
        },
        {
          caption: 'A serve that clips the net is *still live*',
          title: 'Net serves',
          body: 'A serve that touches the net and still crosses into the opponent\'s court is in play. It is a fault if the serve hits the net and stays on the server\'s side, passes outside the antennas, touches a teammate, or lands out.',
          facts: ['Net touch + crosses = play on', 'Fails to cross or goes outside antennas = fault', 'Cannot be blocked or attacked above the net'],
          camera: 'net',
          players,
          ball: { hold: 'OH1' },
          events: [
            ...rally([
              { t: 1.2, by: 'OH1', kind: 'serve', to: [1.3, 2.45, 0.04], apex: 3.25 },
              { t: 2.2, to: [1.0, 0.15, -1.4], apex: 2.75, dur: 0.75, bounce: true, mark: 'in' },
            ]),
            { type: 'net', t: 2.2, flash: false },
            mv(2.3, 'aOPP', [1.4, -1.8], 0.55, { pose: 'dig' }),
            st(2.4, 'Still live', 'good', 'The serve crossed after touching the net'),
          ],
        },
        {
          caption: 'The *jump serve* adds power',
          title: 'Types of serve',
          body: 'A float serve has no spin and wobbles unpredictably. A topspin jump serve is tossed high, attacked like a spike from behind the end line and dives down fast. The jump float mixes both: a short jump and no spin. The take-off must be behind the end line.',
          facts: ['Float: no spin, unpredictable movement', 'Jump topspin: high toss, maximum speed', 'Jump float: the most common elite serve'],
          camera: 'serveClose',
          service: ['home'],
          players: { ...players, OH1: [2.4, 12.4] },
          ball: { hold: 'OH1' },
          events: [
            ...rally([{ t: 1.8, by: 'OH1', kind: 'jumpserve', approach: [2.4, 9.35], to: [-2.2, 0.15, -6.5], arc: 0.6, dur: 0.75, bounce: true, mark: 'in' }]),
            mv(2.3, 'aOH1', [-2.4, -6.6], 0.35, { pose: 'dig' }),
            st(2.6, 'Jump serve', 'info', 'Takes off behind the line'),
          ],
        },
      ];
    })(),
  },
  {
    id: 'scoring', title: 'Scoring', kicker: '06 · Scoring',
    beats: [
      (() => {
        const so = sideOut();
        return {
          ...so,
          caption: 'Every rally *wins a point*',
          title: 'Rally scoring',
          body: 'Every rally ends with a point for someone, no matter who served. If the receiving team wins the rally, it scores, takes over the serve and rotates. This is called a side-out. Serving teams that keep winning rallies keep serving.',
          facts: ['Point on every rally', 'Side-out: win the rally while receiving', 'Winning the serve back = rotate'],
          camera: 'broadcast',
          score: { home: 12, away: 14, sets: [0, 0], note: 'Set 1' },
          events: [...so.events, sc(5.7, 'home'), st(5.75, 'Side-out', 'good', 'Home scores and earns the serve')],
        };
      })(),
      (() => {
        const o = offense({ hitter: 'OH1', approach: [-3.6, 0.95], target: [2.8, 0.15, -5.6] });
        return withOffense(o, {
          caption: 'Sets go to *25*, and you must win by *2*',
          title: 'Winning a set',
          body: 'A set is won by the first team to reach 25 points with at least a two-point lead. At 24-24 play continues until one team leads by two, so 26-24, 30-28 and so on are all possible. There is no cap.',
          facts: ['First to 25', 'Must lead by 2', 'No point cap'],
          camera: 'broadcast',
          score: { home: 24, away: 24, sets: [1, 1], note: 'Set 3' },
          events: [...o.events, sc(4.5, 'home'), st(4.55, 'Not yet', 'info', '25-24: need a two-point lead'), sc(7.0, 'home', true), st(7.0, 'Set', 'good', '26-24 home')],
        });
      })(),
      (() => {
        const o = offense({ hitter: 'MB1', approach: [0.4, 0.85], target: [0.6, 0.15, -3.8], setApex: 3.4, setDur: 0.45 });
        return withOffense(o, {
          caption: 'The match is *best of five* sets',
          title: 'Winning the match',
          body: 'The first team to win three sets wins the match. If it goes to a fifth set, that tie-break set is played to 15, still win by two, and teams change ends when the leading team reaches 8 points.',
          facts: ['Best of 5: first to 3 sets', 'Set 5 is played to 15', 'Teams switch ends at 8 in set 5'],
          camera: 'broadcast',
          score: { home: 14, away: 13, sets: [2, 2], note: 'Set 5' },
          events: [...o.events, sc(3.6, 'home', true), st(3.6, 'Match', 'good', 'Home wins 3-2'), ...['S', 'OH1', 'MB1', 'OPP', 'OH2', 'L'].map((id) => ps(4.0, id, 'cheer'))],
        });
      })(),
    ],
  },
  {
    id: 'contacts', title: 'Three Touches', kicker: '07 · Contacts',
    beats: [
      (() => {
        const o = offense({ hitter: 'OH1', approach: [-3.6, 0.95], target: [3.0, 0.15, -6.2] });
        return withOffense(o, {
          caption: 'Each team gets *three touches*',
          title: 'Pass, set, attack',
          body: 'A team may touch the ball up to three times before sending it over. The classic pattern is the pass (or dig) to the setter, the set to a hitter, and the attack. A team can send it over on the first or second touch too.',
          facts: ['Maximum 3 team contacts', 'Usually: pass → set → attack', 'The ball can touch any part of the body'],
          camera: 'side',
        });
      })(),
      {
        caption: 'No player can touch it *twice in a row*',
        title: 'Double contact',
        body: 'A player may not hit the ball twice in a row. There are two exceptions: after blocking, a blocker may play the ball again; and on the team\'s first contact, the ball may hit several body parts as long as it is one action.',
        facts: ['Same player, consecutive touches = fault', 'Exception: after a block', 'Exception: first contact, single action'],
        camera: 'broadcast',
        focus: ['OH2'],
        players: { ...BASE },
        ball: [-1.8, 3.4, -2.5],
        events: [
          ...rally([
            { t: 0, to: at('OH2', 0.8, 0.4), apex: 4.2, dur: 1.3 },
            { t: 1.3, by: 'OH2', kind: 'pass', to: at('OH2', 0.85, 0.3), apex: 3.6, touch: '1' },
            { t: 2.5, by: 'OH2', kind: 'pass', to: at('S', 2.45, 0.15), apex: 4.2, dur: 1.4, touch: '1 again', touchKind: 'bad' },
          ]),
          st(2.55, 'Double contact', 'fault', 'Same player touched it twice'),
        ],
      },
      {
        caption: 'A *fourth touch* is a fault',
        title: 'Four hits',
        body: 'If the team uses more than three contacts before the ball crosses the net, it is a fault called "four hits". Teams that get a poor first touch must still find a way over by the third.',
        facts: ['Contacts are counted per team', 'Block touches do not count', 'Fault: point to the opponent'],
        camera: 'broadcast',
        players: { ...BASE },
        ball: [-0.8, 3.4, -2.5],
        events: [
          ...rally([
            { t: 0, to: at('L', 0.8, 0.4), apex: 4.2, dur: 1.3 },
            { t: 1.3, by: 'L', kind: 'pass', to: at('S', 2.45, 0.15), apex: 4.4, touch: '1' },
            { t: 2.6, by: 'S', kind: 'set', to: at('OH1', 0.85, 0.3), apex: 5.0, dur: 1.3, touch: '2' },
            { t: 3.9, by: 'OH1', kind: 'pass', to: at('OH2', 0.85, 0.3), apex: 4.4, dur: 1.2, touch: '3' },
            { t: 5.1, by: 'OH2', kind: 'free', to: [0.5, 0.15, -5.0], apex: 4.8, dur: 1.6, touch: '4', touchKind: 'bad' },
          ]),
          mv(2.7, 'OH1', [-3.0, 3.8], 0.8),
          st(5.15, 'Four hits', 'fault', 'Only three team contacts allowed'),
        ],
      },
      {
        caption: 'The *block* doesn\'t count as a touch',
        title: 'Block touches are free',
        body: 'A touch by blockers is not one of the team\'s three contacts. After a block touch, the team still gets three more contacts, and the blocker may even make the first of them.',
        facts: ['Block contact = 0 touches', 'Team still has 3 contacts', 'The blocker may touch it again'],
        camera: 'broadcast',
        players: { ...DEFENSE, OPP: [3.3, 0.5], MB1: [2.4, 0.5], ...AWAY_BASE },
        ball: { hold: 'aS' },
        events: [
          ...rally([
            { t: 0.6, by: 'aS', kind: 'set', to: at('aOH1', HIT_Y, 0.4), apex: 5.4 },
            { t: 1.95, by: 'aOH1', kind: 'spike', approach: [3.6, -0.95], to: [3.1, 2.95, 0.2], arc: 0, dur: 0.14 },
            { t: 2.09, by: 'OPP', to: at('L', 0.6, 0.4), apex: 4.4, dur: 1.5, touch: 'Block = 0', touchKind: 'zero' },
            { t: 3.59, by: 'L', kind: 'dig', to: at('S', 2.45, 0.15), apex: 4.6, touch: '1' },
            { t: 5.0, by: 'S', kind: 'set', to: at('OH1', HIT_Y, 0.4), apex: 5.4, touch: '2' },
            { t: 6.3, by: 'OH1', kind: 'spike', approach: [-3.6, 0.95], to: [2.6, 0.15, -6.0], arc: 0.1, dur: 0.5, touch: '3', bounce: true, mark: 'in' },
          ]),
          ...block2(1.55, 'MB1', 'OPP'),
          mv(2.4, 'S', BASE.S, 1.3),
          mv(2.6, 'OH1', [-3.9, 3.3], 0.9),
        ],
      },
      {
        caption: 'The ball can\'t be *caught or thrown*',
        title: 'Catch / lift',
        body: 'The ball must be hit, not held. If it comes to rest in a player\'s hands or is carried and thrown, it is a "catch" or "lift" fault. Setters are judged most closely, since they touch it with their fingers on every play.',
        facts: ['Ball must rebound cleanly', 'Visibly held or thrown = fault', 'Overhand sets are judged most strictly'],
        camera: 'net',
        focus: ['S'],
        players: { ...BASE },
        ball: [-0.8, 3.4, -2.5],
        events: [
          ...rally([
            { t: 0, to: at('L', 0.8, 0.4), apex: 4.2, dur: 1.3 },
            { t: 1.3, by: 'L', kind: 'pass', to: at('S', 2.45, 0.15), apex: 4.4, touch: '1' },
            { t: 2.6, by: 'S', kind: 'catch' },
            { t: 3.5, by: 'S', kind: 'set', to: at('OH1', HIT_Y, 0.4), apex: 5.4, dur: 1.4, touch: '2' },
          ]),
          st(3.1, 'Catch', 'fault', 'The ball came to rest in the hands'),
        ],
      },
    ],
  },
  {
    id: 'net', title: 'Net & Lines', kicker: '08 · Net & boundaries',
    beats: [
      {
        caption: 'Touching the *net* is a fault',
        title: 'Net contact',
        body: 'Touching the net between the antennas while playing the ball, or in a way that interferes with play, is a fault. Here the block is good, but the blocker lands into the net, so the point goes to the other team anyway.',
        facts: ['Net touch during play = fault', 'Ball driven into the net onto a player is not a fault', 'Touching the posts or cables outside the antennas is fine'],
        camera: 'net',
        players: { ...DEFENSE, MB1: [2.9, 0.35], OPP: [4.1, 0.5], ...AWAY_BASE },
        ball: { hold: 'aS' },
        events: [
          ...rally([
            { t: 0.6, by: 'aS', kind: 'set', to: at('aOH1', HIT_Y, 0.4), apex: 5.4 },
            { t: 1.95, by: 'aOH1', kind: 'spike', approach: [3.6, -0.95], to: [3.1, 2.9, 0.15], arc: 0, dur: 0.12 },
            { t: 2.07, by: 'MB1', to: [2.3, 0.15, -2.0], arc: 0.3, dur: 0.45, bounce: true, mark: 'in' },
          ]),
          jp(1.55, 'MB1'),
          mv(2.0, 'MB1', [2.9, 0.15], 0.3),
          { type: 'net', t: 2.35, flash: true },
          st(2.4, 'Net fault', 'fault', 'Blocker touched the net'),
        ],
      },
      {
        caption: 'Cross the *center line* only if part of the foot stays on it',
        title: 'Center line',
        body: 'A player may land with a foot over the center line as long as part of that foot is still touching the line or directly above it. Landing with the whole foot in the opponent\'s court is a fault, and so is any contact that interferes with an opponent.',
        facts: ['Part of the foot on the line = legal', 'Whole foot across = fault', 'Hands or other body parts: allowed if no interference'],
        camera: 'under',
        lines: ['center'],
        players: { MB1: [1.0, 0.5], OPP: [2.2, 1.2], aMB1: [-0.4, -0.8], aOPP: [-1.6, -1.2] },
        events: [
          jp(0.6, 'MB1', 0.9, 0.75), jp(0.6, 'aMB1', 0.9, 0.7),
          mv(0.7, 'MB1', [1.0, 0.07], 0.8, { faceMove: false }),
          st(1.6, 'Legal', 'good', 'Part of the foot is still on the line'),
          mv(2.8, 'MB1', [1.0, 0.5], 0.5),
          jp(3.6, 'MB1', 0.9, 0.75), jp(3.6, 'aMB1', 0.9, 0.7),
          mv(3.7, 'MB1', [1.0, -0.42], 0.8, { faceMove: false }),
          st(4.6, 'Fault', 'fault', 'Whole foot in the opponent\'s court'),
        ],
      },
      {
        caption: 'The *line is in*, the antenna is out',
        title: 'In or out',
        body: 'A ball is in when it touches the floor of the court, including the lines. It is out when it lands completely outside the lines, touches the antennas, posts, ceiling or anything outside the court, or crosses the net outside the antennas.',
        facts: ['Touching the line = in', 'Landing fully outside the lines = out', 'Hitting the antenna = out'],
        camera: 'lines',
        lines: ['boundary'],
        players: { S: BASE.S, OPP: BASE.OPP },
        events: [0, 2.8, 5.6].flatMap((t0, i) => [
          ...rally([
            { t: t0, by: 'S', kind: 'hold' },
            { t: t0 + 0.4, by: 'S', kind: 'set', to: at('OPP', HIT_Y, 0.4), apex: 4.8, dur: 1.05, face: false },
            [
              { t: t0 + 1.45, by: 'OPP', kind: 'spike', approach: [3.6, 0.95], to: [4.42, 0.15, -6.0], arc: 0.1, dur: 0.5, bounce: true, mark: 'in' },
              { t: t0 + 1.45, by: 'OPP', kind: 'spike', approach: [3.6, 0.95], to: [5.05, 0.15, -6.9], arc: 0.1, dur: 0.55, bounce: true, mark: 'out' },
              { t: t0 + 1.45, by: 'OPP', kind: 'spike', approach: [3.6, 0.95], to: [4.5, 3.0, 0.0], arc: 0.05, dur: 0.15 },
            ][i],
            ...(i === 2 ? [{ t: t0 + 1.6, to: [5.8, 0.15, -1.2], arc: 0.6, dur: 0.6, bounce: true, mark: 'out' }] : []),
          ]),
          mv(t0 + 2.2, 'OPP', BASE.OPP, 0.5),
          [st(t0 + 2.0, 'In', 'good', 'The line is part of the court'), st(t0 + 2.05, 'Out', 'fault', 'Landed outside the sideline'), st(t0 + 1.65, 'Out', 'fault', 'The ball hit the antenna')][i],
        ]),
      },
      {
        caption: 'The ball must cross *inside the antennas*',
        title: 'Crossing space',
        body: 'Every ball sent to the opponent must cross the net inside the crossing space: above the net, between the antennas and their imaginary extension up to the ceiling. Crossing outside the antenna is a fault, even if the ball lands in.',
        facts: ['Cross between the antennas', 'Outside the antenna = fault, even if it lands in', 'A teammate may chase it back from outside'],
        camera: { pos: [-11, 4.5, 6.5], target: [-3.2, 2.0, -0.5] },
        crossing: true,
        players: { ...BASE },
        ball: [-0.8, 3.4, -2.5],
        events: [
          ...rally([
            { t: 0, to: at('L', 0.8, 0.4), apex: 4.2, dur: 1.3 },
            { t: 1.3, by: 'L', kind: 'pass', to: at('S', 2.45, 0.15), apex: 4.4, touch: '1' },
            { t: 2.6, by: 'S', kind: 'set', to: at('OH1', HIT_Y, 0.4), apex: 5.6, dur: 1.5, touch: '2' },
            { t: 4.1, by: 'OH1', kind: 'spike', approach: [-5.05, 1.0], to: [-3.6, 0.15, -6.0], arc: 0.1, dur: 0.5, touch: '3', bounce: true, mark: 'out' },
          ]),
          st(4.35, 'Fault', 'fault', 'Crossed outside the antenna'),
        ],
      },
    ],
  },
  {
    id: 'backrow', title: 'Back-Row Attack', kicker: '09 · Back-row attack',
    beats: [
      (() => {
        const o = offense({ hitter: 'OH2', approach: [0.3, 3.65], target: [-1.0, 0.15, -6.5], setApex: 5.0, setDur: 1.2 });
        return {
          players: { ...BASE, OH2: [0.2, 6.6], L: [-2.9, 6.5] },
          ball: o.ball,
          caption: 'Back-row players must jump *behind the attack line*',
          title: 'Back-row attack',
          body: 'A back-row player may attack a ball above the net only if they take off from behind the attack line. They may drift forward and land in the front zone after hitting. Here the back-row outside hits a "pipe" from the middle.',
          facts: ['Take-off behind the 3 m line', 'Landing in front of it is fine', 'Below the net height: no restriction'],
          camera: 'side',
          lines: ['attack'],
          zones: { home: [2, 3, 4], color: 'red' },
          events: [...o.events, mv(o.hitT - 0.45, 'OH2', [0.3, 2.75], 0.9, { faceMove: false }), mv(1.9, 'MB1', [0.6, 0.85], 0.6), jp(2.3, 'MB1', 0.85, 0.75, 'spikeLoad'), st(o.hitT + 0.1, 'Legal', 'good', 'Took off behind the attack line')],
        };
      })(),
      (() => {
        const o = offense({ hitter: 'OH2', approach: [0.3, 2.2], target: [-1.0, 0.15, -6.5], setApex: 5.0, setDur: 1.2 });
        return {
          players: { ...BASE, OH2: [0.2, 6.6], L: [-2.9, 6.5] },
          ball: o.ball,
          caption: 'Taking off *inside the 3 m line* is a fault',
          title: 'Illegal back-row attack',
          body: 'If a back-row player takes off on or in front of the attack line and hits a ball that is completely above the top of the net, it is a fault once the ball crosses the net or is touched by a blocker.',
          facts: ['Take-off on or over the line + ball above the net = fault', 'Fault only once the attack is completed', 'Front-row players have no such limit'],
          camera: 'side',
          lines: ['attack'],
          zones: { home: [2, 3, 4], color: 'red' },
          events: [...o.events, st(o.hitT + 0.1, 'Back-row attack', 'fault', 'Took off inside the front zone')],
        };
      })(),
      (() => {
        const ev = rally([
          { t: 0, to: at('S', 0.6, 0.4), apex: 4.2, dur: 1.3 },
          { t: 1.3, by: 'S', kind: 'dig', to: at('L', 2.45, 0.15), apex: 4.4, touch: '1' },
          { t: 2.6, by: 'L', kind: 'set', to: at('OH1', HIT_Y, 0.4), apex: 5.2, touch: '2' },
          { t: 3.95, by: 'OH1', kind: 'spike', approach: [-3.6, 0.95], to: [2.8, 0.15, -5.8], arc: 0.1, dur: 0.5, touch: '3', bounce: true },
        ]);
        return {
          players: { ...BASE, S: [3.4, 6.4], L: [0.4, 6.2] },
          ball: [-0.8, 3.4, -2.5],
          caption: 'An overhand *libero* set from the front zone can\'t be attacked above the net',
          title: 'Libero setting',
          body: 'When the setter digs the first ball, the libero often sets. If the libero sets with fingers (overhand) while in the front zone, the attacker may not hit that ball while it is completely above the net. From behind the attack line, any attack is fine.',
          facts: ['Libero overhand set in front zone → no attack above the net', 'Libero set from behind the line → attack freely', 'Underhand (bump) sets are always fine'],
          camera: 'broadcast',
          focus: ['L', 'OH1'],
          zones: { home: [2, 3, 4], color: 'yellow' },
          lines: ['attack'],
          events: [...ev, mv(0.4, 'L', [0.6, 1.5], 1.0), st(4.05, 'Fault', 'fault', 'Attack on a libero front-zone set')],
        };
      })(),
    ],
  },
  {
    id: 'blocking', title: 'Blocking', kicker: '10 · Blocking',
    beats: [
      {
        caption: 'Only *front-row* players may block',
        title: 'The block',
        body: 'A block is any attempt by front-row players to stop the opponent\'s attack close to the net, reaching higher than the top of the net. Two or three blockers can jump together. Blockers may reach over the net, as long as they do not touch the ball before the opponent attacks it.',
        facts: ['Front-row players only', 'Reach over the net after the attack hit', 'A block touch is not a team contact'],
        camera: 'net',
        zones: { home: [2, 3, 4], color: 'green' },
        players: { ...DEFENSE, MB1: [0.2, 0.5], OPP: [3.4, 0.5], ...AWAY_BASE },
        ball: { hold: 'aS' },
        events: [
          ...rally([
            { t: 0.6, by: 'aS', kind: 'set', to: at('aOH1', HIT_Y, 0.4), apex: 5.4 },
            { t: 1.95, by: 'aOH1', kind: 'spike', approach: [3.6, -0.95], to: [3.05, 2.95, 0.22], arc: 0, dur: 0.12 },
            { t: 2.07, by: 'OPP', to: [2.5, 0.15, -1.8], arc: 0.4, dur: 0.45, bounce: true, mark: 'in', touch: 'Stuff', touchKind: 'zero' },
          ]),
          mv(0.7, 'MB1', [2.45, 0.5], 0.75),
          ...block2(1.55, 'MB1', 'OPP'),
          st(2.5, 'Stuff block', 'good', 'Point to the blocking team'),
        ],
      },
      {
        caption: 'You can\'t *block the serve*',
        title: 'Blocking a serve',
        body: 'Blocking or attacking the opponent\'s serve while the ball is completely above the net is a fault. The receiving team has to let the serve cross and play it as one of its three contacts.',
        facts: ['Blocking a serve = fault', 'Attacking a serve above the net = fault', 'Let it cross and pass it'],
        camera: 'net',
        players: { ...RECEIVE, MB1: [0.7, 0.45], ...AWAY_SERVING },
        ball: { hold: 'aOH2' },
        events: [
          ...rally([
            { t: 1.0, by: 'aOH2', kind: 'serve', to: [0.75, 2.95, 0.22], apex: 3.4, dur: 1.25 },
            { t: 2.25, by: 'MB1', to: [0.3, 0.15, -2.6], arc: 0.4, dur: 0.5, bounce: true },
          ]),
          jp(1.85, 'MB1'),
          st(2.3, 'Fault', 'fault', 'Blocked the serve'),
        ],
      },
      {
        caption: 'A *back-row* player can\'t join the block',
        title: 'Illegal block',
        body: 'Back-row players and the libero may not complete a block. Here the setter, who is in the back row, runs up to the net and blocks. If the ball touches them, the block is illegal and the point goes to the attacking team.',
        facts: ['Back-row block = fault once the ball is touched', 'Libero may never block', 'They can still dig the ball near the net'],
        camera: 'net',
        focus: ['S'],
        players: { ...DEFENSE, ...AWAY_BASE },
        ball: { hold: 'aS' },
        events: [
          mv(0.3, 'S', [3.25, 0.45], 1.1), mv(0.3, 'OPP', [4.3, 0.6], 0.6), mv(0.3, 'MB1', [1.9, 0.5], 0.6),
          ...rally([
            { t: 0.9, by: 'aS', kind: 'set', to: at('aOH1', HIT_Y, 0.4), apex: 5.4 },
            { t: 2.25, by: 'aOH1', kind: 'spike', approach: [3.4, -0.95], to: [3.2, 2.9, 0.22], arc: 0, dur: 0.12 },
            { t: 2.37, by: 'S', to: [2.7, 0.15, -1.6], arc: 0.4, dur: 0.45, bounce: true },
          ]),
          jp(1.85, 'S'),
          st(2.45, 'Illegal block', 'fault', 'The setter is in the back row'),
        ],
      },
    ],
  },
  {
    id: 'offense', title: 'Plays: Offense', kicker: '11 · Offense plays',
    beats: [
      (() => {
        const so = sideOut();
        return {
          ...so,
          caption: 'Serve receive: *pass, set, kill*',
          title: 'Serve receive to side-out',
          body: 'The libero and both outsides form the passing line. The setter hides at the back right and sprints to the target as the serve is hit. The middle runs a quick as a decoy, pulling the middle blocker, and the outside hits a high ball cross-court.',
          facts: ['Three-passer serve receive', 'Middle decoys a quick', 'Outside attacks cross-court'],
          camera: 'broadcast',
          events: [...so.events, st(5.75, 'Side-out', 'good')],
        };
      })(),
      (() => {
        const o = offense({
          hitter: 'MB1', approach: [0.4, 0.85], target: [0.6, 0.15, -3.8], setApex: 3.4, setDur: 0.45,
          extra: [mv(2.6, 'aMB1', [-0.4, -0.5], 0.6), jp(3.05, 'aMB1')],
        });
        return withOffense(o, {
          players: { ...BASE, ...AWAY_DEFENSE },
          caption: 'The *quick attack* beats the block',
          title: 'Quick (1 ball)',
          body: 'The middle jumps right in front of the setter before the set is even made. The setter pushes a short, low ball into the hitter\'s hand. The opposing middle has to jump with the hitter, not the set, or they are too late.',
          facts: ['Hitter is in the air as the setter touches the ball', 'Set peaks about 1 m above the net', 'Forces the opposing middle to commit'],
          camera: 'side',
          events: [...o.events, st(o.hitT + 0.55, 'Kill', 'good')],
        });
      })(),
      (() => {
        const o = offense({ hitter: 'MB1', approach: [3.3, 0.9], target: [-1.5, 0.15, -5.0], setApex: 3.5, setDur: 0.55, extra: [mv(1.0, 'MB1', [1.8, 2.6], 0.9)] });
        return withOffense(o, {
          players: { ...BASE, ...AWAY_DEFENSE },
          caption: 'The *slide*: the middle runs behind the setter',
          title: 'Slide',
          body: 'Instead of jumping in front of the setter, the middle runs along the net behind the setter and takes off from one foot, like a basketball layup. The quick, low back set and the moving take-off make the slide very hard to block.',
          facts: ['One-foot take-off', 'Runs behind the setter toward zone 2', 'Fast, low back set'],
          camera: 'broadcast',
          events: [...o.events, st(o.hitT + 0.55, 'Kill', 'good')],
        });
      })(),
      (() => {
        const o = offense({ hitter: 'OH2', approach: [0.3, 3.65], target: [-1.0, 0.15, -6.5], setApex: 5.0, setDur: 1.2 });
        return {
          players: { ...BASE, OH2: [0.2, 6.6], L: [-2.9, 6.5], ...AWAY_DEFENSE },
          ball: o.ball,
          caption: 'The *pipe*: a back-row attack from the middle',
          title: 'Pipe',
          body: 'While the middle fakes a quick in front of the setter, the back-row outside attacks from behind the attack line in the middle of the court. The block is split between the decoy and the pipe, which often leaves a hole in the middle.',
          facts: ['Back-row attack from zone 6', 'Paired with a middle decoy', 'Creates a 4-hitter offense'],
          camera: 'broadcast',
          lines: ['attack'],
          events: [...o.events, mv(o.hitT - 0.45, 'OH2', [0.3, 2.75], 0.9, { faceMove: false }), mv(1.9, 'MB1', [0.6, 0.85], 0.6), jp(2.3, 'MB1', 0.85, 0.75, 'spikeLoad'), mv(2.4, 'aMB1', [0.2, -0.5], 0.5), jp(2.55, 'aMB1'), st(o.hitT + 0.55, 'Kill', 'good')],
        };
      })(),
      {
        caption: 'The *setter dump*: attack on the second touch',
        title: 'Setter dump',
        body: 'A front-row setter can attack the second ball instead of setting it, usually a soft push with the left hand into an open spot right behind the block. It works because blockers are watching the hitters.',
        facts: ['Only legal when the setter is front row', 'Usually a left-handed tip', 'Best used when the blockers commit to a hitter'],
        camera: 'net',
        players: { ...BASE, ...AWAY_DEFENSE },
        ball: [-0.8, 3.4, -2.5],
        focus: ['S'],
        events: [
          ...rally([
            { t: 0, to: at('L', 0.8, 0.4), apex: 4.2, dur: 1.3 },
            { t: 1.3, by: 'L', kind: 'pass', to: at('S', 2.9, 0.15), apex: 4.6, touch: '1' },
            { t: 2.6, by: 'S', to: [-1.2, 0.15, -1.8], arc: 0.7, dur: 0.75, touch: '2', bounce: true, mark: 'in' },
          ]),
          jp(2.2, 'S', 0.8, 0.6, 'set'), ps(2.55, 'S', 'tip'),
          mv(1.6, 'MB1', [0.6, 0.85], 0.6), jp(2.1, 'MB1', 0.85, 0.75, 'spikeLoad'),
          mv(2.0, 'aMB1', [0.0, -0.5], 0.4), jp(2.15, 'aMB1'),
          st(3.4, 'Dump', 'good', 'Setter scores on the second touch'),
        ],
      },
      (() => {
        const o = offense({ hitter: 'OH1', approach: [-3.6, 0.95], target: [-2.6, 0.15, -2.6], kind: 'tip', extra: [] });
        return withOffense(o, {
          players: { ...BASE, ...AWAY_DEFENSE, aMB1: [-2.9, -0.5], aOPP: [-3.9, -0.5] },
          caption: 'The *tip* drops in behind the block',
          title: 'Tip / roll shot',
          body: 'When a big block is waiting, the hitter can fake a full swing and softly tip or roll the ball over the blockers\' hands into the empty space behind them. Tipping with open fingers is legal as long as the ball is not caught or thrown.',
          facts: ['Soft touch with the fingertips', 'Targets the gap behind the block', 'Must not be caught or thrown'],
          camera: 'broadcast',
          events: [...o.events, ...block2(o.hitT - 0.35, 'aMB1', 'aOPP'), mv(o.hitT + 0.2, 'aS', [-2.9, -3.8], 0.6, { pose: 'dig' }), st(o.hitT + 1.0, 'Tip kill', 'good')],
        });
      })(),
    ],
  },
  {
    id: 'defense', title: 'Plays: Defense', kicker: '12 · Defense plays',
    beats: [
      {
        caption: '*Dig*, set, and hit back in *transition*',
        title: 'Dig and transition',
        body: 'Two front-row players block the line while the back row reads the hitter. The left-back digs the cross-court attack up to the target, the setter runs in from the back row, and the outside, who has pulled off the net, attacks in transition.',
        facts: ['Block takes away one angle', 'Defenders dig the open angle', 'Transition: from defense straight into attack'],
        camera: 'broadcast',
        players: { ...DEFENSE, MB1: [1.5, 0.5], ...AWAY_BASE },
        ball: { hold: 'aS' },
        events: [
          ...rally([
            { t: 0.6, by: 'aS', kind: 'set', to: at('aOH1', HIT_Y, 0.4), apex: 5.4 },
            { t: 1.95, by: 'aOH1', kind: 'spike', approach: [3.6, -0.95], to: at('OH2', 0.5, 0.45), arc: 0.1 },
            { t: 2.5, by: 'OH2', kind: 'dig', to: at('S', 2.45, 0.15), apex: 4.8, touch: '1' },
            { t: 4.0, by: 'S', kind: 'set', to: at('OH1', HIT_Y, 0.4), apex: 5.4, touch: '2' },
            { t: 5.3, by: 'OH1', kind: 'spike', approach: [-3.6, 0.95], to: [3.0, 0.15, -5.8], arc: 0.1, dur: 0.5, touch: '3', bounce: true, mark: 'in' },
          ]),
          ...block2(1.5, 'MB1', 'OPP'),
          mv(2.2, 'S', BASE.S, 1.2),
          mv(2.4, 'OH1', [-3.9, 3.4], 0.8),
          st(5.85, 'Transition kill', 'good'),
        ],
      },
      {
        caption: '*Free ball*: an easy gift',
        title: 'Free ball',
        body: 'When the opponent can only send an easy, high ball over, the team calls "free!". Blockers drop off the net into their attack approach, the libero takes the pass, and the setter has every option, here a quick to the middle.',
        facts: ['Shout "free!" so everyone transitions', 'Blockers leave the net to approach', 'Perfect pass → fast offense'],
        camera: 'broadcast',
        players: { ...DEFENSE, ...AWAY_BASE, aOH2: [2.6, -6.2] },
        ball: { hold: 'aOH2' },
        events: [
          st(0.4, 'Free!', 'info', 'Easy ball coming over'),
          ...moveAll(0.5, { MB1: [0.1, 2.7], OPP: [3.9, 3.2], OH1: [-3.9, 3.3], OH2: [-2.8, 6.3], L: [0.3, 6.9] }, 1.0),
          mv(0.6, 'S', BASE.S, 1.3),
          ...rally([
            { t: 0.9, by: 'aOH2', kind: 'free', to: at('L', 0.8, 0.4), apex: 5.2, dur: 2.0 },
            { t: 2.9, by: 'L', kind: 'pass', to: at('S', 2.45, 0.15), apex: 4.4, touch: '1' },
            { t: 4.2, by: 'S', kind: 'set', to: at('MB1', HIT_Y, 0.35), apex: 3.4, touch: '2' },
            { t: 4.65, by: 'MB1', kind: 'spike', approach: [0.4, 0.85], to: [0.8, 0.15, -3.6], arc: 0.1, dur: 0.45, touch: '3', bounce: true, mark: 'in' },
          ]),
          st(5.2, 'Kill', 'good'),
        ],
      },
      {
        caption: '*Cover* your hitter when the block is up',
        title: 'Attack coverage',
        body: 'When a teammate attacks into a big block, everyone else crouches low in a ring around the hitter to catch the ball if it rebounds off the block. A covered block is a second chance: dig it, set it again, attack again.',
        facts: ['Low, close ring around the hitter', 'Blocked ball = a fresh three touches', 'Re-attack, often to another hitter'],
        camera: 'broadcast',
        players: { ...BASE, ...AWAY_DEFENSE, aOPP: [-4.0, -0.45], aMB1: [-3.1, -0.45] },
        ball: [-0.8, 3.4, -2.5],
        events: [
          ...rally([
            { t: 0, to: at('L', 0.8, 0.4), apex: 4.2, dur: 1.3 },
            { t: 1.3, by: 'L', kind: 'pass', to: at('S', 2.45, 0.15), apex: 4.4, touch: '1' },
            { t: 2.6, by: 'S', kind: 'set', to: at('OH1', HIT_Y, 0.4), apex: 5.6, touch: '2' },
            { t: 3.95, by: 'OH1', kind: 'spike', approach: [-3.6, 0.95], to: [-3.5, 2.95, -0.18], arc: 0, dur: 0.1, touch: '3' },
            { t: 4.05, by: 'aOPP', to: at('L', 0.6, 0.4), apex: 3.6, dur: 1.0, touch: 'Blocked', touchKind: 'zero' },
            { t: 5.05, by: 'L', kind: 'dig', to: at('S', 2.45, 0.15), apex: 4.4, dur: 1.4, touch: '1' },
            { t: 6.45, by: 'S', kind: 'set', to: at('OPP', HIT_Y, 0.4), apex: 5.0, touch: '2' },
            { t: 7.6, by: 'OPP', kind: 'spike', approach: [3.6, 0.95], to: [-2.0, 0.15, -6.0], arc: 0.1, dur: 0.5, touch: '3', bounce: true, mark: 'in' },
          ]),
          mv(2.8, 'L', [-2.5, 2.4], 1.0, { pose: 'ready' }), mv(2.9, 'OH2', [-3.3, 4.4], 1.0), mv(2.9, 'MB1', [-1.7, 1.7], 0.9),
          mv(3.0, 'S', [-1.0, 1.4], 0.8), mv(4.3, 'S', BASE.S, 0.8),
          ...block2(3.6, 'aOPP', 'aMB1'),
          st(8.15, 'Point', 'good', 'Covered, reset, and scored'),
        ],
      },
    ],
  },
];
