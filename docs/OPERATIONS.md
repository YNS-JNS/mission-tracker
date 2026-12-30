# Operations

## Connect a database

1. Create a Supabase project and run each file of `supabase/migrations/` once, in order.
2. Name the owner, in the SQL editor: `insert into private.members (email, role) values ('owner@example.com', 'owner');`
3. Authentication: turn **Email** off, turn **GitHub** or **Google** on, set **Site URL** to the address of the site, and choose `private.before_user_created` as the **Before User Created** hook.
4. `npm run configure -- https://<project>.supabase.co <publishable key> github,google`, then commit. The page's security policy is updated at the same time.
5. Create the private backup repository from `private-repo/`.

`npm run configure -- sample` goes back to the fictive sample.

## Let an assistant update the project

1. Publish the site with `site/autoriser.html`, and run the files of `supabase/migrations/` that are not in the database yet, in order.
2. Deploy the Edge Function `pilot` from `supabase/functions/pilot/`, with the entry point `index.ts` and **Verify JWT** off: the function answers unsigned requests itself, to say where to sign in, and the database verifies every token.
3. Authentication > OAuth Server: turn it on, set the authorization path to `/autoriser.html`, and leave **dynamic registration off**.
4. Authentication > OAuth Apps: add one **public** client with the redirect address of the assistant, for Claude `https://claude.ai/api/mcp/auth_callback`.
5. Approve it, in the SQL editor: `insert into private.pilots (client_id) values ('<client id>');`
6. In the assistant, add a connector to `https://<project>.supabase.co/functions/v1/pilot` with this client id and no secret, then sign in as the owner.

To stop it at once: `delete from private.pilots;`. The approval is not part of a backup: after a restore, repeat steps 2 to 6.

## Sign in with Google

1. In Google Cloud, create a project, then the **Google Auth Platform**: audience **External**, scopes `openid`, `email` and `profile` only, and leave the app in **Testing**: with these scopes only, Google does not ask for a list of test users. Publishing it needs a home page and a public privacy policy. These scopes need no review by Google.
2. Create a client of type **Web application**. Origin: the address of the site without its path. Redirect address: `https://<project>.supabase.co/auth/v1/callback`.
3. In Supabase, Authentication > Sign In / Providers > **Google**: turn it on and paste the client id and the client secret. The secret goes nowhere else.
4. Run `npm run configure` again with `google,github`, then publish. Do this last: the button must not appear before Google is on.

An address is recognised the same way with both: it must be in the access list and confirmed by Google or GitHub. A person who uses both with the same address keeps one account.

## Invitation and welcome messages

Each address added on the access page gets an invitation at once, with the link and the steps to sign in. Each new reader then gets one guide after the first sign-in. Both come from `supabase/functions/welcome/`.

An address added before the invitations existed, or whose message failed, has a button in the list to send one.

## List of the day

The assistant writes it with `plan_day` (5 items at most, today or tomorrow) and reads it with `read_days`. Install in this order: migration `20270105000000_days.sql`, Edge Function `pilot`, then the site. The site works without the first two; only the page of the day says that its list does not load.

1. Use an e-mail account made for this, with two-step verification, and create an **application password** in it. Do not use a personal account: this password opens the whole mailbox.
2. In Supabase, Edge Functions > Secrets, add `MAIL_USER` (the address) and `MAIL_PASSWORD` (the application password: 16 letters, with or without the spaces Google shows; not the password of the account). `MAIL_HOST` is only for another provider than Gmail; the port is always 465, because Supabase closes 25 and 587.
3. Deploy the function `welcome`, entry point `index.ts`, **Verify JWT** off: the database verifies every token.
4. On the access page, the owner asks for a sample and reads it.

A message that fails is tried again at the next visit, three times at most, ten minutes apart. The access page says when it left. When the owner asks for a sample, the page names the cause: settings missing or badly copied, or sign-in refused by the mail provider. To stop the messages, delete `MAIL_PASSWORD`. After a restore, people already welcomed get it once more.

## Change the project without the assistant

Only for the day the assistant is not available. The site writes nothing, on purpose.

1. Run the `backup` workflow of the private repository and wait for it to be green.
2. In the SQL editor, read the item: `select data -> 'status', version from public.documents where collection = 'features' and id = '<id>';`
3. Change one field, in a transaction, and look before you keep it:
   ```sql
   begin;
   update public.documents set data = jsonb_set(data, '{status}', '"en_cours"') where collection = 'features' and id = '<id>' and version = <version read>;
   select * from private.gaps();   -- nothing new here
   commit;                         -- or: rollback;
   ```
4. The database records the change by itself. History and original copies stay locked: add a new event, never edit one.

## Before and after a large change

Migration, import, or more than a few items at once: run the `backup` workflow, make the change in one transaction, compare, then run the `backup` workflow again. Each backup is a commit, so every earlier state stays available.

## Publish

The `publish` job puts `site/` on GitHub Pages after each green push to `main`. It stays off while the repository is private. In **Settings > Pages**, choose **GitHub Actions** as the source.

## Back up and restore

A backup is one JSON file. Each night it is restored into an empty PostgreSQL and compared before it is kept, so an unreadable backup makes the job fail and GitHub sends an e-mail.

To restore for real: create a new Supabase project, do the steps above, then run the `restore` workflow of the private repository. It refuses a database that already holds a project. People sign in again: accounts are not part of the backup, the access list is.

## Limits of the free plans

- Supabase pauses a project after a week with little activity, after a warning by e-mail. The nightly export is activity, but Supabase does not promise it is enough. A paused project is resumed from the dashboard.
- Supabase keeps no backup on the free plan: the private repository is the only one.
- 500 MB of data, 5 GB of traffic a month, 2 active projects.
