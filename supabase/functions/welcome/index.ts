// Runs the welcome message on Supabase Edge Functions. Everything else is in the .js files, which also run in the tests.
// MAIL_USER and MAIL_PASSWORD are secrets of the project (Edge Functions > Secrets). They never appear in the code or in a log.
import nodemailer from 'npm:nodemailer@11.4.1';
import { handler } from './server.js';
import { settings } from './settings.js';
const env = (name: string) => Deno.env.get(name) ?? '', keys = JSON.parse(env('SUPABASE_PUBLISHABLE_KEYS') || '{}'), mail = settings({ user: env('MAIL_USER'), password: env('MAIL_PASSWORD'), host: env('MAIL_HOST') });
const post = nodemailer.createTransport({ host: mail.host, port: 465, secure: true, auth: { user: mail.user, pass: mail.pass }, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000 });
Deno.serve(handler({
  url: env('SUPABASE_URL'), key: keys.default ?? env('SUPABASE_ANON_KEY'), site: 'https://yns-jns.github.io/mission-tracker/',
  problem: mail.problem, send: message => post.sendMail({ from: { name: 'Mission Tracker', address: mail.user }, ...message }),
}));
