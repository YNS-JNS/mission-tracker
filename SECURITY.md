# Security

- The code is meant to be public. The data is not: it never goes in this repository, in an issue, or in a pull request.
- A hard-to-guess address is not access control. Real data is served only by a database that checks who is signed in.
- The page never changes the project. Signed-in people have no right to write, and the database refuses them. The page holds no secret key.
- The access list is the only thing the page can change, for the owner only. The database checks it, not the page.
- An address counts only when GitHub or Google confirmed it. Removing it from the list stops the reading at once, even with an open session.
- The database records every change. History and records cannot be changed or deleted, except by someone who holds the database administrator password and removes the protection on purpose.
- The page loads nothing from another site, and talks only to its own database. A Content Security Policy in `site/index.html` enforces it.
- The session is kept in the browser for the whole `github.io` address of the account. Do not publish untrusted code on another GitHub Pages site of the same account.
- Text from the data is always escaped before it is shown. A test covers it.

To report a problem, use **Security > Report a vulnerability** on GitHub when it is available, rather than a public issue. Do not include real data.

If a secret is ever committed, revoke it first. Deleting the file is not enough, because the history keeps it.
