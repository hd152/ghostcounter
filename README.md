# GhostCounter

Cookie-free web analytics for all your sites, in the spirit of GoatCounter. It
runs on one Cloudflare Worker and one D1 database, within the free plan.

- Any number of sites in one dashboard
- Visitors, views, pages, referrers, campaigns, countries, devices, browsers and
  systems, plus custom events
- No cookies and no stored IP addresses
- Works with single-page apps

## Run it locally

Needs Node.js 24 or later.

```sh
npm install
cp .dev.vars.example .dev.vars
npm run dev
```

Open the address it prints and sign in with `local-dev-password`. Local data
lives in `.cloudflare/state`; delete that folder to start over.

## Put it online

1. Sign in to Cloudflare and create the database:

   ```sh
   npx cf auth login
   npx cf d1 create --name ghostcounter
   ```

2. Copy the `uuid` it prints into `PRODUCTION_DATABASE` in
   `cloudflare.config.ts`. You can also set `TIMEZONE` there, which decides when
   a day starts.

3. Create the tables:

   ```sh
   npx cf d1 migrations apply <uuid>
   ```

4. Put a dashboard password of at least 12 characters in a file named
   `.env.secrets` (git ignores it). Stick to letters, digits and dashes:

   ```
   ADMIN_PASSWORD=choose-a-long-password
   ```

5. Deploy:

   ```sh
   npx cf deploy --secrets-file .env.secrets
   ```

Open the `workers.dev` address it prints, add a site, and paste the script it
gives you into that site's pages. Later deploys only need `npm run deploy`.

To use your own domain, add `domains: ["stats.example.com"]` next to `name` in
`cloudflare.config.ts` and deploy again. The domain has to be on Cloudflare.

## Tracking

```html
<script async src="https://YOUR-HOST/count.js" data-site="CODE"></script>
```

- **Events:** add `data-ghost-event="signup"` to anything clickable, or call
  `ghostcounter.event("signup")`.
- **Campaigns and sources:** links with `utm_campaign`, and `utm_source` or `ref`,
  are picked up automatically.
- **Ignore your own visits:** open your site once with `#ghostcounter-off` at the
  end of the address. `#ghostcounter-on` undoes it. This is per browser.
- **Without JavaScript:** use
  `<img src="https://YOUR-HOST/count?s=CODE&p=/this-page" alt="">`.
- **Testing on localhost:** add a site with the domain `localhost` and put
  `data-local` on the script tag.

Hits are only accepted from the site's own domain and its subdomains.

## What fits in the free plan

| Free limit per day            | What uses it                                                                                                |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------- |
| 100,000 database rows written | 2 per view (saving it, and clearing it out later) plus up to a few hundred per site for the nightly summary |
| 100,000 Worker requests       | 1 per view, plus dashboard use. `count.js` and the dashboard's files are free                               |
| 5 million database rows read  | About 20 per view for the nightly summary, and the same each time today's figures are refreshed             |

That is room for **roughly 45,000 views a day across all sites together**. The
limits are shared with anything else in your Cloudflare account. Past them,
Cloudflare refuses requests until midnight UTC: views in that time are lost, but
your sites and saved statistics are unaffected.

To stay inside the read limit, today's figures are reused for a while on busy
sites: about 2 minutes at 1,000 views a day, 17 minutes at 10,000. Below 100
views they are always live.

## How it works

- `/count` checks a hit and writes one row to `hits`.
- Every hour, a scheduled job summarises finished days into `stats`, which is
  kept forever, and deletes raw hits after a few days. Each day keeps its 100
  most common values per list; the rest are added up as "(other)".
- A visitor is a hash of IP address, browser and a random salt. The salt is
  deleted when the day ends, so visitors can't be recognised across days or sites.
  Someone who comes back tomorrow counts as a new visitor.

| Path              | Contents                                                   |
| ----------------- | ---------------------------------------------------------- |
| `src/`            | The Worker: `count.ts`, `api.ts`, `rollup.ts`, `auth.ts`   |
| `web/`            | The dashboard                                              |
| `public/count.js` | The tracking script                                        |
| `migrations/`     | Database tables                                            |
| `test/`           | Tests, including ones that hold database use to its budget |

`npm test` runs the tests and `npm run check` checks formatting, lint and types.
