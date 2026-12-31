import { describe, expect, it } from "vite-plus/test";
import { dayToIso, isoToDay, localTime } from "../src/time.ts";
import { deviceFromWidth, isBot, parseUserAgent } from "../src/visitor.ts";

describe("localTime", () => {
	it("follows the time zone, including daylight saving", () => {
		const local = (iso: string, zone: string) => {
			const { day, hour } = localTime(new Date(iso), zone);
			return `${dayToIso(day)} ${hour}`;
		};
		expect(local("2026-07-01T23:30:00Z", "Europe/London")).toBe("2026-07-02 0");
		expect(local("2026-01-01T23:30:00Z", "Europe/London")).toBe("2026-01-01 23");
		expect(local("2026-01-01T02:00:00Z", "America/New_York")).toBe("2025-12-31 21");
	});
	it("rejects dates that don't exist", () => {
		expect(isoToDay("2026-02-30")).toBeNull();
		expect(isoToDay("nope")).toBeNull();
		expect(isoToDay("1970-01-02")).toBe(1);
	});
});

describe("user agents", () => {
	it.each([
		[
			"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
			"Safari",
			"macOS",
		],
		[
			"Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0 Mobile/15E148 Safari/604.1",
			"Chrome",
			"iOS",
		],
		[
			"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0",
			"Edge",
			"Windows",
		],
		[
			"Mozilla/5.0 (Linux; Android 15; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36",
			"Samsung Internet",
			"Android",
		],
	])("recognises %s", (userAgent, browser, os) => {
		expect(parseUserAgent(userAgent)).toEqual({ browser, os });
		expect(isBot(userAgent)).toBe(false);
	});
	it("spots bots but not Cubot phones", () => {
		expect(isBot("Mozilla/5.0 (compatible; bingbot/2.0)")).toBe(true);
		expect(isBot("Mozilla/5.0 (Linux; Android 10; CUBOT X30) Chrome/140")).toBe(false);
	});
	it("groups screen widths", () => {
		expect([390, 820, 1920, 0, Number.NaN].map(deviceFromWidth)).toEqual([
			"Phone",
			"Tablet",
			"Desktop",
			"",
			"",
		]);
	});
});
