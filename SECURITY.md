# Security

- The code is meant to be public. The data is not: it never goes in this repository, in an issue, or in a pull request.
- A hard-to-guess address is not access control. Real data is served only by a database that checks who is signed in.
- The page never changes the project. Signed-in people have no right to write, and the database refuses them. The page holds no secret key.
- One assistant can update the project, through one function that checks each field. It must be approved in the database **and** used with the owner's account. Any other application reads and writes nothing, even if the owner accepts it by mistake.
- The assistant cannot delete, change the history, or see the access list. Each of its changes is recorded as `pilot`, with the old and the new value. Deleting its row in `private.pilots` stops it at once.
- `site/autoriser.html` sends an answer only to the addresses listed in `site/js/authorize.js`, and refuses to be shown inside another page.
- The access list is the only thing the page can change, for the owner only. The database checks it, not the page.
- An address counts only when GitHub or Google confirmed it. Removing it from the list stops the reading at once, even with an open session.
- A session lasts 30 days at most. The database checks it at each reading, and a closed session stops at once.
- The welcome message can only go to the signed-in person's own authorised address. An invitation can only be asked by the owner, for an address already in the access list. The mail password is a secret of the Edge Function: it is never in the code, the page or a log.
- The list of the day is readable by the owner only. The database decides, not the page: see `public.days` and its tests in `tests/pilot.test.mjs` and `tests/online.test.mjs`.
- The database records every change. History and records cannot be changed or deleted, except by someone who holds the database administrator password and removes the protection on purpose.
- The page loads nothing from another site, and talks only to its own database. A Content Security Policy in each page enforces it.
- The session is kept in the browser for the whole `github.io` address of the account. Do not publish untrusted code on another GitHub Pages site of the same account.
- Text from the data is always escaped before it is shown. A test covers it.

To report a problem, use **Security > Report a vulnerability** on GitHub when it is available, rather than a public issue. Do not include real data.

If a secret is ever committed, revoke it first. Deleting the file is not enough, because the history keeps it.
