# VolleyVis Playbook

A 3D volleyball playbook in the browser. Players learn the rules, rotations and plays on an animated court, and coaches save plays and send their team a link that opens the play on any phone.

Built for the [AWS Amplify Your Ideas](https://builder.aws.com/build/hackathons/f6996585-e410-3e91-911c-cffaf779e7ae/amplify-your-ideas) competition (#AWSAmplifyCompetition), category **#daily-life-enhancement**.

| | |
|---|---|
| Live app | _added after the first deploy_ |
| Demo video | _added when published_ |
| Article | _added when published_ |

## The problem

Rotations are the part of volleyball that new players find hardest. A volunteer rec or youth coach usually explains them with a whiteboard and magnets, and the explanation stays on the whiteboard. Overlap faults, where the libero goes, how a quick set beats the block: these are movements, and a static diagram doesn't show movement.

VolleyVis Playbook shows them as movement. Six players walk to their spots, the ball flies along its real arc, and the faults stamp onto the court as they happen. A coach can save any of those plays and send the link to the team group chat before practice.

## What it does

- **12 lessons, 46 animated steps** covering the court, positions, all six rotations, overlap, serving, scoring, the three touches, net and line faults, back-row attacks, blocking, and offensive and defensive plays (FIVB indoor rules).
- **Coach accounts.** Sign up with an email and password.
- **Saved plays.** Save the step on court, or a play someone shared with you, to *My plays*.
- **Share links.** Mark a play as shared and copy its link. Anyone with the link can watch it, signed in or not; private plays stay private.
- **Works on a phone.** Orbit, zoom, tap a player for their role, slow motion, five camera angles.

## How it's built

```mermaid
flowchart LR
  B[Browser: Vite + three.js] -- static site --> H[Amplify Gen 3 hosting]
  B -- "sign-in (/auth)" --> BE[Amplify Gen 3 backend]
  B -- "plays (/rest, Data API)" --> BE
  BE --> PG[(Managed Postgres<br/>row level security)]
```

- **Frontend:** plain ES modules and [three.js](https://threejs.org), built with Vite. No UI framework.
- **Hosting:** AWS Amplify Gen 3 (`aws amplifygen3`), on the free Basic plan.
- **Backend:** Amplify Gen 3's managed Postgres, email/password sign-in and its PostgREST-compatible Data API, called from the browser with `@aws-amplifygen3/backend-client-js`.
- **Access rules live in the database.** Each coach reads and writes only their own plays; a shared play can be read by anyone. Postgres row level security enforces this, so the browser holds only the publishable key. See [`migrations/`](migrations).

A lesson step and a saved play are the same thing: a JSON "beat" with a starting formation and a timeline of events (moves, jumps, ball flights, highlights). The `Director` in [`src/director.js`](src/director.js) plays either one, so every lesson can become a saved play without conversion.

### Built with the AWS Agent Toolkit

The Amplify app was set up with the `aws-amplify` skill from the [Agent Toolkit for AWS](https://github.com/aws/agent-toolkit-for-aws), installed into Claude Code:

```bash
aws agent-toolkit add-skill --skill-name aws-amplify --agent claude-code
```

The skill picked Gen 3 for a new app and drove the setup (`local init --type fullstack`, `local migration create`, `local run`). The migrations' grants and row level security policies follow its templates, and the policy tests follow its advice to test as the owner, a second user and signed out.

### What existed before the competition

The 3D lesson engine (court, players, ball physics and the 12 lessons) was written in October 2026 as a personal project and never published. Everything that makes it an app was built during the competition: the Amplify project, sign-in, the `plays` table and its policies, saved plays, share links, input validation and the policy tests.

## Run it locally

You need:

- Node.js 22.12 or later
- Docker (the local backend runs in a container)
- AWS CLI 2.35 or later, which includes `aws amplifygen3`. No AWS account is needed to run locally.

```bash
git clone <this repo>
cd volleyball-aws-project
npm ci
aws amplifygen3 local run
```

`local run` starts Postgres, sign-in and the Data API in Docker, applies the migrations, then starts the Vite dev server at http://localhost:5173 with the backend's URL and key set. Any auth email the local backend sends lands in Mailpit at http://localhost:8025 instead of a real inbox.

`npm run dev` on its own also works: the lessons play, and the *Sign in* panel says saved plays need the backend.

### Check the access rules

With `local run` going, in another terminal:

```bash
npm run check:policies
```

[`scripts/check-policies.mjs`](scripts/check-policies.mjs) signs up two throwaway coaches and checks 14 rules through the Data API, as the owner, as another coach and signed out: who can read, edit, delete and create plays, that nobody can create a play in someone else's name, and that oversized or malformed plays are refused.

## Deploy

```bash
aws amplifygen3 deploy                # preview environment
aws amplifygen3 deploy -e production  # production
```

`deploy` builds the site on Amplify (`npm ci`, `npm run build`, publishing `dist/`), creates the backend on the first run, and applies any new migrations. Amplify injects `AMPLIFY_BACKEND_URL` and `AMPLIFY_BACKEND_PUBLISHABLE_KEY` into the build; [`vite.config.js`](vite.config.js) inlines them for the browser.

## Project layout

| Path | What it is |
|---|---|
| `src/lessons.js` | All lesson content: captions, rule text, formations and timelines |
| `src/director.js` | Plays a beat: sets the formation, then fires timeline events |
| `src/court.js`, `src/player.js`, `src/ball.js` | The court, the jointed player figures, ball flights |
| `src/main.js`, `src/ui.js` | Page UI, routing (`#rotation/3`, `#play/<id>`), camera, render loop |
| `src/account.js` | Sign-in and the *My plays* drawer |
| `src/plays.js` | Reads and writes plays; validates a play before it runs |
| `src/backend.js` | The Amplify backend client |
| `migrations/` | Database schema, grants and row level security |
| `scripts/check-policies.mjs` | Access-rule tests |
| `amplify.jsonc` | Amplify app config: build, backend and sign-in settings |

## Controls

- Drag to orbit, scroll to zoom, click a player for their role card
- `←` / `→` step through, `R` replay, `Space` autoplay, `S` slow motion, `L` labels
- `1`–`5` camera: broadcast, side, top, net, far end
- Links: `#rotation/7` opens the rotation lesson at step 7; `#play/<id>` opens a saved play

Rules follow FIVB indoor rules; some leagues (NCAA, high school) differ, for example on whether the libero may serve.

## License

[MIT](LICENSE)
