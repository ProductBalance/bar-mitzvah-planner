# Bar mitzvah planner: rules for AI assistants

Private task planner for Jeff and his wife for Yonasan's bar mitzvah on May 22, 2027 (Shabbat Behar).

## Stack
* `public/index.html` is the whole front end. No build step, no dependencies.
* `api/*.js` are Vercel functions, each `export default { fetch }` through `route()` in `lib/http.js`.
* Data is in Upstash Redis (`lib/store.js`), with an in-memory stand-in locally. Email goes through Resend.
* `npm run dev`, `npm test`. Run the tests before sending any change.

## Rules
* Only `public/` is served. Never move private data there or set the output folder back to the root.
* Text people type is shown with `textContent` through `el()`. Never build HTML from it.
* Every API route except sign-in calls `requireMember` (or checks `CRON_SECRET`).
* Tasks are saved one field change at a time with `rev`, so two people editing don't overwrite each other.
* Deleting moves to the trash. Only the trash can delete for good.
* No email on Shabbat or yom tov (`YOM_TOV` in `lib/config.js`). Keep the two cron entries: together they hit 7 AM Israel time all year on Vercel's free plan.
* Secrets only in Vercel environment variables.
* No em dashes or en dashes in any text on the site or in emails.

## Decisions
* Two people sign in. SMS was left out for cost; add it later for urgent items only.
* Next step: vendor pages. A vendor gets a private link and sees only tasks where `vendorShare` is true: title, due date, status and `vendorNote`. Never `notes`, `comments` or budget.
* The budget and the Mishnah plan stay in the spreadsheet.
