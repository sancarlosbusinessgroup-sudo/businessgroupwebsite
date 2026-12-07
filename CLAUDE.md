# Working on this website

## Changelog: log every change (owner, 2026-12-08)

Every change to the website gets an entry in `src/lib/changelog.ts`, shown to Super Admins on Admin → Changelog.

- Add it **in the same commit as the change**, at the **top** of the `changelog` list (newest first).
- `date`: the day the change went live, in Pacific time (YYYY-MM-DD). `ref`: the short commit id when you know it
  (optional; fill it in when the commit is on `main`).
- `kind`: `new`, `changed`, `fixed`, `removed`, or `data`.
- Changes made straight in the database (a schedule loaded, a record corrected, an account changed) count too: add a
  `kind: 'data'` entry and commit it.
- Write the title for the members, in plain words: what changed and where. One line; put extra detail in `details`.
  No email addresses, phone numbers or other private details.
- Work on a branch that isn't live yet? Add the entry when it goes live, dated that day.

`src/lib/changelog.test.ts` checks the dates, labels and order.

## Other notes

- `main` deploys straight to production (Vercel). Another Claude session also works on this repo: `git fetch` and
  rebase before pushing, and use the next free migration number.
- Record test changes in `docs/test-plan.md`. Never weaken, skip or delete a test to make it pass.
- Never commit secrets or real member data.
