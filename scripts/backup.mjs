// Backups of the online database. A backup is one JSON file, made by private.export() and read by private.restore().
//   node scripts/backup.mjs save <export.json> <folder>     check an export by restoring it, then write <folder>/latest.json
//   node scripts/backup.mjs convert <project.json> <file>   turn a whole project (docs/DATA-MODEL.md) into a backup, for the first import
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export function fromProject(project) {
  const at = new Date().toISOString(), documents = [];
  for (const collection of ['missions', 'features', 'history', 'registers', 'originals']) for (const [id, data] of Object.entries(project[collection] || {})) documents.push({ collection, id, data, version: 1, updated_at: at });
  documents.push({ collection: 'meta', id: 'state', data: project.meta || {}, version: 1, updated_at: at });
  return { format: 1, exportedAt: at, documents, members: [], changes: [] };
}

/** Restores the backup into an empty database, reads everything back and compares. The message names the documents that differ, never their content: it can end up in a log. */
export async function verify(backup) {
  if (!backup.documents?.length) throw new Error('the backup is empty');
  const { database } = await import('../tests/helpers/database.mjs'), { isDeepStrictEqual } = await import('node:util'), db = await database();
  await db.query('select private.restore($1)', [backup]); const back = (await db.query('select private.export() r')).rows[0].r; await db.close();
  const name = d => d.collection + '/' + d.id, read = new Map(back.documents.map(d => [name(d), d]));
  const wrong = backup.documents.filter(d => { const r = read.get(name(d)); return !r || !isDeepStrictEqual(r.data, d.data) || r.version !== d.version || Date.parse(r.updated_at) !== Date.parse(d.updated_at); }).map(name);
  if (wrong.length || back.documents.length !== backup.documents.length) throw new Error(`the restored project differs: ${wrong.slice(0, 5).join(', ') || 'number of documents'}`);
  const mine = back.changes.filter(c => !(c.what === 'restore' || c.what.startsWith('access'))).length, theirs = backup.changes.filter(c => !(c.what === 'restore' || c.what.startsWith('access'))).length;
  if (back.members.length !== backup.members.length || mine !== theirs) throw new Error('the access list or the record of changes differs');
  return backup.documents.length;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , what, from, to] = process.argv;
  if (!['save', 'convert'].includes(what) || !from || !to) { console.error('Usage: node scripts/backup.mjs save|convert <from> <to>'); process.exit(2); }
  try {
    const read = JSON.parse(await readFile(from, 'utf8')), backup = what === 'save' ? read : fromProject(read), count = await verify(backup), text = JSON.stringify(backup, null, 1) + '\n';
    if (what === 'convert') await writeFile(to, text);
    else { await mkdir(to, { recursive: true }); await writeFile(join(to, 'latest.json'), text); }
    console.log(`${count} documents, restored and compared.`);
  } catch (e) { console.error('Backup refused: ' + e.message.split('\n')[0].slice(0, 200)); process.exit(1); }
}
