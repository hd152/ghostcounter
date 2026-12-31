export interface Site {
	id: number;
	code: string;
	name: string;
	domain: string;
}

export interface Counts {
	views: number;
	visitors: number;
}

export interface Row extends Counts {
	key: string;
}

export interface Overview {
	from: string;
	to: string;
	today: string;
	sites: (Site & Counts & { trend: number[] })[];
}

export interface Stats {
	site: Site;
	from: string;
	to: string;
	today: string;
	asOf: number | null;
	previous: Counts | null;
	daily: (Counts & { date: string })[];
	hourly: Counts[];
	breakdowns: Record<
		"path" | "ref" | "campaign" | "browser" | "os" | "device" | "country" | "event",
		Row[]
	>;
}

export class ApiError extends Error {
	readonly status: number;
	constructor(status: number, message: string) {
		super(message);
		this.status = status;
	}
}

export async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
	let response: Response;
	try {
		response = await fetch(`/api${path}`, {
			method,
			body: body === undefined ? undefined : JSON.stringify(body),
		});
	} catch {
		throw new ApiError(0, "Can't reach the server. Check your connection.");
	}
	const data = (await response.json().catch(() => ({}))) as T & {
		error?: string;
	};
	if (!response.ok) {
		throw new ApiError(
			response.status,
			data.error ?? `The server answered with an error (${response.status}).`,
		);
	}
	return data;
}
