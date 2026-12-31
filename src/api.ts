import {
	clearSession,
	createSession,
	hasSession,
	passwordConfigured,
	passwordMatches,
} from "./auth.ts";
import { DIMS, liveSummary } from "./rollup.ts";
import { dayToIso, isoToDay, localTime } from "./time.ts";

const MAX_RANGE_DAYS = 366;
const ROWS_PER_LIST = 50;

interface Site {
	id: number;
	code: string;
	name: string;
	domain: string;
	created_day: number;
	rolled_through: number;
}

interface Counts {
	views: number;
	visitors: number;
}

class ApiError extends Error {
	readonly status: number;
	constructor(status: number, message: string) {
		super(message);
		this.status = status;
	}
}

function json(data: unknown, init?: ResponseInit): Response {
	const response = Response.json(data, init);
	response.headers.set("Cache-Control", "no-store");
	return response;
}

async function readBody(request: Request): Promise<Record<string, unknown>> {
	if (Number(request.headers.get("Content-Length") ?? 0) > 10_000) {
		throw new ApiError(413, "Request is too large.");
	}
	const body: unknown = await request.json().catch(() => null);
	if (typeof body !== "object" || body === null) {
		throw new ApiError(400, "Expected a JSON object.");
	}
	return body as Record<string, unknown>;
}

function parseSite(body: Record<string, unknown>): {
	name: string;
	domain: string;
} {
	const text = (key: string) => (typeof body[key] === "string" ? body[key].trim() : "");
	// Accept a pasted URL as well as a bare domain.
	const domain = text("domain")
		.toLowerCase()
		.replace(/^https?:\/\//, "")
		.replace(/[/:?#].*$/, "")
		.replace(/^www\./, "");
	if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*$/.test(domain) || domain.length > 253) {
		throw new ApiError(400, "Enter a domain such as example.com.");
	}
	return { domain, name: text("name").slice(0, 100) || domain };
}

function parseRange(params: URLSearchParams, today: number): { from: number; to: number } {
	const days = Number(params.get("days") ?? 0);
	if (Number.isInteger(days) && days >= 1 && days <= MAX_RANGE_DAYS) {
		return { from: today - days + 1, to: today };
	}
	const to = params.has("to") ? isoToDay(params.get("to")!) : today;
	const from = params.has("from") ? isoToDay(params.get("from")!) : today - 29;
	if (from === null || to === null || from > to) {
		throw new ApiError(400, "That date range isn't valid.");
	}
	if (to - from >= MAX_RANGE_DAYS) {
		throw new ApiError(400, "Choose a range of up to one year.");
	}
	return { from, to };
}

async function getSite(env: Env, id: number): Promise<Site> {
	const site = await env.DB.prepare(
		"SELECT id, code, name, domain, created_day, rolled_through FROM sites WHERE id = ? AND deleted = 0",
	)
		.bind(id)
		.first<Site>();
	if (!site) {
		throw new ApiError(404, "That site doesn't exist.");
	}
	return site;
}

function publicSite({ id, code, name, domain }: Site) {
	return { id, code, name, domain };
}

async function listSites(env: Env, params: URLSearchParams, today: number) {
	const { from, to } = parseRange(params, today);
	const [sites, past, live] = (await env.DB.batch([
		env.DB.prepare(
			"SELECT id, code, name, domain FROM sites WHERE deleted = 0 ORDER BY name COLLATE NOCASE",
		),
		env.DB.prepare(
			`SELECT t.site_id, t.day, t.views, t.visitors
			FROM sites s CROSS JOIN stats t ON t.site_id = s.id AND t.dim = 'total'
				AND t.day BETWEEN ? AND ?
			WHERE s.deleted = 0`,
		).bind(from, to),
		env.DB.prepare(
			`SELECT h.site_id, h.day, COUNT(*) AS views, COUNT(DISTINCT h.visitor) AS visitors
			FROM sites s CROSS JOIN hits h ON h.site_id = s.id
				AND h.day BETWEEN MAX(?, s.rolled_through + 1) AND ?
			WHERE s.deleted = 0 AND h.event = 0
			GROUP BY 1, 2`,
		).bind(from, to),
	])) as [
		D1Result<Site>,
		D1Result<Counts & { site_id: number; day: number }>,
		D1Result<Counts & { site_id: number; day: number }>,
	];

	const byId = new Map(
		sites.results.map((site) => [
			site.id,
			{
				...publicSite(site),
				views: 0,
				visitors: 0,
				trend: Array.from({ length: to - from + 1 }, () => 0),
			},
		]),
	);
	for (const row of [...past.results, ...live.results]) {
		const site = byId.get(row.site_id);
		if (site) {
			site.views += row.views;
			site.visitors += row.visitors;
			site.trend[row.day - from]! += row.visitors;
		}
	}
	return {
		from: dayToIso(from),
		to: dayToIso(to),
		today: dayToIso(today),
		sites: [...byId.values()],
	};
}

async function siteStats(
	env: Env,
	id: number,
	params: URLSearchParams,
	today: number,
	currentHour: number,
) {
	const { from, to } = parseRange(params, today);
	const site = await getSite(env, id);
	const length = to - from + 1;
	const live = to > site.rolled_through ? await liveSummary(env.DB, site) : null;
	const liveRows = (live?.rows ?? []).filter((row) => row.day >= from && row.day <= to);

	const lists = DIMS.filter((dim) => dim !== "total");
	const [totals, ...past] = await env.DB.batch<Counts & { dim: string; day: number; key: string }>([
		// Reaches back one period further, to compare against.
		env.DB.prepare(
			"SELECT day, views, visitors FROM stats WHERE site_id = ? AND dim = 'total' AND day BETWEEN ? AND ?",
		).bind(id, from - length, to),
		...lists.map((dim) =>
			env.DB.prepare(
				"SELECT key, SUM(views) AS views, SUM(visitors) AS visitors FROM stats WHERE site_id = ? AND dim = ? AND day BETWEEN ? AND ? GROUP BY key ORDER BY views DESC LIMIT 1000",
			).bind(id, dim, from, to),
		),
	]);

	const daily = Array.from({ length }, (_, index) => ({
		date: dayToIso(from + index),
		views: 0,
		visitors: 0,
	}));
	const previous = { views: 0, visitors: 0 };
	const liveTotals = liveRows.filter((row) => row.dim === "total");
	for (const row of [...totals!.results, ...liveTotals]) {
		const target = row.day < from ? previous : daily[row.day - from]!;
		target.views += row.views;
		target.visitors += row.visitors;
	}

	const merged = Object.fromEntries(
		lists.map((dim, index) => {
			const counts = new Map<string, Counts>();
			const rows = [...past[index]!.results, ...liveRows.filter((row) => row.dim === dim)];
			for (const { key, views, visitors } of rows) {
				const entry = counts.get(key) ?? { views: 0, visitors: 0 };
				entry.views += views;
				entry.visitors += visitors;
				counts.set(key, entry);
			}
			const sorted = [...counts]
				.map(([key, count]) => ({ key, ...count }))
				.toSorted((a, b) => b.views - a.views || (a.key < b.key ? -1 : 1));
			return [dim, dim === "hour" ? sorted : sorted.slice(0, ROWS_PER_LIST)];
		}),
	);

	const { hour, ...breakdowns } = merged;
	return {
		site: publicSite(site),
		from: dayToIso(from),
		to: dayToIso(to),
		today: dayToIso(today),
		asOf: live?.created ?? null,
		// Leave the comparison out when it would be unfair: the site is newer than
		// the earlier period, or today's few hours would be set against a full day.
		previous:
			site.created_day <= from - length && !(length === 1 && to === today) ? previous : null,
		daily,
		// Today stops at the current hour rather than dropping to zero.
		hourly: Array.from({ length: from === today ? currentHour + 1 : 24 }, (_, index) => {
			const key = String(index).padStart(2, "0");
			const found = hour!.find((row) => row.key === key);
			return { views: found?.views ?? 0, visitors: found?.visitors ?? 0 };
		}),
		breakdowns,
	};
}

async function createSite(env: Env, request: Request, today: number) {
	const { name, domain } = parseSite(await readBody(request));
	const base = domain.replaceAll(/[^a-z0-9]+/g, "-").slice(0, 40);
	const { results } = await env.DB.prepare(
		"SELECT code FROM sites WHERE code = ?1 OR code LIKE ?1 || '-%'",
	)
		.bind(base)
		.all<{ code: string }>();
	const taken = new Set(results.map((row) => row.code));
	let code = base;
	for (let suffix = 2; taken.has(code); suffix++) {
		code = `${base}-${suffix}`;
	}
	const site = await env.DB.prepare(
		"INSERT INTO sites (code, name, domain, created_day, rolled_through) VALUES (?, ?, ?, ?, ?) RETURNING id, code, name, domain",
	)
		.bind(code, name, domain, today, today - 1)
		.first<Site>();
	return publicSite(site!);
}

async function updateSite(env: Env, request: Request, id: number) {
	const { name, domain } = parseSite(await readBody(request));
	const site = await getSite(env, id);
	await env.DB.prepare("UPDATE sites SET name = ?, domain = ? WHERE id = ?")
		.bind(name, domain, id)
		.run();
	return publicSite({ ...site, name, domain });
}

async function deleteSite(env: Env, id: number) {
	await getSite(env, id);
	// Renaming frees the code; the hourly job removes the data.
	await env.DB.prepare("UPDATE sites SET deleted = 1, code = '~' || id WHERE id = ?")
		.bind(id)
		.run();
	return { ok: true };
}

async function login(request: Request, env: Env): Promise<Response> {
	if (!passwordConfigured(env)) {
		throw new ApiError(503, "Set the ADMIN_PASSWORD secret to at least 12 characters first.");
	}
	const ip = request.headers.get("CF-Connecting-IP") ?? "local";
	const { success } = await env.LOGIN_LIMIT.limit({ key: ip });
	if (!success) {
		throw new ApiError(429, "Too many attempts. Wait a minute and try again.");
	}
	const { password } = await readBody(request);
	if (typeof password !== "string" || !(await passwordMatches(env, password))) {
		throw new ApiError(401, "That password isn't right.");
	}
	return json({ ok: true }, { headers: { "Set-Cookie": await createSession(request, env) } });
}

async function route(request: Request, env: Env): Promise<Response> {
	const url = new URL(request.url);
	const { method } = request;
	const endpoint = `${method} ${url.pathname}`;

	// With the SameSite=Strict cookie, this stops other sites from sending
	// requests on the signed-in user's behalf.
	if (method !== "GET" && request.headers.get("Origin") !== url.origin) {
		throw new ApiError(403, "Request came from another site.");
	}
	if (endpoint === "POST /api/login") {
		return login(request, env);
	}
	if (endpoint === "POST /api/logout") {
		return json({ ok: true }, { headers: { "Set-Cookie": clearSession(request) } });
	}
	if (!passwordConfigured(env) || !(await hasSession(request, env))) {
		throw new ApiError(401, "Sign in to continue.");
	}

	const { day: today, hour } = localTime(new Date(), env.TIMEZONE);
	if (endpoint === "GET /api/sites") {
		return json(await listSites(env, url.searchParams, today));
	}
	if (endpoint === "POST /api/sites") {
		return json(await createSite(env, request, today), { status: 201 });
	}

	const match = /^\/api\/sites\/(\d{1,15})(\/stats)?$/.exec(url.pathname);
	if (match) {
		const id = Number(match[1]);
		if (match[2]) {
			if (method === "GET") {
				return json(await siteStats(env, id, url.searchParams, today, hour));
			}
		} else if (method === "PATCH") {
			return json(await updateSite(env, request, id));
		} else if (method === "DELETE") {
			return json(await deleteSite(env, id));
		}
	}
	throw new ApiError(404, "Not found.");
}

export async function handleApi(request: Request, env: Env): Promise<Response> {
	try {
		return await route(request, env);
	} catch (error) {
		if (error instanceof ApiError) {
			return json({ error: error.message }, { status: error.status });
		}
		const message = String(error);
		console.error({ message: "API request failed", error: message });
		if (message.includes("free tier daily")) {
			return json(
				{
					error:
						"Today's free Cloudflare database allowance is used up. It resets at midnight UTC.",
				},
				{ status: 503 },
			);
		}
		return json({ error: "Something went wrong." }, { status: 500 });
	}
}
