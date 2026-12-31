import { localTime } from "./time.ts";

/** Everything the dashboard breaks traffic down by. */
export const DIMS = [
	"total",
	"hour",
	"path",
	"ref",
	"campaign",
	"browser",
	"os",
	"device",
	"country",
	"event",
] as const;

/** Keys kept per dimension per day. The rest are added up as "(other)". */
export const KEYS_PER_DAY = 100;
export const OTHER = "(other)";

const RAW_DAYS_KEPT = 2;
const SITE_DAYS_PER_RUN = 40;
const PURGE_ROWS_PER_RUN = 2000;

/**
 * Summarises the raw hits chosen by `where` into (dim, day, key, views,
 * visitors). D1 bills this at about 20 row reads per hit, so call it sparingly.
 */
function summarizeHits(where: string): string {
	return `SELECT dim, day, CASE WHEN rank <= ${KEYS_PER_DAY} THEN key ELSE '${OTHER}' END AS key,
		SUM(views) AS views, SUM(visitors) AS visitors
	FROM (
		SELECT *, ROW_NUMBER() OVER (PARTITION BY dim, day ORDER BY views DESC, key) AS rank
		FROM (
			SELECT d.value AS dim, h.day AS day,
				CASE d.value
					WHEN 'total' THEN ''
					WHEN 'hour' THEN printf('%02d', h.hour)
					WHEN 'path' THEN h.path
					WHEN 'event' THEN h.path
					WHEN 'ref' THEN h.ref
					WHEN 'campaign' THEN h.campaign
					WHEN 'browser' THEN h.browser
					WHEN 'os' THEN h.os
					WHEN 'device' THEN h.device
					WHEN 'country' THEN h.country
				END AS key,
				COUNT(*) AS views, COUNT(DISTINCT h.visitor) AS visitors
			FROM hits h CROSS JOIN json_each('${JSON.stringify(DIMS)}') d
			WHERE ${where} AND h.event = (d.value = 'event')
			GROUP BY 1, 2, 3
		)
	)
	GROUP BY 1, 2, 3`;
}

const ROLLUP_SQL = `INSERT OR REPLACE INTO stats (site_id, dim, day, key, views, visitors)
	SELECT ?1, dim, day, key, views, visitors
	FROM (${summarizeHits("h.site_id = ?1 AND h.day = ?2")})`;

const LIVE_SQL = summarizeHits("h.site_id = ? AND h.day > ?");

export interface LiveRow {
	dim: string;
	day: number;
	key: string;
	views: number;
	visitors: number;
}

/**
 * How long a live summary is reused. Reading one costs rows in proportion to
 * the day's traffic, so busier sites refresh less often: 1,000 views a day
 * gives 100 seconds, 10,000 gives 17 minutes. Quiet sites are always live.
 */
function liveLifetimeMs(views: number): number {
	return views < 100 ? 0 : views * 100;
}

/** The summary of days that aren't in `stats` yet, normally just today. */
export async function liveSummary(
	db: D1Database,
	site: { id: number; rolled_through: number },
): Promise<{ rows: LiveRow[]; created: number }> {
	const now = Date.now();
	const saved = await db
		.prepare(
			"SELECT created, data FROM live WHERE site_id = ? AND rolled_through = ? AND expires > ?",
		)
		.bind(site.id, site.rolled_through, now)
		.first<{ created: number; data: string }>();
	if (saved) {
		return {
			rows: JSON.parse(saved.data) as LiveRow[],
			created: saved.created,
		};
	}

	const { results: rows } = await db
		.prepare(LIVE_SQL)
		.bind(site.id, site.rolled_through)
		.all<LiveRow>();
	const views = rows
		.filter((row) => row.dim === "total" || row.dim === "event")
		.reduce((sum, row) => sum + row.views, 0);
	const lifetime = liveLifetimeMs(views);
	if (lifetime > 0) {
		await db
			.prepare(
				"INSERT OR REPLACE INTO live (site_id, rolled_through, created, expires, data) VALUES (?, ?, ?, ?, ?)",
			)
			.bind(
				site.id,
				site.rolled_through,
				now,
				now + lifetime,
				JSON.stringify(rows),
			)
			.run();
	}
	return { rows, created: now };
}

/** Hourly job: summarise finished days, then clear out what's no longer needed. */
export async function runMaintenance(env: Env, now: Date): Promise<void> {
	const db = env.DB;
	const today = localTime(now, env.TIMEZONE).day;

	const { results: behind } = await db
		.prepare(
			"SELECT id, rolled_through FROM sites WHERE deleted = 0 AND rolled_through < ? ORDER BY rolled_through",
		)
		.bind(today - 1)
		.all<{ id: number; rolled_through: number }>();

	let budget = SITE_DAYS_PER_RUN;
	for (const site of behind) {
		for (
			let day = site.rolled_through + 1;
			day < today && budget > 0;
			day++, budget--
		) {
			// A batch is a transaction, so a failed run is simply retried next hour.
			// oxlint-disable-next-line no-await-in-loop -- days must finish in order
			await db.batch([
				db.prepare(ROLLUP_SQL).bind(site.id, day),
				db
					.prepare("UPDATE sites SET rolled_through = ? WHERE id = ?")
					.bind(day, site.id),
				db
					.prepare("DELETE FROM hits WHERE site_id = ? AND day <= ?")
					.bind(site.id, day - RAW_DAYS_KEPT),
			]);
		}
	}

	await db.prepare("DELETE FROM salts WHERE day < ?").bind(today).run();
	await purgeDeletedSite(db);
}

/** Deleting counts towards the daily write limit, so do it a bit at a time. */
async function purgeDeletedSite(db: D1Database): Promise<void> {
	const site = await db
		.prepare("SELECT id FROM sites WHERE deleted = 1 LIMIT 1")
		.first<{ id: number }>();
	if (!site) {
		return;
	}
	const removed = await db.batch([
		db
			.prepare(
				"DELETE FROM hits WHERE site_id = ?1 AND (day, id) IN (SELECT day, id FROM hits WHERE site_id = ?1 LIMIT ?2)",
			)
			.bind(site.id, PURGE_ROWS_PER_RUN),
		db
			.prepare(
				"DELETE FROM stats WHERE site_id = ?1 AND (dim, day, key) IN (SELECT dim, day, key FROM stats WHERE site_id = ?1 LIMIT ?2)",
			)
			.bind(site.id, PURGE_ROWS_PER_RUN),
	]);
	if (removed.every((result) => result.meta.changes === 0)) {
		await db.batch([
			db.prepare("DELETE FROM live WHERE site_id = ?").bind(site.id),
			db.prepare("DELETE FROM sites WHERE id = ?").bind(site.id),
		]);
	}
}
