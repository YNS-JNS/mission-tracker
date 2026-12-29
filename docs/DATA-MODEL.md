# Data model

A project is one object with these keys. `site/demo/project.json` is a complete example.

| Key | Content |
| --- | --- |
| `missions` | Map of missions, by stable id |
| `features` | Map of features, each with its `tasks` map |
| `registers` | `decisions`, `gates`, `tests`, `risks`, `lots`, `rules`, `glossary`, each `{ items: { id: … } }` |
| `history` | Map of events |
| `meta` | `project`, `repoUrl`, `updatedAt`, `copyDate`, `finalCopy`, `milestones` |
| `originals` | Archived source sheets, never edited. When `meta.finalCopy` is set, the `original row` panels read the second copy, named `final-<sheet>` |

Days are `YYYY-MM-DD`. Instants are ISO 8601 in UTC. A missing value is left out: the page shows "À planifier" and never invents a date.

## Names on the page

The page uses the vocabulary of Jira. The stored names did not change, so links, backups and the record of changes stay valid.

| Stored | Shown |
| --- | --- |
| mission | Epic |
| feature | Story |
| task | Sous-tâche |
| any of them | Ticket |
| list of features, `#fonctionnalites` | Backlog, as a list or a Kanban board |
| `#gantt` | Chronologie |
| `history`, `#historique` | Activité |
| `private.changes`, on one item | Historique |
| `#comptes-rendus` | Rapports |
| `prete`, `a_valider`, `terminee` | Sélectionné, En revue, Terminé |
| priority `normale` | Moyenne |
| `deps`, and its reverse | Est bloqué par, Bloque |

Lots, gates, decisions, tests, risks and rules keep their own names: Jira has no exact equivalent. There is no sprint, on purpose.

## Fields

- **Mission:** `title`, `short`, `order`, `size` (1 to 3), `objective`, `deps`, `waiting`, `blocked`, `startedAt`, `finishedAt`, `targetStart`, `targetEnd`, `targetSource`, `remaining`.
- **Feature and task:** `title`, `order`, `status`, `priority`, `summary`, `description`, `acceptance`, `blocked`, `startedAt`, `finishedAt`, `targetEnd`, `proofs`, `deps`, `testIds`, `lot`, `sourceId`, `reopened`. A feature also has `mission` and `tasks`.
- **Proof:** `type` (`pr`, `commit`, `test`, `validation`), `ref`, `date`, `note`.
- **Blocked:** `reason`, `by` (ids), `since`.
- **Reopened:** a list of `at`, `reason`, `finishedAt` (the former end). Written by the database each time a finished feature or task is reopened, never edited.
- **Comments,** on any item: a list of `at` (written by the database) and `text`. `pilot_write` can only add one. `notes` stays the lasting explanation, which can be rewritten.
- **Lot:** `title`, `order`, `plannedStart`, `plannedEnd`, or `plannedText` when no day is known. The record is optional: a lot exists as soon as a feature or a task names it in `lot`.
- **Rule:** `title`, `text`, `order`. Shown as it is on the page of the project's rules.
- **Word of the glossary:** `title` (the full form), `text` (what it is for), `context` (where it is used). Its id is the code itself. `code` gives the shape of a family, with `#` for a number and `@` for capital letters (`AR-#`, `SFS-@-#`), or a form that an id cannot hold (an accent); `example` is one code of the family. An item of the project keeps its own title and takes the description of its family, so only what is missing is written.
- **Milestone:** `date`, `label`, `done`. It can be moved or reached, never removed or renamed.
- **Event:** `at`, `kind`, `text`, `mission`, `item`.

## Statuses

| Item | Values |
| --- | --- |
| Feature, task | `a_faire`, `prete`, `en_cours`, `a_valider`, `terminee` |
| Decision, action | `a_decider`, `non_arbitree` (decision only), `a_realiser`, `en_cours`, `peut_attendre`, `decidee`, `realisee` |
| Gate condition | `a_remplir`, `en_cours`, `bloquee`, `remplie`, `franchie` |
| Test | `specifie`, `implemente`, `execute`, `reussi`, `echoue` |
| Risk | `ouvert`, `surveille`, `survenu`, `ferme` |
| Event kind | `terminee`, `validee`, `decision`, `demarree`, `bloquee`, `debloquee` |

`blocked` comes on top of the status of a feature, a task or a mission.

## Rules

- **Progress** = sum of (mission size × finished features / features of the mission) / sum of sizes. An unfinished feature counts for nothing.
- **Finished** needs `finishedAt` and at least one proof. Otherwise the page reports the gap.
- **Started** (`en_cours`, `a_valider`) needs `startedAt`. Items that lacked it before this rule are left alone.
- **Reopening** a finished feature or task needs a one-line reason.
- **Late** = target day passed and not finished.
- **Risk level** = probability × impact, from 1 to 9. From 6, the risk is high.
- **Gate** = ready when every condition is met, open once the owner has said so: every condition is then `franchie`, with its date. Blocked as soon as one condition is blocked.
- **Pace** = tickets finished each week, from Monday, over eight weeks. A feature with tasks counts through its tasks, never twice. The average leaves out the current week. The average duration, first and last day included, appears from five finished tickets with both dates.
- **Lot** = the features and tasks that name it. Its progress counts them one by one, so it differs from the progress of the project, which weighs the missions.
- **Departure** = what an open feature or task waits for, computed from `deps` and `blocked.by`. Without `deps`, a task follows its feature and a feature follows the missions its mission depends on. *Possible*: everything is met. *Waiting*: something is not, or the item, its feature or its mission is blocked. *Unknown*: nothing says what it needs.
- **What meets a dependency:** a finished feature, task or mission, a decision taken or carried out, an open gate, a passed test, a lot with all its other work finished. An unknown id or a risk holds nothing.
- **To check** = a block whose named causes are all gone, a target day before the end of what the item waits for, a start after its end, or a feature that ends after its mission. The page reports it and changes nothing.
- **This week** = today and the six days after it.
- **Lot as a dependency:** `deps` accepts a lot. When a lot and another item share an id, the id leads to the other item, and the lot keeps its own page, `#l-<id>`.
