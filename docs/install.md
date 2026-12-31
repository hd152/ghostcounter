# Install guide

This puts your own copy of GhostCounter on Cloudflare. You don't need a server.

- [Before you start](#before-you-start)
- [Install](#install)
- [Use your own domain](#use-your-own-domain)
- [Change the password](#change-the-password)
- [Update](#update)
- [Back up and restore](#back-up-and-restore)
- [Remove](#remove)
- [Problems](#problems)

## Before you start

You need:

- A [Cloudflare account](https://dash.cloudflare.com/sign-up). The free plan is
  enough. Your websites can be hosted anywhere.
- [Node.js](https://nodejs.org) 24 (24.11 or later) or 26. Check with
  `node --version`.
- [Git](https://git-scm.com).

If you have never used Workers on your account, open
[Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages) in
the Cloudflare dashboard once. That gives your account its free `workers.dev`
address, which GhostCounter uses unless you have a domain of your own.

## Install

**1. Get the code.**

```sh
git clone https://github.com/hd152/ghostcounter.git
cd ghostcounter
npm install
```

npm may warn that some packages have install scripts. You can ignore that.

This also creates `settings.json`, which holds your own settings. Git ignores it,
so updates never overwrite it.

**2. Sign in to Cloudflare.** This opens your browser.

```sh
npx cf auth login
```

**3. Create the database.**

```sh
npx cf d1 create --name ghostcounter
```

It prints a `uuid`, such as `0f1e2d3c-…`. Open `settings.json` and paste it in as
`databaseId`. Set your time zone too, which decides when a day starts:

```json
{
	"databaseId": "PASTE-THE-UUID-HERE",
	"domain": "",
	"timezone": "Europe/London"
}
```

Time zones have names like `America/New_York`
([list](https://en.wikipedia.org/wiki/List_of_tz_database_time_zones)). Choose it
now: days that have already been counted aren't divided again if you change it
later.

**4. Create the tables,** with the same `uuid`:

```sh
npx cf d1 migrations apply PASTE-THE-UUID-HERE
```

**5. Choose a dashboard password.** Create a file named `.env.secrets` with this
line in it:

```
ADMIN_PASSWORD=choose-a-long-password
```

Anyone who finds your dashboard can try to guess it, so make it long: four or more
random words, for example. Five characters is the least it accepts. Use only
letters, digits and dashes, because some other characters have a special meaning in
this file. Git ignores the file.

**6. Put it online.**

```sh
npx cf deploy --secrets-file .env.secrets
```

It prints the address of your dashboard, such as
`https://ghostcounter.your-name.workers.dev`. A new address can take a minute to
start working.

**7. Add your first site.** Open the dashboard, sign in, choose **Add a site** and
enter its domain. You get a line like this:

```html
<script
	async
	src="https://ghostcounter.your-name.workers.dev/count.js"
	data-site="example-com"
></script>
```

Paste it into every page of that site, just before `</body>` or anywhere in
`<head>`. Most site builders have a box for this, often called "custom code",
"header scripts" or "footer scripts".

Visit the site, then reload the dashboard. Your visit should be there within a
minute. See [Using GhostCounter](usage.md) for events, campaigns and leaving out
your own visits.

## Use your own domain

With a domain that is on Cloudflare, in the same account, the dashboard can have an
address such as `stats.example.com`.

1. Pick a name that has no DNS record yet, and put it in `settings.json`:

   ```json
   "domain": "stats.example.com",
   ```

2. Deploy again:

   ```sh
   npm run deploy
   ```

Cloudflare adds the DNS record and the certificate. **The `workers.dev` address
stops working**, so change the script on your sites to the new address. It's
easiest to do this before you add the script to many pages. Your statistics are
kept.

## Change the password

Change it in `.env.secrets`, then run:

```sh
npx cf deploy --secrets-file .env.secrets
```

This signs out everyone who was signed in.

## Update

```sh
git pull
npm install
npx cf d1 migrations apply YOUR-DATABASE-UUID
npm run deploy
```

The third command changes the database if the new version needs it, and does
nothing otherwise. Your password stays as it is.

## Back up and restore

Cloudflare keeps the last 7 days of the database on the free plan. This puts it
back to how it was at a moment you choose, and **replaces everything counted since
then**:

```sh
npx cf d1 time-travel restore YOUR-DATABASE-UUID --timestamp "2026-12-31T08:00:00Z"
```

To save a copy on your computer, use Cloudflare's other tool, Wrangler, which asks
you to sign in separately:

```sh
npx wrangler d1 export ghostcounter --remote --output=ghostcounter.sql
```

Keep `settings.json` and `.env.secrets` somewhere safe too. If you lose them, `npx cf
d1 list` shows the database's `uuid` again, and you can choose a new password.

## Remove

Take the script off your sites first. Then:

```sh
npx cf workers delete ghostcounter
npx cf d1 delete YOUR-DATABASE-UUID
```

The second command deletes all your statistics.

## Problems

**My visits don't show up.** Check these in turn:

- The domain in the site's settings has to match the address of the page.
  Subdomains count too: `example.com` covers `blog.example.com`.
- `data-site` has to be the code the dashboard shows for that site.
- You may have [turned off counting](usage.md#leave-out-your-own-visits) in that
  browser, or a content blocker may be stopping the script. Try another browser.
- Pages opened from your disk or on `localhost` aren't counted.
  [Usage](usage.md#test-on-localhost) explains how to test there.
- If your site sends a `Content-Security-Policy` header, add your GhostCounter
  address to `script-src` and `connect-src`.

To see what happens, open your browser's developer tools on the page and look for a
request to `/count` in the Network tab:

| Answer     | Meaning                                                         |
| ---------- | --------------------------------------------------------------- |
| 200        | Received. Known bots also get this answer, but aren't counted   |
| 403        | The page isn't on the site's domain                             |
| 404        | No site has this code. A site you just added can take a minute  |
| 429        | More than 120 hits in a minute from one visitor                 |
| No request | The script is missing, blocked, or switched off in this browser |

**"Set the ADMIN_PASSWORD secret to at least 5 characters first."** The password
wasn't sent along. Run `npx cf deploy --secrets-file .env.secrets`.

**"Too many attempts."** Sign-in allows 10 tries a minute. Wait a minute.

**"Today's free Cloudflare database allowance is used up."** It starts again at
midnight UTC. See [the limits](how-it-works.md#what-fits-in-the-free-plan).

**The deploy can't find the database.** `databaseId` in `settings.json` is empty or
wrong. `npx cf d1 list` shows the right one.
