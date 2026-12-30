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
| `SOURCE.changes(target)` | A promise of `{ changes, more }`, what changed on one item, read only when someone asks for it |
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
| `item_changes` | The last 100 changes of one item, for authorised people. It never says who wrote, and refuses the access list, the originals and the history |
| `access_me`, `access_list`, `access_add`, `access_remove` | The functions the site can call |
| `private.welcomes`, `welcome_claim`, `welcome_sent` | One welcome message per new reader. The database gives the caller's own address, once |
| `private.invitations`, `invite_claim`, `invite_sent` | One invitation per added address, sent again only on request. Owner only, readers of the list only, a minute apart |
| `public.days`, `pilot_day` | The private list of the day: one row per day, links to existing Stories and sub-tasks. Read by the owner only (row level security, live updates included), written by the approved tool only |
| `private.pilots` | The application allowed to update the project. Empty: nothing can write |
| `pilot_write`, `pilot_me` | The only way to write, open to that application only |
| `private.export`, `private.restore` | Backup, and restore into an empty database |

`tests/database.test.mjs` runs the migrations on a real PostgreSQL in memory and checks each refusal. `tests/pilot.test.mjs` does the same for updates. Setup and backups: [operations](OPERATIONS.md).

## Updates

```
assistant  ->  Edge Function "pilot"  ->  pilot_write  ->  documents, history, changes
(MCP)          (no right, no secret)      (checks all)
```

One assistant, approved by the owner, updates the project over the Model Context Protocol (MCP).

- **Sign-in.** The assistant is an OAuth client of Supabase. The owner signs in with GitHub and accepts it on `site/autoriser.html`. Supabase writes the client's id in the token.
- **Server.** `supabase/functions/pilot/server.js` offers six tools: `read_project`, `read_week` (the content of a weekly message, with the rules of the page of the week), `list_items`, `read_items`, `try_update`, `update_project`. It passes the caller's token to the database and holds no key.
- **Rules.** `public.pilot_write` checks that the caller is the owner through an approved client, then each field and value, the version that was read, and that the project has no new gap: a finished item without a date or a proof, a started item without its start date, an unknown id, a finished mission with open features. The change and its line of history are written together, or not at all.
- **Out of reach.** No delete, no change to history, to original sheets, to the size of a mission once it exists, or to the access list. A milestone can be moved, not removed. A gate opens only with every condition met, dated, and a line of history. A comment can be added, never changed nor removed. Those stay with the database administrator.

## Sessions and welcome message

```
page  ->  Edge Function "welcome"  ->  welcome_claim  ->  mail server
          (mail password only)         (is one due? to whom?)
```

- **Sessions.** Supabase renews the short token of the page by itself. The database refuses a session older than 30 days, and one that was closed: the page then asks to sign in again. The setting of Supabase for this belongs to its paid plan, so the rule is in `private.session_ok`. The approved application is not concerned by the 30 days.
- **Welcome.** The page calls the function when the database says that a message is due. The function sends nothing to an address found in a request: it asks the database, with the token of the person. A failure never blocks the page.
- **Invitation.** After `access_add`, the owner's page calls the same function with `{ invite: address }`. `invite_claim` refuses anyone else and gives an address back only when it is in the access list. A failed message does not undo the access: the list says so and offers to send it again.
- **List of the day.** The page `#aujourdhui` exists for the owner only: a reader gets no link, sends no request and would receive no row. The list only points to work that already exists, so the progress never counts it. The page makes two groups from the status of each item: "En cours" (`en_cours`, `a_valider`) and "À terminer aujourd’hui" (all the rest, finished items included). Unfinished work is carried over and shows since when. It is kept out of `private.changes` and of the backup, which other people may be able to open: after a restore, the list is prepared again.

## Choices

- **One project.** No project list, on purpose.
- **Read only site.** Updates arrive in the database, never through the page. The access list is the one exception, for the owner.
- **Everything is computed in the page.** Progress and mission states are never stored, so they cannot disagree with the features.
- **Little motion.** Under 200 ms, opacity and transform only, and only after something the reader did: a tab, a panel, a dialog. Going to another page fades the old one and glides the new one in by 14 px, in the direction of the menu, while the mark of the menu slides to its new place: 270 ms in all. The browser animates pictures (View Transitions), the new page is already usable, and older browsers get a short fade. Live data never moves the page. One longer effect, 600 ms, draws the line of missions when the site opens. Everything stops when the system asks for reduced motion.
- **Hash addresses** (`#gantt`, `#f-RES-1`), because GitHub Pages serves only real files.

## Codes and acronyms

`MODEL.codes` turns the glossary into one expression, and `MODEL.explain` answers what a code means: its own word first, then its family, with the title and the page of the item when there is one. After each render, `site/js/codes.js` marks the codes in the page: every code, and each acronym once. The explanation opens on hover, on touch and by keyboard, beside the text; a link keeps leading where it led. Tables of figures, the timeline and the original rows of the sheet are left alone. The words belong to the project: they live in the private database, and only invented ones are in `site/demo/project.json`.
