import { env } from "cloudflare:workers";
import { describe, expect, it } from "vite-plus/test";
import { addSite, hit, ORIGIN, send } from "./helpers.ts";

async function savedHits(siteId: number) {
	const { results } = await env.DB.prepare(
		"SELECT * FROM hits WHERE site_id = ? ORDER BY path",
	)
		.bind(siteId)
		.all();
	return results;
}

describe("/count", () => {
	it("saves a pageview with parsed details", async () => {
		const site = await addSite("example.com");
		const response = await hit({
			s: site.code,
			p: "/blog/post/",
			r: "https://www.google.com/search?q=x",
			c: "spring",
			w: "390",
		});
		expect(response.status).toBe(200);
		expect(await savedHits(site.id)).toMatchObject([
			{
				path: "/blog/post",
				ref: "google.com",
				campaign: "spring",
				browser: "Chrome",
				os: "Windows",
				device: "Phone",
				country: "NL",
				event: 0,
			},
		]);
	});

	it("accepts subdomains and drops referrers from the site itself", async () => {
		const site = await addSite("shop.example");
		await hit(
			{ s: site.code, p: "/", r: "https://shop.example/cart" },
			{ origin: "https://www.shop.example" },
		);
		expect(await savedHits(site.id)).toMatchObject([{ ref: "" }]);
	});

	it("keeps sources that are named in the link", async () => {
		const site = await addSite("named.example");
		await hit(
			{ s: site.code, p: "/", r: "newsletter" },
			{ origin: "https://named.example" },
		);
		expect(await savedHits(site.id)).toMatchObject([{ ref: "newsletter" }]);
	});

	it("ignores bots, other origins and unknown sites", async () => {
		const site = await addSite("strict.example");
		const good = { origin: "https://strict.example" };
		const params = { s: site.code, p: "/" };

		await hit(params, { ...good, userAgent: "Mozilla/5.0 (compatible; Googlebot/2.1)" });
		await hit(params, { ...good, userAgent: "" });
		expect((await hit(params, { origin: "https://evil.example" })).status).toBe(403);
		expect((await hit(params, { origin: "https://notstrict.example" })).status).toBe(403);
		expect((await hit(params, { origin: null })).status).toBe(403);
		expect((await hit({ s: "missing", p: "/" }, good)).status).toBe(404);
		expect(await savedHits(site.id)).toEqual([]);
	});

	it("counts through the image pixel using the Referer", async () => {
		const site = await addSite("pixel.example");
		const response = await send(
			new Request(`${ORIGIN}/count?s=${site.code}&p=/amp`, {
				headers: {
					Referer: "https://pixel.example/amp",
					"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) Firefox/140.0",
				},
			}),
		);
		expect(response.headers.get("Content-Type")).toBe("image/gif");
		expect(await savedHits(site.id)).toMatchObject([
			{ path: "/amp", browser: "Firefox", os: "Linux" },
		]);
	});

	it("limits how fast one visitor can add hits", async () => {
		const site = await addSite("flood.example");
		const options = { origin: "https://flood.example", ip: "198.51.100.9" };
		const responses = await Promise.all(
			Array.from({ length: 150 }, (_, i) =>
				hit({ s: site.code, p: `/${i}` }, options),
			),
		);
		expect(responses.some((response) => response.status === 429)).toBe(true);
		expect((await savedHits(site.id)).length).toBeLessThanOrEqual(120);
	});

	it("never stores the IP address", async () => {
		const site = await addSite("private.example");
		await hit(
			{ s: site.code, p: "/" },
			{ origin: "https://private.example", ip: "203.0.113.77" },
		);
		expect(JSON.stringify(await savedHits(site.id))).not.toContain("203.0.113");
	});
});
