import { localTime } from "./time.ts";
import {
	deviceFromWidth,
	isBot,
	parseUserAgent,
	visitorHash,
} from "./visitor.ts";

const GIF = Uint8Array.from(
	atob("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"),
	(char) => char.charCodeAt(0),
);

type CachedSite = { id: number; domain: string } | null;

const SITE_TTL_MS = 60_000;
const siteCache = new Map<string, { site: CachedSite; expires: number }>();

async function findSite(db: D1Database, code: string): Promise<CachedSite> {
	const cached = siteCache.get(code);
	if (cached && cached.expires > Date.now()) {
		return cached.site;
	}
	const site = await db
		.prepare("SELECT id, domain FROM sites WHERE code = ? AND deleted = 0")
		.bind(code)
		.first<{ id: number; domain: string }>();
	if (siteCache.size > 500) {
		siteCache.clear();
	}
	siteCache.set(code, { site, expires: Date.now() + SITE_TTL_MS });
	return site;
}

function hostOf(url: string | null): string {
	if (!url || !URL.canParse(url)) {
		return "";
	}
	return new URL(url).hostname;
}

function belongsTo(host: string, domain: string): boolean {
	return host === domain || host.endsWith(`.${domain}`);
}

function clip(value: string | null, max: number): string {
	return (value ?? "").trim().slice(0, max);
}

function normalizePath(raw: string): string {
	const path = raw.startsWith("/") ? raw : `/${raw}`;
	return path.length > 1 ? path.replace(/\/+$/, "") || "/" : path;
}

function reply(request: Request, status: number): Response {
	const headers = {
		"Access-Control-Allow-Origin": "*",
		"Cache-Control": "no-store",
	};
	if (request.method === "GET") {
		return new Response(GIF, {
			status,
			headers: { ...headers, "Content-Type": "image/gif" },
		});
	}
	return new Response(null, { status, headers });
}

/**
 * Records a pageview. Query parameters: s = site code, p = path, r = referrer,
 * c = campaign, w = screen width, e = 1 for a custom event named by p.
 * POST is used by count.js; GET returns a pixel for pages without JavaScript.
 */
export async function handleCount(
	request: Request,
	env: Env,
	ctx: ExecutionContext,
): Promise<Response> {
	if (request.method !== "POST" && request.method !== "GET") {
		return reply(request, 405);
	}
	const params = new URL(request.url).searchParams;
	const userAgent = request.headers.get("User-Agent") ?? "";
	const name = clip(params.get("p"), 300);
	if (isBot(userAgent) || !name) {
		return reply(request, 200);
	}

	const site = await findSite(env.DB, clip(params.get("s"), 50));
	if (!site) {
		return reply(request, 404);
	}
	// Only accept hits sent from the site's own pages, so that others can't
	// skew the numbers by copying the snippet.
	const source = hostOf(
		request.headers.get("Origin") ?? request.headers.get("Referer"),
	);
	if (!belongsTo(source, site.domain)) {
		return reply(request, 403);
	}

	const { day, hour } = localTime(new Date(), env.TIMEZONE);
	const ip = request.headers.get("CF-Connecting-IP") ?? "";
	const visitor = await visitorHash(env.DB, day, site.id, ip, userAgent);
	const { success } = await env.HIT_LIMIT.limit({ key: String(visitor) });
	if (!success) {
		return reply(request, 429);
	}

	const isEvent = params.get("e") === "1";
	const rawRef = clip(params.get("r"), 500);
	const refHost = hostOf(rawRef).replace(/^www\./, "");
	// Not a URL: a source named in the link, such as ?ref=newsletter.
	const ref = refHost || (rawRef.includes("://") ? "" : rawRef.slice(0, 100));
	const { browser, os } = parseUserAgent(userAgent);
	const country = request.headers.get("CF-IPCountry") ?? "";
	const id = Number(
		crypto.getRandomValues(new BigUint64Array(1))[0]! >> 12n,
	);

	const insert = env.DB.prepare(
		"INSERT INTO hits (site_id, day, id, hour, visitor, event, path, ref, campaign, browser, os, device, country) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
	).bind(
		site.id,
		day,
		id,
		hour,
		visitor,
		isEvent ? 1 : 0,
		isEvent ? name : normalizePath(name),
		belongsTo(ref, site.domain) ? "" : ref,
		clip(params.get("c"), 100),
		browser,
		os,
		deviceFromWidth(Number(params.get("w"))),
		country === "XX" ? "" : country,
	);
	ctx.waitUntil(
		insert.run().catch((error: unknown) => {
			console.error({ message: "Could not save hit", error: String(error) });
		}),
	);
	return reply(request, 200);
}
