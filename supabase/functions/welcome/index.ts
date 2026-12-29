// Runs the welcome message on Supabase Edge Functions. Everything else is in server.js and message.js, which also run in the tests.
// MAIL_USER and MAIL_PASSWORD are secrets of the project (Edge Functions > Secrets). They never appear in the code or in a log.
import nodemailer from 'npm:nodemailer@11.4.1';
import { handler } from './server.js';
const env = (name: string) => Deno.env.get(name) ?? '', keys = JSON.parse(env('SUPABASE_PUBLISHABLE_KEYS') || '{}'), user = env('MAIL_USER');
const post = nodemailer.createTransport({ host: env('MAIL_HOST') || 'smtp.gmail.com', port: 465, secure: true, auth: { user, pass: env('MAIL_PASSWORD') }, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000 });
Deno.serve(handler({
  url: env('SUPABASE_URL'), key: keys.default ?? env('SUPABASE_ANON_KEY'), site: 'https://yns-jns.github.io/mission-tracker/',
  send: user && env('MAIL_PASSWORD') ? message => post.sendMail({ from: { name: 'Mission Tracker', address: user }, ...message }) : null,
}));
