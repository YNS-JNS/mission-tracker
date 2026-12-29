// This repository is meant to be public. The check fails when a tracked file, or any past commit, holds something private.
// Usage: npm run check            the files and the whole history
//        npm run check -- --files the files only
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { PAGES, check, sources } from './configure.mjs';
const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 28 });
const SKIP = /^(site\/vendor\/|package-lock\.json$)/, BINARY = /\.woff2$/;
const ALLOWED = /^(\.gitignore|LICENSE|README\.md|SECURITY\.md|package(-lock)?\.json|\.github\/workflows\/[\w-]+\.yml|docs\/[\w-]+\.md|scripts\/[\w-]+\.mjs|tests\/([\w-]+\.test|helpers\/[\w-]+)\.mjs|supabase\/migrations\/\d{14}_\w+\.sql|private-repo\/(README\.md|\.github\/workflows\/(backup|restore)\.yml)|supabase\/functions\/(pilot\/(index\.ts|server\.js)|welcome\/(index\.ts|server\.js|message\.js|settings\.js))|site\/((index|autoriser)\.html|icon\.svg)|site\/(css|js)\/[\w-]+\.(css|js)|site\/js\/package\.json|site\/fonts\/(OFL\.txt|[\w-]+\.woff2)|site\/vendor\/(jspdf\.umd\.min\.js|supabase\.js|supabase-LICENSE\.txt)|site\/demo\/project\.json)$/;
const RULES = [
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['access token', /\b(gh[pousr]_\w{30,}|github_pat_\w{30,}|sbp_\w{30,}|sb_secret_\w{10,}|sk-[\w-]{20,}|AKIA[0-9A-Z]{16}|AIza[\w-]{30,}|xox[abpr]-[\w-]{10,}|eyJ[\w-]{15,}\.eyJ[\w-]{15,}\.[\w-]{10,})/],
  ['password in an address', /\b[a-z]+:\/\/[^\s/:@'"]+:[^\s/@'"]+@/],
  ['e-mail address', /\b[\w.+-]+@(?!example\.)(?!users\.noreply\.github\.com)[\w-]+(\.[\w-]+)*\.[a-z]{2,}\b/i],
  ['phone number', /(?<![\w.])\+\d{10,14}\b/],
  ['path of a personal computer', /\b[A-Z]:\\Users\\|\/(home|Users)\/\w+\//],
];
const found = new Set();
const scan = (text, where) => { for (const [name, re] of RULES) { const m = re.exec(text); if (m) found.add(`${where}: ${name}, line ${text.slice(0, m.index).split('\n').length}`); } };
const checkPath = (path, where) => { if (!ALLOWED.test(path)) found.add(`${where}: file not expected in a public repository (add it to ALLOWED if it is)`); };
for (const path of git('ls-files', '-co', '--exclude-standard').split('\n').filter(Boolean)) {
  checkPath(path, path); if (SKIP.test(path) || BINARY.test(path)) continue;
  try { scan(execFileSync('cat', ['--', path], { encoding: 'utf8', maxBuffer: 1 << 28 }), path); } catch { /* deleted but not committed yet */ }
}
let commits = [];
if (!process.argv.includes('--files')) {
  if (git('rev-parse', '--is-shallow-repository').trim() === 'true') found.add('the history is incomplete: fetch it whole (fetch-depth: 0)');
  try { commits = git('rev-list', '--all').split('\n').filter(Boolean); } catch { /* no commit yet */ }
  const seen = new Set();
  for (const c of commits) {
    scan(git('show', '-s', '--format=%an <%ae>%n%cn <%ce>%n%B', c), `commit ${c.slice(0, 8)}`);
    for (const line of git('ls-tree', '-r', c).split('\n').filter(Boolean)) {
      const [info, path] = line.split('\t'), blob = info.split(' ')[2]; if (seen.has(blob + path)) continue; seen.add(blob + path);
      checkPath(path, `commit ${c.slice(0, 8)}, ${path}`); if (!SKIP.test(path) && !BINARY.test(path)) scan(git('cat-file', 'blob', blob), `commit ${c.slice(0, 8)}, ${path}`);
    }
  }
}
// The site may only talk to the database named in its configuration, with a key that is public by design.
const config = await readFile('site/js/config.js', 'utf8'), [, url, key] = /url: '([^']*)', key: '([^']*)'/.exec(config) || [];
if (url === undefined) found.add('site/js/config.js: cannot be read, use `npm run configure`');
else { try { if (url) check(url, key, ['google', 'github']); } catch (e) { found.add('site/js/config.js: ' + e.message); } for (const p of PAGES) if (!(await readFile('site/' + p, 'utf8')).includes(`; ${sources(url)};`)) found.add('site/' + p + ': the security policy does not match site/js/config.js, use `npm run configure`'); }
if (found.size) { console.error('Private content or unexpected files:\n  ' + [...found].join('\n  ')); process.exit(1); }
console.log(`Nothing private found (files${commits.length ? ` and ${commits.length} commit${commits.length > 1 ? 's' : ''}` : ''}).`);
