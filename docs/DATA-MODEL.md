# Data model

A project is one object with these keys. `site/demo/project.json` is a complete example.

| Key | Content |
| --- | --- |
| `missions` | Map of missions, by stable id |
| `features` | Map of features, each with its `tasks` map |
| `registers` | `decisions`, `gates`, `tests`, `risks`, each `{ items: { id: … } }` |
| `history` | Map of events |
| `meta` | `project`, `repoUrl`, `updatedAt`, `copyDate`, `milestones` |
| `originals` | Archived source sheets, never edited |

Days are `YYYY-MM-DD`. Instants are ISO 8601 in UTC. A missing value is left out: the page shows "À planifier" and never invents a date.

## Fields

- **Mission:** `title`, `short`, `order`, `size` (1 to 3), `objective`, `deps`, `waiting`, `blocked`, `startedAt`, `finishedAt`, `targetStart`, `targetEnd`, `targetSource`, `remaining`.
- **Feature and task:** `title`, `order`, `status`, `priority`, `summary`, `description`, `acceptance`, `blocked`, `startedAt`, `finishedAt`, `targetEnd`, `proofs`, `deps`, `testIds`, `lot`, `sourceId`. A feature also has `mission` and `tasks`.
- **Proof:** `type` (`pr`, `commit`, `test`, `validation`), `ref`, `date`, `note`.
- **Blocked:** `reason`, `by` (ids), `since`.
- **Event:** `at`, `kind`, `text`, `mission`, `item`.

## Statuses

| Item | Values |
| --- | --- |
| Feature, task | `a_faire`, `prete`, `en_cours`, `a_valider`, `terminee` |
| Decision, action | `a_decider`, `a_realiser`, `peut_attendre`, `decidee`, `realisee` |
| Gate condition | `a_remplir`, `remplie` |
| Test | `specifie`, `execute`, `reussi`, `echoue` |
| Risk | `ouvert`, `ferme` |
| Event kind | `terminee`, `validee`, `decision`, `demarree`, `bloquee`, `debloquee` |

`blocked` comes on top of the status of a feature, a task or a mission.

## Rules

- **Progress** = sum of (mission size × finished features / features of the mission) / sum of sizes. An unfinished feature counts for nothing.
- **Finished** needs `finishedAt` and at least one proof. Otherwise the page reports the gap.
- **Late** = target day passed and not finished.
- **Risk level** = probability × impact, from 1 to 9. From 6, the risk is high.
- **Gate** = open when every condition is met.
