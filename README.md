# Mission Tracker

A read-only web page that shows where one project stands: progress, the week, roadmap, timeline, backlog, lots, decisions, gates, tests, risks, project rules, history and reports. The interface is in French, with the vocabulary of Jira ([names](docs/DATA-MODEL.md)), in a dark or light theme, on desktop, tablet and phone.

This repository holds **code only**. The sample project in `site/demo/project.json` is fictive. Real project data never goes here.

## Run it

You need [Node.js](https://nodejs.org) 22 or later.

```sh
git clone https://github.com/YNS-JNS/mission-tracker.git
cd mission-tracker
npm start
```

Open http://127.0.0.1:4173. Nothing has to be installed to look at the site: it is made of plain files, without a build step.

## Check it

```sh
npm ci
npx playwright install chromium
npm test
```

| Command | What it checks |
| --- | --- |
| `npm run check` | No secret, address, phone number or unexpected file, in the files and in the whole Git history |
| `npm run test:model` | The calculations: progress, delays, dependencies, the week, lots, gates, warnings, search |
| `npm run test:database` | Who reads, who writes, what the database refuses, and a real restore of a backup |
| `npm run test:server` | What the assistant can read and write, and what the server refuses |
| `npm run test:app` | Every page in a real browser at three widths, links, filters, sorting, exports, hostile text, error states, sign-in, access list and the page that accepts an application |

GitHub runs the same checks on each push, on every branch.

If Chrome is already installed, `CHROME_PATH=/path/to/chrome npm run test:app` uses it instead of downloading a browser.

## Find your way

| Path | Role |
| --- | --- |
| `site/index.html` | The page |
| `site/autoriser.html` | Where the owner accepts the assistant that updates the project |
| `site/js/source.js` | Where the data comes from: the fictive sample, or the online database named in `site/js/config.js` |
| `site/js/model.js` | Calculations, without any display |
| `site/js/views.js` | The pages |
| `site/js/exports.js` | CSV and PDF files |
| `site/js/app.js` | Navigation, search, theme |
| `site/css/` | Design system, then the page's own styles |
| `site/vendor/`, `site/fonts/` | jsPDF (MIT), supabase-js (MIT) and Hanken Grotesk (OFL), served from here |
| `supabase/` | The database (tables, rights, rules) and the server for updates |
| `private-repo/` | Template of the private repository that receives the nightly backup |
| `scripts/`, `tests/` | Local server, privacy check, configuration, backup, automatic tests |
| `docs/` | [Architecture](docs/ARCHITECTURE.md), [operations](docs/OPERATIONS.md) and [data model](docs/DATA-MODEL.md) |

## Work on it

1. Create a branch from `main`, in lower case with hyphens, such as `fix-gantt-labels`.
2. Change the code, then run `npm test`.
3. Open a pull request. Merge only when the checks are green.

Commit messages are in English and follow [Conventional Commits](https://www.conventionalcommits.org).
