// Runs the pilot server on Supabase Edge Functions. Everything is in server.js, which also runs in the tests.
// The platform gives these values itself. Both are public: the rights come only from the token of each request.
import { handler } from './server.js';
const keys = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') ?? '{}');
Deno.serve(handler({ url: Deno.env.get('SUPABASE_URL'), key: keys.default ?? Deno.env.get('SUPABASE_ANON_KEY') }));
