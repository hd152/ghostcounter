# GhostCounter

Cookie-free web analytics for all your sites, in the spirit of
[GoatCounter](https://www.goatcounter.com). You host it yourself on Cloudflare,
and it fits in Cloudflare's free plan.

![The dashboard for one site: visitors, views, a chart over 30 days, and lists of pages and referrers](docs/dashboard.png)

- **Many sites, one dashboard.** Add as many as you like.
- **What you'd expect to see:** visitors, views, pages, referrers, campaigns,
  countries, devices, browsers and systems, plus events of your own.
- **Private by design.** No cookies, no stored IP addresses, and visitors can't
  be followed from one day or site to the next.
- **One line to install on a site.** Works with single-page apps.
- **Free for most sites.** Room for roughly 45,000 views a day across all your
  sites together.

## Get started

You need a free [Cloudflare account](https://dash.cloudflare.com/sign-up) and
[Node.js](https://nodejs.org) 24 or 26, but no server. Follow the
**[install guide](docs/install.md)**.

To try it on your own computer first, without an account:

```sh
git clone https://github.com/hd152/ghostcounter.git
cd ghostcounter
npm install
npm run dev
```

Open the address it prints and sign in with `local-dev-password`.

## Documentation

- [Install guide](docs/install.md): put it online, use your own domain, update,
  back up, remove, and fix common problems
- [Using GhostCounter](docs/usage.md): events, campaigns, leaving out your own
  visits, pages without JavaScript
- [How it works](docs/how-it-works.md): what is stored, privacy, the free plan's
  limits, and the code
- [API](docs/api.md): read your statistics or manage sites from a script

## License

Copyright (C) 2026 Hans Davenport

GhostCounter is free software: you can redistribute it and/or modify it under the
terms of the GNU General Public License as published by the Free Software
Foundation, either version 3 of the License, or (at your option) any later
version. It is distributed in the hope that it will be useful, but WITHOUT ANY
WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A
PARTICULAR PURPOSE. See [LICENSE](LICENSE) for the full text.
