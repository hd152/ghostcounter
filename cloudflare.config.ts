import { bindings, defineConfig, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

// Paste the ID that `npx cf d1 create --name ghostcounter` prints.
const PRODUCTION_DATABASE = "b14df252-c120-45ee-9ce1-da485ea24306";
// Only names a file under .cloudflare/ on this computer.
const LOCAL_DATABASE = "00000000-0000-4000-8000-000000000001";

export default defineConfig(({ mode }) => ({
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
			DB: bindings.d1({
				name: "ghostcounter",
				id: mode === "production" ? PRODUCTION_DATABASE : LOCAL_DATABASE,
			}),
			// IANA time zone that decides when a day starts, e.g. "Europe/London".
			TIMEZONE: bindings.text("America/Los_Angeles"),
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
}));
