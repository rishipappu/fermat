# The server for usage data and feedback

Fermat sends its reports (`src/reports.js`) here. `index.mjs` is a [Neon Function](https://neon.com/docs/compute/functions/overview) and `schema.sql` is its database. It has no other dependencies. It keeps no internet addresses and gives nothing back.

| Address          | What it takes                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------ |
| `POST /usage`    | One day of one copy of Fermat. The same id again replaces the counts of that day.                |
| `POST /feedback` | A message, with an email address and technical details if the reader added them.                 |
| `POST /daily`    | Only from Neon's own clock: notes GitHub's download counts, and deletes what is too old to keep. |

## Put it in place

1. Make a Neon project in a region with Functions, and run `schema.sql` in it.
2. Deploy `index.mjs` as a function on Node.js 24. Neon gives it `DATABASE_URL`.
3. Add a schedule trigger that calls `/daily` once a day.
4. Put the function's address in `ADDRESS` in `src/reports.js`. While that is empty, Fermat asks nothing, collects nothing and has no feedback form. That also goes for Fermat run from the source, unless `FERMAT_REPORTS` holds an address.

To get a copy of feedback by mail, make a free account at [Resend](https://resend.com) with the address that it should go to, and set two secrets of the function: `MAIL_KEY`, a Resend key that can only send, and `MAIL_TO`, the address. Without a domain of its own, Resend sends only to the address of the account. Keep both out of this repository. What could not be sent is tried again once a day.

An update of the server goes in before the version of Fermat that needs it: run `schema.sql` again, which only adds what is missing, and then deploy `index.mjs`. The server keeps taking the reports of older versions.

## Look at the numbers

Open the SQL editor of the project in Neon, for example with `select * from features_by_role`. There are views for the usual questions: `installs_by_week`, `active_by_week`, `active_by_month`, `features_by_role`, `features_by_group`, `people_by_region` and `downloads_by_day`. Feedback is in the table `feedback`.

- People who turn sharing off are not in any of these but the downloads.
- `downloads` has GitHub's own totals. `real_downloads` and `downloads_by_day` leave out automatic checks and the makers' own downloads. What is left out of a file is in `downloads_left_out`, or 1 for each file and 2 for `Fermat-Setup.exe` when it is not there. Everything up to 30 December 2026 is left out, because GitHub cannot say whose downloads those were.
- Fermat updates itself from the same files that people download, so `downloads_by_day` counts updates too, except for `Fermat-mac.dmg` and `Fermat-linux.deb`. Installs are in `installs_by_week`.

## When something new should be counted

Add its name to `FEATURES` in `src/reports.js`, and call `Fermat.share.count('name')` where it is used. When what is shared changes in kind, also change what `app/share.js`, `app/policy.js`, the README and the website say about it, and run `npm run policy`.
