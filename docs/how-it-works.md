# How it works

GhostCounter is one Cloudflare Worker and one D1 (SQLite) database. The dashboard
and `count.js` are static files, which Cloudflare serves without running the Worker.

- **`/count`** checks a visit and writes one row to `hits`. It accepts visits only
  from the site's own domain and its subdomains.
- **An hourly job** summarises finished days into `stats`, which is kept for good,
  and deletes the raw visits about three days later.
- **The dashboard** reads `stats` for past days and `hits` for today.

## What is stored

For each view:

- the page's path, or the event's name
- the referring site (its host name only) or the source named in the link
- the campaign named in the link
- browser, operating system, and whether it's a phone, tablet or desktop
- the country, which Cloudflare derives from the IP address
- the day and the hour
- a visitor number

The visitor number is a hash of the site, the IP address, the browser's user agent
and a random salt. The salt is new every day and deleted once the day is over. After
that, nobody can work out which address a number came from, and the same person has
another number on another day or another site.

After the raw visits are deleted, only daily totals are left.

GhostCounter sets no cookies on your sites. It stores something in a visitor's
browser only if they [switch off counting](usage.md#leave-out-your-own-visits). The
dashboard itself uses one cookie to keep you signed in for 30 days.

GhostCounter doesn't save IP addresses, but Cloudflare handles every request and its
logs can contain them for a short time. If your site has a privacy notice, mention
both. This is a description, not legal advice.

## What fits in the free plan

| Free limit per day            | What uses it                                                                                                |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------- |
| 100,000 database rows written | 2 per view (saving it, and clearing it out later) plus up to a few hundred per site for the nightly summary |
| 100,000 Worker requests       | 1 per view, plus dashboard use. `count.js` and the dashboard's files are free                               |
| 5 million database rows read  | About 20 per view for the nightly summary, and the same each time today's figures are refreshed             |

That is room for **roughly 45,000 views a day across all sites together**. The limits
are shared with anything else in your Cloudflare account. Past them, Cloudflare
refuses requests until midnight UTC: visits in that time are lost, but your sites and
saved statistics are unaffected.

## The code

| Path                   | Contents                                                   |
| ---------------------- | ---------------------------------------------------------- |
| `src/`                 | The Worker: `count.ts`, `api.ts`, `rollup.ts`, `auth.ts`   |
| `web/`                 | The dashboard                                              |
| `public/count.js`      | The tracking script                                        |
| `migrations/`          | Database tables                                            |
| `test/`                | Tests, including ones that hold database use to its budget |
| `cloudflare.config.ts` | What gets deployed                                         |
| `settings.json`        | Your own settings, not in git                              |

| Command          | What it does                      |
| ---------------- | --------------------------------- |
| `npm run dev`    | Runs everything on your computer  |
| `npm test`       | Runs the tests                    |
| `npm run check`  | Checks formatting, lint and types |
| `npm run format` | Fixes formatting                  |
| `npm run deploy` | Puts your version online          |

Local data lives in `.cloudflare/state`. Delete that folder to start over. The local
password is in `.dev.vars`.
