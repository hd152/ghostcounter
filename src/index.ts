import { handleApi } from "./api.ts";
import { handleCount } from "./count.ts";
import { runMaintenance } from "./rollup.ts";

export default {
	async fetch(request, env, ctx): Promise<Response> {
		const { pathname } = new URL(request.url);
		if (pathname === "/count") {
			return handleCount(request, env, ctx);
		}
		if (pathname.startsWith("/api/")) {
			return handleApi(request, env);
		}
		return new Response("Not found", { status: 404 });
	},
	async scheduled(controller, env): Promise<void> {
		await runMaintenance(env, new Date(controller.scheduledTime));
	},
} satisfies ExportedHandler<Env>;
