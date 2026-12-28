# Data model

A project is one object with these keys. `site/demo/project.json` is a complete example.

| Key | Content |
| --- | --- |
| `missions` | Map of missions, by stable id |
| `features` | Map of features, each with its `tasks` map |
| `registers` | `decisions`, `gates`, `tests`, `risks`, `lots`, `rules`, each `{ items: { id: … } }` |
| `history` | Map of events |
| `meta` | `project`, `repoUrl`, `updatedAt`, `copyDate`, `finalCopy`, `milestones` |
| `originals` | Archived source sheets, never edited. When `meta.finalCopy` is set, the `original row` panels read the second copy, named `final-<sheet>` |

Days are `YYYY-MM-DD`. Instants are ISO 8601 in UTC. A missing value is left out: the page shows "À planifier" and never invents a date.

## Fields

- **Mission:** `title`, `short`, `order`, `size` (1 to 3), `objective`, `deps`, `waiting`, `blocked`, `startedAt`, `finishedAt`, `targetStart`, `targetEnd`, `targetSource`, `remaining`.
- **Feature and task:** `title`, `order`, `status`, `priority`, `summary`, `description`, `acceptance`, `blocked`, `startedAt`, `finishedAt`, `targetEnd`, `proofs`, `deps`, `testIds`, `lot`, `sourceId`. A feature also has `mission` and `tasks`.
- **Proof:** `type` (`pr`, `commit`, `test`, `validation`), `ref`, `date`, `note`.
- **Blocked:** `reason`, `by` (ids), `since`.
- **Lot:** `title`, `order`, `plannedStart`, `plannedEnd`, or `plannedText` when no day is known. The record is optional: a lot exists as soon as a feature or a task names it in `lot`.
- **Rule:** `title`, `text`, `order`. Shown as it is on the page of the project's rules.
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
- **Late** = target day passed and not finished.
- **Risk level** = probability × impact, from 1 to 9. From 6, the risk is high.
- **Gate** = ready when every condition is met, open once the owner has said so: every condition is then `franchie`, with its date. Blocked as soon as one condition is blocked.
- **Lot** = the features and tasks that name it. Its progress counts them one by one, so it differs from the progress of the project, which weighs the missions.
- **Lot as a dependency:** `deps` accepts a lot. When a lot and another item share an id, the id leads to the other item, and the lot keeps its own page, `#l-<id>`.
