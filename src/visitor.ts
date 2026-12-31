const BOTS =
	/(?<!cu)bot|crawl|spider|slurp|headless|lighthouse|pingdom|uptime|monitor|preview|facebookexternalhit|curl|wget|python|java\/|go-http|node-fetch|axios|okhttp|scrapy|phantom/i;

const BROWSERS: [RegExp, string][] = [
	[/Edg(e|A|iOS)?\//, "Edge"],
	[/OPR\/|Opera/, "Opera"],
	[/SamsungBrowser\//, "Samsung Internet"],
	[/Firefox\/|FxiOS\//, "Firefox"],
	[/Chrome\/|CriOS\//, "Chrome"],
	[/Safari\//, "Safari"],
];

const SYSTEMS: [RegExp, string][] = [
	[/Windows/, "Windows"],
	[/Android/, "Android"],
	[/iPhone|iPad|iPod/, "iOS"],
	[/CrOS/, "ChromeOS"],
	[/Mac OS X|Macintosh/, "macOS"],
	[/Linux|X11/, "Linux"],
];

export function isBot(userAgent: string): boolean {
	return userAgent.length < 20 || BOTS.test(userAgent);
}

function firstMatch(rules: [RegExp, string][], text: string): string {
	return rules.find(([pattern]) => pattern.test(text))?.[1] ?? "Other";
}

export function parseUserAgent(userAgent: string): {
	browser: string;
	os: string;
} {
	return {
		browser: firstMatch(BROWSERS, userAgent),
		os: firstMatch(SYSTEMS, userAgent),
	};
}

export function deviceFromWidth(width: number): string {
	if (!(width > 0)) {
		return "";
	}
	if (width < 768) {
		return "Phone";
	}
	return width < 1200 ? "Tablet" : "Desktop";
}

let cachedSalt: { day: number; salt: string } | undefined;

async function saltFor(db: D1Database, day: number): Promise<string> {
	if (cachedSalt?.day !== day) {
		const [, row] = await db.batch<{ salt: string }>([
			db
				.prepare("INSERT OR IGNORE INTO salts (day, salt) VALUES (?, ?)")
				.bind(day, crypto.randomUUID()),
			db.prepare("SELECT salt FROM salts WHERE day = ?").bind(day),
		]);
		cachedSalt = { day, salt: row!.results[0]!.salt };
	}
	return cachedSalt.salt;
}

/**
 * Identifies a visitor for one day on one site without cookies. The daily salt
 * is random and later deleted, so the hash can't be traced back to an IP.
 */
export async function visitorHash(
	db: D1Database,
	day: number,
	siteId: number,
	ip: string,
	userAgent: string,
): Promise<number> {
	const salt = await saltFor(db, day);
	const digest = await crypto.subtle.digest(
		"SHA-256",
		new TextEncoder().encode([salt, siteId, ip, userAgent].join("\n")),
	);
	// 52 bits: the most that stays exact as a JavaScript number.
	return Number(new DataView(digest).getBigUint64(0) >> 12n);
}
