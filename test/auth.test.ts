import { expect, it } from "vite-plus/test";
import { login, ORIGIN, send } from "./helpers.ts";

const get = (cookie: string) =>
	send(new Request(`${ORIGIN}/api/sites`, { headers: { Cookie: cookie } }));

it("requires a valid session", async () => {
	expect((await get("")).status).toBe(401);
	const forged = `gc_session=9999999999.${"0".repeat(64)}`;
	expect((await get(forged)).status).toBe(401);

	const cookie = (await login()).headers.get("Set-Cookie")!;
	expect(cookie).toContain("HttpOnly; SameSite=Strict");
	expect(cookie).toContain("Secure");
	const token = cookie.split(";")[0]!;
	expect((await get(token)).status).toBe(200);
	// Extending the expiry breaks the signature.
	expect((await get(token.replace(/=\d/, "=9"))).status).toBe(401);
});

it("rejects a wrong password and limits guessing", async () => {
	expect((await login("nope")).status).toBe(401);
	const statuses = await Promise.all(
		Array.from({ length: 15 }, async () => (await login("nope")).status),
	);
	expect(statuses).toContain(429);
});

it("rejects changes requested by other sites", async () => {
	const response = await send(
		new Request(`${ORIGIN}/api/login`, {
			method: "POST",
			headers: { Origin: "https://evil.example" },
			body: "{}",
		}),
	);
	expect(response.status).toBe(403);
});
