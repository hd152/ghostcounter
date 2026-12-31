import {
	createExecutionContext,
	waitOnExecutionContext,
} from "cloudflare:test";
import { env } from "cloudflare:workers";
import worker from "../src/index.ts";

export const ORIGIN = "https://stats.test";
export const CHROME =
	"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

export async function send(request: Request): Promise<Response> {
	const ctx = createExecutionContext();
	const response = await worker.fetch(
		request as Parameters<typeof worker.fetch>[0],
		env,
		ctx,
	);
	await waitOnExecutionContext(ctx);
	return response;
}

interface HitOptions {
	ip?: string;
	origin?: string | null;
	userAgent?: string;
	country?: string;
}

export function hit(
	params: Record<string, string>,
	options: HitOptions = {},
): Promise<Response> {
	const headers = new Headers({
		"User-Agent": options.userAgent ?? CHROME,
		"CF-Connecting-IP": options.ip ?? "192.0.2.1",
		"CF-IPCountry": options.country ?? "NL",
	});
	if (options.origin !== null) {
		headers.set("Origin", options.origin ?? "https://example.com");
	}
	return send(
		new Request(`${ORIGIN}/count?${new URLSearchParams(params)}`, {
			method: "POST",
			headers,
		}),
	);
}

let session: string | undefined;

export async function login(password = "test-password-123"): Promise<Response> {
	return send(
		new Request(`${ORIGIN}/api/login`, {
			method: "POST",
			headers: { Origin: ORIGIN },
			body: JSON.stringify({ password }),
		}),
	);
}

export async function api<T>(
	method: string,
	path: string,
	body?: unknown,
): Promise<{ status: number; body: T }> {
	session ??= (await login()).headers.get("Set-Cookie")!.split(";")[0]!;
	const response = await send(
		new Request(`${ORIGIN}/api${path}`, {
			method,
			headers: { Cookie: session, Origin: ORIGIN },
			body: body === undefined ? undefined : JSON.stringify(body),
		}),
	);
	return { status: response.status, body: await response.json() };
}

export interface TestSite {
	id: number;
	code: string;
}

export async function addSite(domain: string): Promise<TestSite> {
	const { body } = await api<TestSite>("POST", "/sites", { domain });
	return body;
}
