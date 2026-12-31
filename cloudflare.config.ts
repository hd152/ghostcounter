import { bindings, defineConfig, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "ghostcounter",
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
			// Add the ID that `cf d1 create` prints: { name: ..., id: "..." }
			DB: bindings.d1({ name: "ghostcounter" }),
			// IANA time zone that decides when a day starts, e.g. "Europe/London".
			TIMEZONE: bindings.text("UTC"),
			// Dashboard password. At least 12 characters.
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
});
