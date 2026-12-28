# Architecture

```
source.js  ->  model.js  ->  views.js  ->  app.js
(data)         (calculations)  (HTML)      (navigation, events)
                                exports.js (CSV, PDF)
```

The site is static: plain HTML, CSS and JavaScript, no framework and no build step. One library is included, jsPDF, loaded only when someone exports a PDF.

## The data source

The app knows only this interface, in `site/js/source.js`:

| Call | Result |
| --- | --- |
| `SOURCE.subscribe(onData, onError)` | Calls `onData` with the whole project, now and after each change. Returns a function that stops it |
| `SOURCE.original(name)` | A promise of one archived sheet, read only when someone opens an original row |

| `SOURCE.account`, `signIn`, `signOut`, `access` | Who is signed in, and the access list for the owner |

`onError` receives `{ code: 'signin' }` when the visitor must sign in, `{ code: 'denied' }` when their address is not authorised.

With an empty `site/js/config.js`, the file serves the fictive sample, whose dates move with the current day. Otherwise it reads the database.

## The database

One PostgreSQL on Supabase, described by `supabase/migrations/`.

| Object | Role |
| --- | --- |
| `public.documents` | The project, one row per document. Authorised people read it, nobody writes it from the site |
| `private.members` | Access list: one owner, and readers |
| `private.changes` | Every change, old and new value |
| `access_me`, `access_list`, `access_add`, `access_remove` | The only functions the site can call |
| `private.export`, `private.restore` | Backup, and restore into an empty database |

`tests/database.test.mjs` runs the migration on a real PostgreSQL in memory and checks each refusal. Setup and backups: [operations](OPERATIONS.md).

## What comes next

A separate, limited way to write updates. Until then, only the database administrator can.

## Choices

- **One project.** No project list, on purpose.
- **Read only.** Updates arrive in the database, never through the page. The access list is the one exception, for the owner.
- **Everything is computed in the page.** Progress and mission states are never stored, so they cannot disagree with the features.
- **Hash addresses** (`#gantt`, `#f-RES-1`), because GitHub Pages serves only real files.
