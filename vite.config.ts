import workersLint from "@cloudflare/oxlint-config/vite-plus";
import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite-plus";

export default defineConfig({
	plugins: [cloudflare()],
	fmt: { useTabs: true },
	lint: {
		extends: [workersLint],
		env: workersLint.env,
		ignorePatterns: workersLint.ignorePatterns,
		options: { typeAware: true, typeCheck: true },
		rules: {
			"typescript/array-type": "off",
			"typescript/no-non-null-assertion": "off",
			"typescript/no-unsafe-type-assertion": "off",
			"unicorn/consistent-function-scoping": "off",
			"quality/no-array-filter-map": "off",
			"quality/no-unsafe-dictionary-type": "off",
			"quality/no-unknown-returns": "off",
		},
		overrides: [
			{
				// Runs untyped, in visitors' browsers.
				files: ["public/**"],
				rules: { "no-console": "off", "typescript/unbound-method": "off" },
			},
			{
				// `import * as entrypoint` lets defineConfig infer the Worker's types.
				// cf only reads the entrypoint's path and doesn't load the module.
				files: ["cloudflare.config.ts"],
				rules: { "import/no-namespace": "off" },
			},
			{
				// Run from the command line.
				files: ["scripts/**"],
				rules: { "no-console": "off" },
			},
			{
				// Workers Logs captures console output from the Worker.
				files: ["src/**"],
				rules: {
					"no-console": ["error", { allow: ["log", "warn", "error"] }],
				},
			},
		],
	},
});
