import { createClient } from '@aws-amplifygen3/backend-client-js';

const url = import.meta.env.AMPLIFY_BACKEND_URL;
const key = import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;

// Null when the page runs without a backend (a plain `npm run dev`): the 3D lessons still
// work, and the account panel says sign-in is unavailable.
export const backend = url && key ? createClient(url, key) : null;
