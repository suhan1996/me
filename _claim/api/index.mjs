import { handle } from '../src/app.mjs';
import { createDatabase } from '../src/neon-db.mjs';
import { neonAuth } from '../src/neon-auth.mjs';

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (!url.hostname.endsWith('.nyu.sh')) {
      return Response.redirect('https://claim.nyu.sh/', 302);
    }
    const env = createDatabase(process.env.DATABASE_URL);
    return handle(request, env, neonAuth(process.env.NEON_AUTH_BASE_URL));
  },
};
