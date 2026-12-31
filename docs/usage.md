# Using GhostCounter

## The script

Choose **Settings** on a site's page to see its script again:

```html
<script async src="https://YOUR-HOST/count.js" data-site="CODE"></script>
```

It counts each page once it's visible, and each new address in a single-page app.
Only the path is counted: anything after `?` or `#` is left out, apart from the
sources and campaigns below.

A site also counts its subdomains. To see them apart, add each as a site of its own.

## Events

Count clicks by adding `data-ghost-event` to a link or button:

```html
<a href="/app.zip" data-ghost-event="download">Download</a>
```

Or count anything else from your own code:

```js
window.ghostcounter?.event("signup");
```

Events have a list of their own on the site's page and don't count as views.

## Campaigns and sources

The dashboard shows which site a visitor came from. For links in places that don't
say, such as an email, name the source yourself:

| Add to the link          | Shows up as           |
| ------------------------ | --------------------- |
| `?ref=newsletter`        | Referrer "newsletter" |
| `?utm_source=newsletter` | Referrer "newsletter" |
| `?utm_campaign=spring`   | Campaign "spring"     |

## Leave out your own visits

Open your site once with `#ghostcounter-off` at the end of the address, such as
`https://example.com/#ghostcounter-off`. That browser is no longer counted on that
site. `#ghostcounter-on` undoes it. Do this in each browser you use.

## Pages without JavaScript

```html
<img src="https://YOUR-HOST/count?s=CODE&p=/this-page" alt="" />
```

This works only if the page tells images which site they are on, which browsers do
unless the page has the referrer policy `no-referrer`.

## Test on localhost

Add a site with the domain `localhost`, and put `data-local` on its script:

```html
<script async src="https://YOUR-HOST/count.js" data-site="localhost" data-local></script>
```

## Reading the numbers

- **Visitors** are counted per day. Someone who comes back tomorrow counts again,
  because GhostCounter can't recognise them without a cookie.
- **Views** are every page view.
- **Today's figures** are live below 100 views a day. On busier sites they are
  reused for a while: about 2 minutes at 1,000 views, 17 minutes at 10,000.
- **"(other)"** adds up everything after the 100 most common values of a day.
- Known bots aren't counted.

## Deleting a site

**Settings**, then **Delete site**. It disappears at once, and its data is cleared
over the next hours.
