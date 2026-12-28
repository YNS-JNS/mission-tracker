// Connects the site to its database, or back to the fictive sample. It keeps the security policy of the pages in step.
//   npm run configure -- https://<project>.supabase.co <publishable key> github,google
//   npm run configure -- sample
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const file = p => new URL('../site/' + p, import.meta.url);
export const PAGES = ['index.html', 'autoriser.html'], SOURCES = /connect-src [^;"]*/; // the address part of each page's security policy
export const sources = url => 'connect-src ' + ["'self'", ...(url ? [url, url.replace('https:', 'wss:')] : [])].join(' ');
/** Refuses anything but a project address and a publishable key: a secret key must never reach the site. */
export function check(url, key, providers) {
  if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url)) throw new Error('The address must look like https://<20 letters>.supabase.co');
  if (!/^sb_publishable_[\w-]{10,}$/.test(key)) throw new Error('Use the publishable key only (sb_publishable_...). Never paste a secret key here.');
  if (!providers.length || providers.some(p => !['github', 'google'].includes(p))) throw new Error('The sign-in choices are github, google or both: github,google');
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , url = '', key = '', list = 'github'] = process.argv, sample = url === 'sample', providers = sample ? [] : list.split(',');
  try { if (!sample) check(url, key, providers); } catch (e) { console.error(e.message); process.exit(2); }
  const config = await readFile(file('js/config.js'), 'utf8'), q = s => `'${s}'`;
  await writeFile(file('js/config.js'), config.replace(/window\.CONFIG = .*/, () => `window.CONFIG = { url: ${q(sample ? '' : url)}, key: ${q(sample ? '' : key)}, providers: [${providers.map(q).join(', ')}] };`));
  for (const p of PAGES) await writeFile(file(p), (await readFile(file(p), 'utf8')).replace(SOURCES, () => sources(sample ? '' : url)));
  console.log(sample ? 'The site shows the fictive sample.' : `The site reads ${url}.`);
}
