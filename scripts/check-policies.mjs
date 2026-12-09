// Checks the `plays` table's row level security through the Data API, the way the app uses it:
// as the owner, as a second coach, and signed out. Run against the local stack:
//
//   aws amplifygen3 local run          (in another terminal)
//   npm run check:policies
//
// It signs up two throwaway coaches (random @volleyvis.test addresses) and deletes the plays it
// creates. AMPLIFY_BACKEND_URL / AMPLIFY_BACKEND_PUBLISHABLE_KEY point it at another backend.
import { createClient } from '@aws-amplifygen3/backend-client-js';

const url = process.env.AMPLIFY_BACKEND_URL || 'http://localhost:3001';
const key = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY || 'hpk_v1.local';
const run = Math.random().toString(36).slice(2, 8);
const beat = { caption: 'Policy check', title: 'Policy check', players: { S: [1, 0.9] }, events: [] };

let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `  (${detail})`}`);
  if (!ok) failures += 1;
}

async function coach(label) {
  const client = createClient(url, key);
  const email = `policy-${label}-${run}@volleyvis.test`;
  const { data, error } = await client.auth.signUp.email({ email, password: `Check-${run}-${label}-pw`, name: `Policy ${label}` });
  if (error) throw new Error(`sign-up for ${label} failed: ${error.code || error.message}`);
  return { client, id: data.user.id };
}

const a = await coach('a');
const b = await coach('b');
const anon = createClient(url, key);

// Owner writes
const shared = await a.client.from('plays').insert({ title: 'Shared play', beat, is_shared: true }).select('id, owner_id').single();
check('owner can create a shared play', !shared.error && shared.data.owner_id === a.id, shared.error?.message);
const priv = await a.client.from('plays').insert({ title: 'Private play', beat }).select('id').single();
check('owner can create a private play', !priv.error, priv.error?.message);
const sharedId = shared.data?.id;
const privId = priv.data?.id;

const mine = await a.client.from('plays').select('id').eq('owner_id', a.id);
check('owner lists both of their plays', mine.data?.length === 2, JSON.stringify(mine.error || mine.data));

// Second coach
const bShared = await b.client.from('plays').select('id').eq('id', sharedId);
check('another coach can read a shared play', bShared.data?.length === 1, bShared.error?.message);
const bPriv = await b.client.from('plays').select('id').eq('id', privId);
check('another coach cannot read a private play', bPriv.data?.length === 0, bPriv.error?.message);
const bUpdate = await b.client.from('plays').update({ title: 'hijacked' }).eq('id', sharedId).select('id');
check('another coach cannot edit a shared play', bUpdate.data?.length === 0 || !!bUpdate.error);
const bDelete = await b.client.from('plays').delete().eq('id', sharedId).select('id');
check('another coach cannot delete a shared play', bDelete.data?.length === 0 || !!bDelete.error);
const bForge = await b.client.from('plays').insert({ title: 'forged', beat, owner_id: a.id }).select('id');
check('a coach cannot create a play owned by someone else', !!bForge.error, 'insert succeeded');

// Signed out
const anonShared = await anon.from('plays').select('id, title').eq('id', sharedId);
check('signed out: can read a shared play by link', anonShared.data?.length === 1, anonShared.error?.message);
const anonPriv = await anon.from('plays').select('id').eq('id', privId);
check('signed out: cannot read a private play', anonPriv.data?.length === 0, anonPriv.error?.message);
const anonInsert = await anon.from('plays').insert({ title: 'anon', beat }).select('id');
check('signed out: cannot create a play', !!anonInsert.error, 'insert succeeded');

// Constraints
const big = await a.client.from('plays').insert({ title: 'Too big', beat: { caption: 'x'.repeat(70000) } }).select('id');
check('a play over 64 KB is refused', !!big.error, 'insert succeeded');
const notObject = await a.client.from('plays').insert({ title: 'Array', beat: [1, 2] }).select('id');
check('a play that is not a JSON object is refused', !!notObject.error, 'insert succeeded');

// Clean up the rows this run made; the throwaway users stay in the local stack.
const del = await a.client.from('plays').delete().in('id', [sharedId, privId].filter(Boolean)).select('id');
check('owner can delete their plays', del.data?.length === 2, del.error?.message);

console.log(failures ? `\n${failures} check(s) failed` : '\nAll policy checks passed');
process.exit(failures ? 1 : 0);
