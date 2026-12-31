import { env } from "cloudflare:workers";
import { expect, it, vi } from "vite-plus/test";
import { liveSummary, runMaintenance } from "../src/rollup.ts";

// The free plan allows 100,000 row writes and 5 million row reads a day, and
// D1 fails outright beyond that. These guard the design that stays under it.

const INSERT = `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 1000)
	INSERT INTO hits SELECT ?, 1, i, i % 24, i % 300, 0, '/p' || (i % 20), 'r' || (i % 5), '', 'Chrome', 'Windows', 'Desktop', 'NL' FROM n`;

/** Runs `action` and adds up the rows D1 would bill for it. */
async function billed(action: () => Promise<unknown>) {
	const total = { read: 0, written: 0 };
	const add = <T extends D1Result>(result: T): T => {
		total.read += result.meta.rows_read;
		total.written += result.meta.rows_written;
		return result;
	};
	const statement = Object.getPrototypeOf(env.DB.prepare("SELECT 1")) as Record<
		"all" | "run",
		(this: unknown) => Promise<D1Result>
	>;
	const { all, run } = statement;
	const { batch } = env.DB;
	const spies = [
		vi.spyOn(statement, "all").mockImplementation(async function (this: unknown) {
			return add(await all.call(this));
		}),
		vi.spyOn(statement, "run").mockImplementation(async function (this: unknown) {
			return add(await run.call(this));
		}),
		vi.spyOn(env.DB, "batch").mockImplementation(async (statements) => {
			const results = await batch.call(env.DB, statements);
			return results.map(add) as never;
		}),
	];
	await action();
	for (const spy of spies) {
		spy.mockRestore();
	}
	return total;
}

it("writes one row per pageview", async () => {
	const { meta } = await env.DB.prepare(INSERT).bind(1).run();
	expect(meta.rows_written).toBe(1000);
});

it("reads at most 25 rows per hit for today's summary, then reuses it", async () => {
	await env.DB.prepare(INSERT).bind(2).run();
	const site = { id: 2, rolled_through: 0 };
	const first = await billed(() => liveSummary(env.DB, site));
	expect(first.read).toBeGreaterThan(1000);
	expect(first.read).toBeLessThan(25_000);
	expect(first.written).toBeLessThanOrEqual(2);

	const again = await billed(() => liveSummary(env.DB, site));
	expect(again).toEqual({ read: 0, written: 0 });
});

it("summarises a day of 1,000 hits in a few hundred writes", async () => {
	await env.DB.prepare(INSERT).bind(3).run();
	await env.DB.prepare("INSERT INTO sites VALUES (3, 'x', 'x', 'x', 1, 0, 0)").run();
	const cost = await billed(() => runMaintenance(env, new Date(2 * 86_400_000)));
	expect(cost.read).toBeLessThan(25_000);
	expect(cost.written).toBeGreaterThan(30);
	expect(cost.written).toBeLessThan(200);
});
