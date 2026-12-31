import { env } from "cloudflare:workers";
import { describe, expect, it } from "vite-plus/test";
import { KEYS_PER_DAY, OTHER, runMaintenance } from "../src/rollup.ts";
import { addSite, api, hit } from "./helpers.ts";
import type { TestSite } from "./helpers.ts";

interface Row {
	key: string;
	views: number;
	visitors: number;
}
interface Stats {
	daily: { date: string; views: number; visitors: number }[];
	hourly: { views: number; visitors: number }[];
	breakdowns: Record<string, Row[]>;
}

const DAY_MS = 86_400_000;
const today = Math.floor(Date.now() / DAY_MS);

function insertHits(site: TestSite, day: number, count: number, paths: number) {
	return env.DB.prepare(
		`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?3)
		INSERT INTO hits (site_id, day, id, hour, visitor, event, path, ref, campaign, browser, os, device, country)
		SELECT ?1, ?2, i, i % 24, i % 50, 0, '/p' || (i % ?4), '', '', 'Chrome', 'Windows', 'Desktop', 'NL' FROM n`,
	)
		.bind(site.id, day, count, paths)
		.run();
}

describe("stats", () => {
	it("gives the same numbers before and after the nightly summary", async () => {
		const site = await addSite("one.example");
		const from = { origin: "https://one.example" };
		await hit({ s: site.code, p: "/", w: "1920" }, { ...from, ip: "192.0.2.1" });
		await hit({ s: site.code, p: "/", w: "1920" }, { ...from, ip: "192.0.2.1" });
		await hit({ s: site.code, p: "/about", w: "400" }, { ...from, ip: "192.0.2.2" });
		await hit({ s: site.code, p: "signup", e: "1" }, { ...from, ip: "192.0.2.2" });

		const before = await api<Stats>("GET", `/sites/${site.id}/stats`);
		expect(before.body.daily.at(-1)).toMatchObject({ views: 3, visitors: 2 });
		expect(before.body.breakdowns.path).toEqual([
			{ key: "/", views: 2, visitors: 1 },
			{ key: "/about", views: 1, visitors: 1 },
		]);
		expect(before.body.breakdowns.event).toEqual([{ key: "signup", views: 1, visitors: 1 }]);

		await runMaintenance(env, new Date(Date.now() + DAY_MS));
		const after = await api<Stats>("GET", `/sites/${site.id}/stats`);
		expect({ ...after.body, asOf: 0 }).toEqual({ ...before.body, asOf: 0 });
	});

	it("reuses today's summary for busy sites instead of rereading hits", async () => {
		const quiet = await addSite("quiet.example");
		const busy = await addSite("hectic.example");
		const viewsToday = async (site: TestSite) =>
			(await api<Stats>("GET", `/sites/${site.id}/stats`)).body.daily.at(-1)?.views;
		await insertHits(quiet, today, 10, 2);
		await insertHits(busy, today, 1000, 2);
		expect([await viewsToday(quiet), await viewsToday(busy)]).toEqual([10, 1000]);

		await hit({ s: quiet.code, p: "/" }, { origin: "https://quiet.example" });
		await hit({ s: busy.code, p: "/" }, { origin: "https://hectic.example" });
		expect([await viewsToday(quiet), await viewsToday(busy)]).toEqual([11, 1000]);

		// Summarising the day must not count the saved copy a second time.
		await runMaintenance(env, new Date(Date.now() + DAY_MS));
		expect(await viewsToday(busy)).toBe(1001);
	});

	it("keeps sites separate in the overview", async () => {
		const a = await addSite("a.example");
		const b = await addSite("b.example");
		await hit({ s: a.code, p: "/" }, { origin: "https://a.example" });
		await insertHits(b, today - 1, 10, 2);
		const { body } = await api<{
			sites: { id: number; views: number; trend: number[] }[];
		}>("GET", "/sites");
		const views = (id: number) => body.sites.find((site) => site.id === id)?.views;
		expect(views(a.id)).toBe(1);
		// Days before the site existed count as summarised, so they're not read raw.
		expect(views(b.id)).toBe(0);
	});

	it("catches up on missed days, folds rare keys together and drops raw hits", async () => {
		const site = await addSite("busy.example");
		await env.DB.prepare("UPDATE sites SET rolled_through = ? WHERE id = ?")
			.bind(today - 6, site.id)
			.run();
		await insertHits(site, today - 5, 500, 250);
		await insertHits(site, today - 1, 20, 1);
		await runMaintenance(env, new Date());

		const { results } = await env.DB.prepare(
			"SELECT key, views FROM stats WHERE site_id = ? AND dim = 'path' AND day = ? ORDER BY views DESC",
		)
			.bind(site.id, today - 5)
			.all<Row>();
		expect(results).toHaveLength(KEYS_PER_DAY + 1);
		expect(results[0]).toEqual({ key: OTHER, views: 300 });

		const raw = await env.DB.prepare("SELECT DISTINCT day FROM hits WHERE site_id = ?")
			.bind(site.id)
			.all();
		expect(raw.results).toEqual([{ day: today - 1 }]);
	});

	it("deletes a site and, over time, its data", async () => {
		const site = await addSite("gone.example");
		await hit({ s: site.code, p: "/" }, { origin: "https://gone.example" });
		await api("DELETE", `/sites/${site.id}`);
		expect((await api("GET", `/sites/${site.id}/stats`)).status).toBe(404);
		// The code can be used again straight away.
		expect((await addSite("gone.example")).code).toBe(site.code);

		await runMaintenance(env, new Date());
		await runMaintenance(env, new Date());
		const left = await env.DB.prepare(
			"SELECT (SELECT COUNT(*) FROM hits WHERE site_id = ?1) + (SELECT COUNT(*) FROM sites WHERE id = ?1) AS n",
		)
			.bind(site.id)
			.first("n");
		expect(left).toBe(0);
	});

	it("ends today's hours at the current one", async () => {
		const site = await addSite("hours.example");
		const hours = async (query: string) =>
			(await api<Stats>("GET", `/sites/${site.id}/stats?${query}`)).body.hourly.length;
		expect(await hours("days=1")).toBe(new Date().getUTCHours() + 1);
		expect(await hours("from=2026-01-01&to=2026-01-01")).toBe(24);
	});

	it("rejects bad ranges", async () => {
		const site = await addSite("range.example");
		const status = async (query: string) =>
			(await api("GET", `/sites/${site.id}/stats?${query}`)).status;
		expect(await status("from=2026-02-30")).toBe(400);
		expect(await status("from=2026-05-02&to=2026-05-01")).toBe(400);
		expect(await status("from=2020-01-01&to=2026-01-01")).toBe(400);
	});
});
