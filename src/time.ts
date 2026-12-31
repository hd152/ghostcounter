const DAY_MS = 86_400_000;

// Building a formatter is slow relative to the 10 ms CPU limit, so keep it.
const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
	let found = formatters.get(timeZone);
	if (!found) {
		found = new Intl.DateTimeFormat("en-US", {
			timeZone,
			hourCycle: "h23",
			year: "numeric",
			month: "numeric",
			day: "numeric",
			hour: "numeric",
		});
		formatters.set(timeZone, found);
	}
	return found;
}

/** The local calendar day (as days since 1970-01-01) and hour in a time zone. */
export function localTime(
	date: Date,
	timeZone: string,
): { day: number; hour: number } {
	const parts: Record<string, number> = {};
	for (const { type, value } of formatter(timeZone).formatToParts(date)) {
		parts[type] = Number(value);
	}
	return {
		day: Date.UTC(parts.year!, parts.month! - 1, parts.day) / DAY_MS,
		hour: parts.hour!,
	};
}

export function dayToIso(day: number): string {
	return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/** Parses YYYY-MM-DD, returning null for anything that isn't a real date. */
export function isoToDay(iso: string): number | null {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
		return null;
	}
	const day = Date.parse(`${iso}T00:00:00Z`) / DAY_MS;
	return Number.isInteger(day) && dayToIso(day) === iso ? day : null;
}
