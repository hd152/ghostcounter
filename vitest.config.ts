import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vite-plus";

export default defineConfig({
	plugins: [
		cloudflareTest(async () => ({
			config: true,
			miniflare: {
				bindings: {
					ADMIN_PASSWORD: "test-password-123",
					TIMEZONE: "UTC",
					TEST_MIGRATIONS: await readD1Migrations("migrations"),
				},
			},
		})),
	],
	test: { setupFiles: ["./test/setup.ts"] },
});
