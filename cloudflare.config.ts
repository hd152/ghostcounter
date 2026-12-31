import { bindings, defineConfig, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };
// Your own values. Not in git: `npm install` creates it from settings.example.json.
import settings from "./settings.json" with { type: "json" };

// Only names a file under .cloudflare/ on this computer.
const LOCAL_DATABASE = "00000000-0000-4000-8000-000000000001";

export default defineConfig(({ mode }) => ({
	worker: {
		name: "ghostcounter",
		// Without a domain, the dashboard is at ghostcounter.<your-subdomain>.workers.dev.
		...(settings.domain && { domains: [settings.domain] }),
		compatibilityDate: "2026-12-17",
		entrypoint,
		// Static files (dashboard, count.js) never invoke the Worker, so they don't
		// use up the free plan's 100,000 requests a day. Only these paths do.
		assets: { runWorkerFirst: ["/api/*", "/count"] },
		triggers: [triggers.scheduled({ schedule: "5 * * * *" })],
		observability: {
			enabled: true,
			logs: { enabled: true },
			traces: { enabled: true, headSamplingRate: 0.05 },
			issues: { enabled: true },
		},
		env: {
			DB: bindings.d1({
				name: "ghostcounter",
				id: mode === "production" ? settings.databaseId : LOCAL_DATABASE,
			}),
			// IANA time zone that decides when a day starts, e.g. "Europe/London".
			TIMEZONE: bindings.text(settings.timezone),
			// Dashboard password. At least 5 characters.
			ADMIN_PASSWORD: bindings.secret(),
			HIT_LIMIT: bindings.rateLimit({
				namespace: "7301",
				simple: { limit: 120, period: 60 },
			}),
			LOGIN_LIMIT: bindings.rateLimit({
				namespace: "7302",
				simple: { limit: 10, period: 60 },
			}),
		},
	},
}));
