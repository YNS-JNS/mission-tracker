# Private backup repository

Template of a second repository, which must stay **private**: it receives the real project data every night.

| File | Role |
| --- | --- |
| `.github/workflows/backup.yml` | Every night: export, restore into an empty PostgreSQL, compare, then save `data/latest.json`. The Git history keeps every day |
| `.github/workflows/restore.yml` | By hand: fill an empty database from a file of the repository. Also used for the first import |
| `supabase.crt` | Certificate of the database server, downloaded from Supabase (public) |
| `data/latest.json` | Last backup, with the project, the access list and the record of changes |

One variable, `POOLER_HOST`: the host shown in Supabase under **Connect > Session pooler**.

Two secrets, set by the owner in **Settings > Secrets and variables > Actions**, never in a file:

- `BACKUP_PASSWORD`: password of the `tracker_backup` account, which can only export.
- `RESTORE_PASSWORD`: password of the `postgres` account. Add it for a restore, delete it right after.
