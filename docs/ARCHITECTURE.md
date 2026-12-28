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

`onError` receives `{ code: 'signin' }` when the visitor must sign in.

Today the file serves the fictive sample. Its dates move with the current day.

## What comes next

These parts are planned, not built:

- a database with accounts and read-only access for the team;
- publication of `site/` on GitHub Pages;
- a separate, limited way to write updates.

## Choices

- **One project.** No project list, on purpose.
- **Read only.** Updates arrive in the database, never through the page.
- **Everything is computed in the page.** Progress and mission states are never stored, so they cannot disagree with the features.
- **Hash addresses** (`#gantt`, `#f-RES-1`), because GitHub Pages serves only real files.
