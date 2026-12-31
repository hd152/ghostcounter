const COOKIE = "gc_session";
const SESSION_SECONDS = 30 * 86_400;
const MIN_PASSWORD_LENGTH = 12;

const encoder = new TextEncoder();

export function passwordConfigured(env: Env): boolean {
	return (env.ADMIN_PASSWORD ?? "").length >= MIN_PASSWORD_LENGTH;
}

export async function passwordMatches(
	env: Env,
	attempt: string,
): Promise<boolean> {
	// Hashing first gives equal lengths, which timingSafeEqual requires.
	const [expected, actual] = await Promise.all(
		[env.ADMIN_PASSWORD, attempt].map((text) =>
			crypto.subtle.digest("SHA-256", encoder.encode(text)),
		),
	);
	return crypto.subtle.timingSafeEqual(expected!, actual!);
}

// Keyed by the password, so changing it signs everyone out.
function sessionKey(env: Env): Promise<CryptoKey> {
	return crypto.subtle.importKey(
		"raw",
		encoder.encode(`ghostcounter-session:${env.ADMIN_PASSWORD}`),
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign", "verify"],
	);
}

function cookie(request: Request, value: string, maxAge: number): string {
	const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
	return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}

export async function createSession(
	request: Request,
	env: Env,
): Promise<string> {
	const expires = String(Math.floor(Date.now() / 1000) + SESSION_SECONDS);
	const signature = await crypto.subtle.sign(
		"HMAC",
		await sessionKey(env),
		encoder.encode(expires),
	);
	const token = `${expires}.${new Uint8Array(signature).toHex()}`;
	return cookie(request, token, SESSION_SECONDS);
}

export function clearSession(request: Request): string {
	return cookie(request, "", 0);
}

export async function hasSession(request: Request, env: Env): Promise<boolean> {
	const match = /(?:^|;\s*)gc_session=(\d+)\.([0-9a-f]{64})(?:;|$)/.exec(
		request.headers.get("Cookie") ?? "",
	);
	if (!match || Number(match[1]) < Date.now() / 1000) {
		return false;
	}
	return crypto.subtle.verify(
		"HMAC",
		await sessionKey(env),
		Uint8Array.fromHex(match[2]!),
		encoder.encode(match[1]),
	);
}
