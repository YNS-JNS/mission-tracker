# Security

- The code is meant to be public. The data is not: it never goes in this repository, in an issue, or in a pull request.
- A hard-to-guess address is not access control. Real data is served only by a database that checks who is signed in.
- The page never writes data. It holds no edit form and no secret key.
- The page loads nothing from another site. A Content Security Policy in `site/index.html` enforces it.
- Text from the data is always escaped before it is shown. A test covers it.

To report a problem, use **Security > Report a vulnerability** on GitHub when it is available, rather than a public issue. Do not include real data.

If a secret is ever committed, revoke it first. Deleting the file is not enough, because the history keeps it.
