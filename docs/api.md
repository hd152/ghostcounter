# API

The dashboard uses this API, and your own scripts can too. Everything is JSON.
Errors have a matching status and look like `{ "error": "…" }`.

Every request except `GET` needs an `Origin` header with your GhostCounter address.

## Sign in

`POST /api/login` with `{ "password": "…" }` answers with a `gc_session` cookie that
lasts 30 days. Send it with every other request. Sign-in allows 10 tries a minute.

```sh
HOST=https://stats.example.com

curl -c cookies.txt -H "Origin: $HOST" -d '{"password":"YOUR-PASSWORD"}' $HOST/api/login
curl -b cookies.txt "$HOST/api/sites?days=7"
```

`cookies.txt` gives access to your dashboard, so delete it when you're done.
`POST /api/logout` clears the cookie in a browser.

## Sites

| Request                | What it does                                                             |
| ---------------------- | ------------------------------------------------------------------------ |
| `GET /api/sites`       | Lists all sites with their visitors and views, and visitors for each day |
| `POST /api/sites`      | Adds a site: `{ "domain": "example.com", "name": "My site" }`            |
| `PATCH /api/sites/ID`  | Changes a site. Send both `domain` and `name`                            |
| `DELETE /api/sites/ID` | Deletes a site and its statistics                                        |

`name` is optional and becomes the domain if left out. Adding or changing a site
answers with its `id`, `code`, `name` and `domain`. The code goes into `data-site` and
never changes.

## Statistics

`GET /api/sites/ID/stats` answers with:

| Field        | Contents                                                                                                         |
| ------------ | ---------------------------------------------------------------------------------------------------------------- |
| `daily`      | Views and visitors for each day                                                                                  |
| `hourly`     | Views and visitors for each hour of the day, over the whole period                                               |
| `previous`   | Totals of the period before, or `null` when they can't be compared                                               |
| `breakdowns` | Up to 50 rows each for `path`, `ref`, `campaign`, `browser`, `os`, `device`, `country` and `event`               |
| `asOf`       | When today's figures were worked out, in milliseconds since 1970, or `null` if the period has only finished days |

## Period

Both `GET` requests accept `?days=7` (up to 366, including today) or
`?from=2026-12-01&to=2026-12-31`. Without either, you get the last 30 days.
