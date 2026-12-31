import { ApiError, call } from "./api.ts";
import type { Overview, Row, Site, Stats } from "./api.ts";
import { sparkline, trafficChart } from "./chart.ts";
import type { Point } from "./chart.ts";
import { formatCount, formatShort, h } from "./dom.ts";

const app = document.querySelector<HTMLDivElement>("#app")!;
const PERIODS = [
	["1", "Today"],
	["7", "Last 7 days"],
	["30", "Last 30 days"],
	["90", "Last 90 days"],
	["365", "Last 12 months"],
] as const;
const ROWS_SHOWN = 10;

// ---- Address: #/ or #/sites/3, plus ?days=30 or ?from=…&to=…

interface Place {
	siteId: number | null;
	period: URLSearchParams;
}

function currentPlace(): Place {
	const [path = "", query] = location.hash.slice(1).split("?");
	const id = /^\/sites\/(\d+)$/.exec(path)?.[1];
	const period = new URLSearchParams(query);
	if (!period.has("days") && !period.has("from")) {
		period.set("days", "30");
	}
	return { siteId: id ? Number(id) : null, period };
}

function linkTo(siteId: number | null, period: URLSearchParams): string {
	return `#/${siteId === null ? "" : `sites/${siteId}`}?${period}`;
}

// ---- Shared pieces

function logo(): HTMLElement {
	return h("img", { src: "/favicon.svg", alt: "", width: 24, height: 24 });
}

function errorText(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/** Runs a form's action, showing progress on the button and any error below. */
function onSubmit(action: (form: FormData) => Promise<void>) {
	return async (event: SubmitEvent) => {
		event.preventDefault();
		const form = event.currentTarget as HTMLFormElement;
		const button = form.querySelector<HTMLButtonElement>("button[type=submit]")!;
		const message = form.querySelector<HTMLElement>(".error")!;
		button.disabled = true;
		message.textContent = "";
		try {
			await action(new FormData(form));
		} catch (error) {
			message.textContent = errorText(error);
		} finally {
			button.disabled = false;
		}
	};
}

function errorLine(): HTMLElement {
	return h("p", { class: "error", role: "alert" });
}

function openDialog(title: string, ...content: (Node | string)[]) {
	const dialog = h(
		"dialog",
		{ "aria-label": title, onclose: () => dialog.remove() },
		h(
			"div",
			{ class: "dialog-head" },
			h("h2", {}, title),
			h(
				"button",
				{ type: "button", class: "quiet", "aria-label": "Close", onclick: () => dialog.close() },
				"✕",
			),
		),
		...content,
	);
	document.body.append(dialog);
	dialog.showModal();
	return dialog;
}

function snippet(site: Site): HTMLElement {
	const code = `<script async src="${location.origin}/count.js" data-site="${site.code}"></script>`;
	const button = h(
		"button",
		{
			type: "button",
			onclick: async () => {
				await navigator.clipboard.writeText(code);
				button.textContent = "Copied";
				setTimeout(() => (button.textContent = "Copy"), 2000);
			},
		},
		"Copy",
	);
	return h(
		"div",
		{ class: "snippet" },
		h("p", {}, `Paste this into every page of ${site.domain}, just before </body>:`),
		h("div", { class: "code" }, h("code", {}, code), button),
	);
}

function siteFields(site?: Site): HTMLElement[] {
	return [
		h(
			"label",
			{},
			"Domain",
			h("input", {
				name: "domain",
				required: true,
				placeholder: "example.com",
				autocomplete: "off",
				autocapitalize: "none",
				spellcheck: "false",
				value: site?.domain,
			}),
			h("small", {}, "Only visits from this domain and its subdomains are counted."),
		),
		h(
			"label",
			{},
			"Name (optional)",
			h("input", { name: "name", maxlength: 100, autocomplete: "off", value: site?.name }),
		),
	];
}

function addSiteDialog(period: URLSearchParams): void {
	const dialog = openDialog(
		"Add a site",
		h(
			"form",
			{
				onsubmit: onSubmit(async (form) => {
					const site = await call<Site>("POST", "/sites", Object.fromEntries(form));
					dialog.close();
					location.hash = linkTo(site.id, period);
				}),
			},
			...siteFields(),
			errorLine(),
			h("button", { type: "submit", class: "primary" }, "Add site"),
		),
	);
}

function settingsDialog(site: Site, period: URLSearchParams): void {
	const dialog = openDialog(
		"Site settings",
		h(
			"form",
			{
				onsubmit: onSubmit(async (form) => {
					await call("PATCH", `/sites/${site.id}`, Object.fromEntries(form));
					dialog.close();
					await render();
				}),
			},
			...siteFields(site),
			errorLine(),
			h("button", { type: "submit", class: "primary" }, "Save"),
		),
		h("hr"),
		snippet(site),
		h("hr"),
		h(
			"form",
			{
				onsubmit: onSubmit(async () => {
					if (!confirm(`Delete ${site.name} and all of its statistics? This can't be undone.`)) {
						return;
					}
					await call("DELETE", `/sites/${site.id}`);
					dialog.close();
					location.hash = linkTo(null, period);
				}),
			},
			h("button", { type: "submit", class: "danger" }, "Delete site"),
			errorLine(),
		),
	);
}

function periodPicker(
	place: Place,
	range: { from: string; to: string; today: string },
): HTMLElement {
	const go = (period: URLSearchParams) => {
		location.hash = linkTo(place.siteId, period);
	};
	const custom = place.period.has("from");
	const dates = h(
		"span",
		{ class: "dates", hidden: !custom },
		...(["from", "to"] as const).map((name) =>
			h("input", {
				type: "date",
				name,
				value: range[name],
				max: range.today,
				"aria-label": name === "from" ? "First day" : "Last day",
				onchange: () => {
					const [from, to] = [...dates.querySelectorAll("input")].map((input) => input.value);
					if (from && to) {
						go(new URLSearchParams(from <= to ? { from, to } : { from: to, to: from }));
					}
				},
			}),
		),
	);
	const select = h(
		"select",
		{
			"aria-label": "Period",
			onchange: () => {
				if (select.value === "custom") {
					dates.hidden = false;
					dates.querySelector("input")!.focus();
				} else {
					go(new URLSearchParams({ days: select.value }));
				}
			},
		},
		...PERIODS.map(([value, label]) =>
			h("option", { value, selected: !custom && place.period.get("days") === value }, label),
		),
		h("option", { value: "custom", selected: custom }, "Custom range"),
	);
	return h("div", { class: "period" }, select, dates);
}

function signOutButton(): HTMLElement {
	return h(
		"button",
		{
			type: "button",
			class: "quiet",
			onclick: async () => {
				await call("POST", "/logout");
				showLogin();
			},
		},
		"Sign out",
	);
}

// ---- Pages

function showLogin(): void {
	document.title = "Sign in · GhostCounter";
	app.replaceChildren(
		h(
			"main",
			{ class: "login card" },
			h("h1", {}, logo(), "GhostCounter"),
			h(
				"form",
				{
					onsubmit: onSubmit(async (form) => {
						await call("POST", "/login", { password: form.get("password") });
						await render();
					}),
				},
				h(
					"label",
					{},
					"Password",
					h("input", {
						type: "password",
						name: "password",
						required: true,
						autofocus: true,
						autocomplete: "current-password",
					}),
				),
				errorLine(),
				h("button", { type: "submit", class: "primary" }, "Sign in"),
			),
		),
	);
	app.querySelector("input")!.focus();
}

function overviewPage(place: Place, data: Overview): Node[] {
	document.title = "GhostCounter";
	const add = () => addSiteDialog(place.period);
	const header = h(
		"header",
		{},
		h("h1", {}, logo(), "GhostCounter"),
		h("div", { class: "spacer" }),
		signOutButton(),
	);
	if (data.sites.length === 0) {
		return [
			header,
			h(
				"main",
				{ class: "card empty" },
				h("h2", {}, "Add your first site"),
				h(
					"p",
					{},
					"You'll get a one-line script to paste into its pages. You can add as many sites as you like.",
				),
				h("button", { type: "button", class: "primary", onclick: add }, "Add a site"),
			),
		];
	}
	const sum = (key: "views" | "visitors") =>
		data.sites.reduce((total, site) => total + site[key], 0);
	return [
		header,
		h(
			"div",
			{ class: "toolbar" },
			periodPicker(place, data),
			h("div", { class: "spacer" }),
			h("button", { type: "button", class: "primary", onclick: add }, "Add a site"),
		),
		h(
			"main",
			{ class: "card table-scroll" },
			h(
				"table",
				{ class: "sites" },
				h(
					"thead",
					{},
					h(
						"tr",
						{},
						h("th", {}, "Site"),
						h("th", { class: "trend" }, "Visitors over time"),
						h("th", {}, "Visitors"),
						h("th", {}, "Views"),
					),
				),
				h(
					"tbody",
					{},
					...data.sites.map((site) =>
						h(
							"tr",
							{},
							h(
								"td",
								{},
								h("a", { href: linkTo(site.id, place.period) }, site.name),
								site.name !== site.domain && h("small", {}, site.domain),
							),
							h("td", { class: "trend" }, sparkline(site.trend)),
							h("td", {}, formatCount(site.visitors)),
							h("td", {}, formatCount(site.views)),
						),
					),
				),
				data.sites.length > 1 &&
					h(
						"tfoot",
						{},
						h(
							"tr",
							{},
							h("td", {}, "All sites"),
							h("td", { class: "trend" }),
							h("td", {}, formatCount(sum("visitors"))),
							h("td", {}, formatCount(sum("views"))),
						),
					),
			),
		),
	];
}

function tile(label: string, value: number, before: number | undefined, note: string): HTMLElement {
	let delta: HTMLElement | false = false;
	if (before) {
		const change = Math.round((value / before - 1) * 100);
		const direction = change > 0 ? "up" : change < 0 ? "down" : "same";
		const arrow = { up: "▲ ", down: "▼ ", same: "" }[direction];
		delta = h(
			"div",
			{ class: `delta ${direction}` },
			`${arrow}${formatCount(Math.abs(change))}%`,
			h("span", {}, ` vs ${formatShort(before)} the period before`),
		);
	}
	return h(
		"div",
		{ class: "card tile", title: note },
		h("div", { class: "tile-label" }, label),
		h("div", { class: "tile-value" }, formatShort(value)),
		delta,
	);
}

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

function countryName(code: string): string {
	if (code === "T1") {
		return "Tor network";
	}
	try {
		return regionNames.of(code) ?? code;
	} catch {
		return code;
	}
}

function panel(
	title: string,
	rows: Row[],
	label: (key: string) => Node | string = (key) => key || "Unknown",
	countHeading = "Views",
): HTMLElement {
	const max = Math.max(1, ...rows.map((row) => row.views));
	const items = rows.map((row, index) => {
		const bar = h("span", { class: "bar" });
		bar.style.width = `${(row.views / max) * 100}%`;
		return h(
			"tr",
			{ hidden: index >= ROWS_SHOWN },
			h(
				"td",
				{},
				h(
					"div",
					{ class: "bar-cell" },
					bar,
					h("span", { class: "bar-label", title: row.key }, label(row.key)),
				),
			),
			h("td", {}, formatCount(row.visitors)),
			h("td", {}, formatCount(row.views)),
		);
	});
	const more = h(
		"button",
		{
			type: "button",
			class: "quiet more",
			onclick: () => {
				for (const item of items) {
					item.hidden = false;
				}
				more.remove();
			},
		},
		`Show ${rows.length - ROWS_SHOWN} more`,
	);
	return h(
		"section",
		{ class: "card panel" },
		h(
			"table",
			{},
			h(
				"thead",
				{},
				h(
					"tr",
					{},
					h("th", {}, h("h2", {}, title)),
					h("th", {}, "Visitors"),
					h("th", {}, countHeading),
				),
			),
			h("tbody", {}, ...items),
		),
		rows.length === 0 && h("p", { class: "none" }, "Nothing in this period"),
		rows.length > ROWS_SHOWN && more,
	);
}

function chartPoints(data: Stats): Point[] {
	if (data.daily.length === 1) {
		return data.hourly.map((counts, hour) => {
			const start = `${String(hour).padStart(2, "0")}:00`;
			return { ...counts, tick: start, label: start };
		});
	}
	const format = (options: Intl.DateTimeFormatOptions) =>
		new Intl.DateTimeFormat("en", { ...options, timeZone: "UTC" });
	const tick = format({ month: "short", day: "numeric" });
	const label = format({ weekday: "short", month: "short", day: "numeric", year: "numeric" });
	return data.daily.map((day) => {
		const date = new Date(day.date);
		return { ...day, tick: tick.format(date), label: label.format(date) };
	});
}

function sitePage(place: Place, data: Stats, sites: Site[]): Node[] {
	const { site, breakdowns } = data;
	document.title = `${site.name} · GhostCounter`;
	const views = data.daily.reduce((sum, day) => sum + day.views, 0);
	const visitors = data.daily.reduce((sum, day) => sum + day.visitors, 0);
	const switcher = h(
		"select",
		{
			"aria-label": "Site",
			class: "switcher",
			onchange: () => {
				location.hash = linkTo(Number(switcher.value), place.period);
			},
		},
		...sites.map(({ id, name }) => h("option", { value: id, selected: id === site.id }, name)),
	);
	const header = h(
		"header",
		{},
		h(
			"a",
			{
				href: linkTo(null, place.period),
				class: "home",
				"aria-label": "All sites",
				title: "All sites",
			},
			logo(),
		),
		switcher,
		h("div", { class: "spacer" }),
		h(
			"button",
			{ type: "button", class: "quiet", onclick: () => settingsDialog(site, place.period) },
			"Settings",
		),
		signOutButton(),
	);
	const age = data.asOf ? Math.round((Date.now() - data.asOf) / 60_000) : 0;
	const toolbar = h(
		"div",
		{ class: "toolbar" },
		periodPicker(place, data),
		age >= 1 && h("small", {}, `Today's figures are from ${age} min ago`),
	);
	if (views === 0 && breakdowns.event.length === 0) {
		return [
			header,
			toolbar,
			h(
				"main",
				{ class: "card empty" },
				h("h2", {}, "No visits in this period"),
				snippet(site),
				h(
					"p",
					{},
					"Visits show up here within a minute. Your own visits from localhost aren't counted.",
				),
			),
		];
	}
	const pathLabel = (key: string) =>
		key.startsWith("/")
			? h(
					"a",
					{ href: `https://${site.domain}${encodeURI(key)}`, target: "_blank", rel: "noreferrer" },
					key,
				)
			: key;
	const campaigns = breakdowns.campaign.filter((row) => row.key);
	return [
		header,
		toolbar,
		h(
			"main",
			{},
			h(
				"div",
				{ class: "tiles" },
				tile(
					"Visitors",
					visitors,
					data.previous?.visitors,
					"Each visitor counts once a day. Without cookies, someone who returns another day counts again.",
				),
				tile("Views", views, data.previous?.views, "Every page view."),
			),
			trafficChart(chartPoints(data), data.daily.length === 1 ? "hour" : "day"),
			h(
				"div",
				{ class: "panels" },
				panel("Pages", breakdowns.path, pathLabel),
				panel("Referrers", breakdowns.ref, (key) => key || "Direct or unknown"),
				breakdowns.event.length > 0 && panel("Events", breakdowns.event, undefined, "Times"),
				campaigns.length > 0 && panel("Campaigns", campaigns),
				panel("Countries", breakdowns.country, (key) => (key ? countryName(key) : "Unknown")),
				panel("Devices", breakdowns.device),
				panel("Browsers", breakdowns.browser),
				panel("Systems", breakdowns.os),
			),
		),
	];
}

let latest = 0;
let loadedAt = 0;

async function render(): Promise<void> {
	const request = ++latest;
	const place = currentPlace();
	app.classList.add("loading");
	try {
		let content: Node[];
		if (place.siteId === null) {
			content = overviewPage(place, await call<Overview>("GET", `/sites?${place.period}`));
		} else {
			const [stats, overview] = await Promise.all([
				call<Stats>("GET", `/sites/${place.siteId}/stats?${place.period}`),
				call<Overview>("GET", "/sites?days=1"),
			]);
			content = sitePage(place, stats, overview.sites);
		}
		// A newer request may have started while this one was loading.
		if (request === latest) {
			app.replaceChildren(...content);
			loadedAt = Date.now();
		}
	} catch (error) {
		if (request !== latest) {
			return;
		}
		if (error instanceof ApiError && error.status === 401) {
			showLogin();
			return;
		}
		app.replaceChildren(
			h(
				"main",
				{ class: "card empty" },
				h("h2", {}, "Couldn't load this page"),
				h("p", {}, errorText(error)),
				h(
					"button",
					{ type: "button", class: "primary", onclick: () => void render() },
					"Try again",
				),
				h("p", {}, h("a", { href: "#/" }, "All sites")),
			),
		);
	} finally {
		if (request === latest) {
			app.classList.remove("loading");
		}
	}
}

addEventListener("hashchange", () => void render());
document.addEventListener("visibilitychange", () => {
	const busy = document.querySelector("dialog, .login");
	if (document.visibilityState === "visible" && !busy && Date.now() - loadedAt > 60_000) {
		void render();
	}
});
void render();
