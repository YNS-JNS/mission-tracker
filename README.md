# Mission Tracker

A read-only web page that shows where one project stands: progress, roadmap, Gantt, features, decisions, gates, tests, risks, history and reports. The interface is in French, in a dark or light theme, on desktop, tablet and phone.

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
| `npm run test:model` | The calculations: progress, delays, gates, warnings, search |
| `npm run test:app` | Every page in a real browser at three widths, links, exports, hostile text, error states |

GitHub runs the same checks on each push to `main` and on each pull request.

If Chrome is already installed, `CHROME_PATH=/path/to/chrome npm run test:app` uses it instead of downloading a browser.

## Find your way

| Path | Role |
| --- | --- |
| `site/index.html` | The page |
| `site/js/source.js` | Where the data comes from. The only file to replace for another database |
| `site/js/model.js` | Calculations, without any display |
| `site/js/views.js` | The pages |
| `site/js/exports.js` | CSV and PDF files |
| `site/js/app.js` | Navigation, search, theme |
| `site/css/` | Design system, then the page's own styles |
| `site/vendor/`, `site/fonts/` | jsPDF (MIT) and Hanken Grotesk (OFL), served from here |
| `scripts/`, `tests/` | Local server, privacy check, automatic tests |
| `docs/` | [Architecture](docs/ARCHITECTURE.md) and [data model](docs/DATA-MODEL.md) |

## Work on it

1. Create a branch from `main`, in lower case with hyphens, such as `fix-gantt-labels`.
2. Change the code, then run `npm test`.
3. Open a pull request. Merge only when the checks are green.

Commit messages are in English and follow [Conventional Commits](https://www.conventionalcommits.org).
