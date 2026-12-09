import { defineConfig } from 'vite';

// `aws amplifygen3 local run` and every Amplify deployment set these two for the dev server
// and the build. Both are safe in browser code: the publishable key only grants `anon`
// (or the signed-in coach), and row level security on each table protects the data.
export default defineConfig({
  define: {
    'import.meta.env.AMPLIFY_BACKEND_URL': JSON.stringify(process.env.AMPLIFY_BACKEND_URL ?? ''),
    'import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY': JSON.stringify(process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? ''),
  },
  build: {
    chunkSizeWarningLimit: 900, // three.js plus postprocessing is ~630 kB before gzip
  },
});
