# Bar mitzvah planner

A private task planner for two people: This week, Board, Timeline, All tasks, and email reminders.
It follows "Our web project workflow". No build step and no packages to install.

One difference from our other projects: the page lives in `public/`, not in the root. Vercel then serves only that folder, so the task list in `lib/seed.js` can't be opened from the web.

## Try it on your PC

    npm test
    npm run dev

Open http://localhost:3000 and sign in with `jeff@example.test` / `localhost-only-1` or `erin@example.test` / `localhost-only-2`. Changes reset when you restart. Emails are printed in the terminal, not sent.

## Put it online (once)

1. **GitHub:** create a private repo named `bar-mitzvah-planner` under your personal account, with no README. In this folder run `git init -b main`, `git add .`, `git commit -m "First version"`, then the two lines GitHub shows (`git remote add origin ...` and `git push -u origin main`).
2. **Vercel:** Add New > Project, import the repo, Framework Preset **Other**, no overrides, Deploy.
3. **Database:** Storage > Upstash for Redis > connect to **Production**.
4. **Email:** create a Resend account. Under Domains, add `jefflessin.com` (or a subdomain such as `mail.jefflessin.com`) and add the DNS records it shows wherever that domain's DNS is managed. When it says Verified, create an API key with sending access.
5. **Settings > Environment Variables** in Vercel, for Production:

| Name | Value |
| --- | --- |
| `MEMBER1_NAME`, `MEMBER1_EMAIL`, `MEMBER1_PASSWORD` | You. The password needs 12 characters or more. |
| `MEMBER2_NAME`, `MEMBER2_EMAIL`, `MEMBER2_PASSWORD` | Your wife |
| `SESSION_SECRET` | A long random value, 24 characters or more |
| `CRON_SECRET` | A different long random value, 16 characters or more |
| `RESEND_API_KEY` | From Resend |
| `EMAIL_FROM` | `Bar mitzvah planner <planner@jefflessin.com>`, using the domain you verified |
| `SITE_URL` | The site's address, for the links in emails |

   To make a random value: `node -e "console.log(crypto.randomUUID()+crypto.randomUUID())"`

6. **Redeploy** (Deployments > the latest > Redeploy) so it picks up the database and variables.
7. **Check:** sign in, open Settings, press "Send me a test email". Then open `/lib/seed.js` on the live site: it must say 404.

To use a nicer address, add a domain such as `barmitzvah.jefflessin.com` in Vercel > Settings > Domains, then update `SITE_URL` and redeploy.

## Good to know

* The 66 tasks load the first time someone signs in. After that the site is the source of truth, not the spreadsheet's Checklist tab.
* Reminders go out between 7 and 8 AM Israel time, summer and winter. None on Shabbat or yom tov.
* To change a password, change its variable in Vercel and redeploy. That also signs the person out everywhere.
* If an email doesn't arrive, look at Vercel > Logs for `/api/remind`, and at Resend > Emails.
