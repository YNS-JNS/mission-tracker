# Operations

## Connect a database

1. Create a Supabase project and run each file of `supabase/migrations/` once, in order.
2. Name the owner, in the SQL editor: `insert into private.members (email, role) values ('owner@example.com', 'owner');`
3. Authentication: turn **Email** off, turn **GitHub** or **Google** on, set **Site URL** to the address of the site, and choose `private.before_user_created` as the **Before User Created** hook.
4. `npm run configure -- https://<project>.supabase.co <publishable key> github,google`, then commit. The page's security policy is updated at the same time.
5. Create the private backup repository from `private-repo/`.

`npm run configure -- sample` goes back to the fictive sample.

## Let an assistant update the project

1. Publish the site with `site/autoriser.html`, and run `supabase/migrations/20261229000000_pilot.sql`.
2. Deploy the Edge Function `pilot` from `supabase/functions/pilot/`, with the entry point `index.ts` and **Verify JWT** off: the function answers unsigned requests itself, to say where to sign in, and the database verifies every token.
3. Authentication > OAuth Server: turn it on, set the authorization path to `/autoriser.html`, and leave **dynamic registration off**.
4. Authentication > OAuth Apps: add one **public** client with the redirect address of the assistant, for Claude `https://claude.ai/api/mcp/auth_callback`.
5. Approve it, in the SQL editor: `insert into private.pilots (client_id) values ('<client id>');`
6. In the assistant, add a connector to `https://<project>.supabase.co/functions/v1/pilot` with this client id and no secret, then sign in as the owner.

To stop it at once: `delete from private.pilots;`. The approval is not part of a backup: after a restore, repeat steps 2 to 6.

## Publish

The `publish` job puts `site/` on GitHub Pages after each green push to `main`. It stays off while the repository is private. In **Settings > Pages**, choose **GitHub Actions** as the source.

## Back up and restore

A backup is one JSON file. Each night it is restored into an empty PostgreSQL and compared before it is kept, so an unreadable backup makes the job fail and GitHub sends an e-mail.

To restore for real: create a new Supabase project, do the steps above, then run the `restore` workflow of the private repository. It refuses a database that already holds a project. People sign in again: accounts are not part of the backup, the access list is.

## Limits of the free plans

- Supabase pauses a project after a week with little activity, after a warning by e-mail. The nightly export is activity, but Supabase does not promise it is enough. A paused project is resumed from the dashboard.
- Supabase keeps no backup on the free plan: the private repository is the only one.
- 500 MB of data, 5 GB of traffic a month, 2 active projects.
