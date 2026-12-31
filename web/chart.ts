import type { Counts } from "./api.ts";
import { formatCount, formatShort, h, svg } from "./dom.ts";

export interface Point extends Counts {
	/** Short label for the axis. */
	tick: string;
	/** Full label for the tooltip and table. */
	label: string;
}

const HEIGHT = 240;
const MARGIN = { top: 12, right: 12, bottom: 26, left: 46 };
const SERIES = [
	{ key: "views", name: "Views" },
	{ key: "visitors", name: "Visitors" },
] as const;

/** A round step that splits the axis into at most four parts. */
function niceStep(max: number): number {
	const rough = Math.max(max, 1) / 4;
	const power = 10 ** Math.floor(Math.log10(rough));
	const step = [1, 2, 5, 10].find((n) => n * power >= rough)! * power;
	return Math.max(1, step);
}

function linePath(points: [number, number][]): string {
	const path = points
		.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`)
		.join("");
	// A lone point needs some length to show up, as a dot from the round cap.
	return points.length === 1 ? `${path}h0.01` : path;
}

export function trafficChart(points: Point[], unit: string): HTMLElement {
	const plot = h("div", { class: "plot" });
	const tooltip = h("div", { class: "tooltip", hidden: true });
	let active = -1;

	const draw = () => {
		const width = plot.clientWidth;
		if (width === 0) {
			return;
		}
		const innerWidth = width - MARGIN.left - MARGIN.right;
		const bottom = HEIGHT - MARGIN.bottom;
		const step = niceStep(Math.max(...points.map((point) => point.views)));
		const highest = Math.max(1, ...points.map((point) => point.views));
		const top = Math.ceil(highest / step) * step;
		const x = (i: number) =>
			MARGIN.left + (points.length > 1 ? (i / (points.length - 1)) * innerWidth : innerWidth / 2);
		const y = (value: number) => bottom - (value / top) * (bottom - MARGIN.top);

		const chart = svg("svg", {
			width,
			height: HEIGHT,
			role: "img",
			tabindex: 0,
			"aria-label": `Views and visitors per ${unit}. Use the arrow keys to read each ${unit}, or open the table below.`,
		});
		for (let value = 0; value <= top; value += step) {
			chart.append(
				svg("line", {
					class: value === 0 ? "baseline" : "grid",
					x1: MARGIN.left,
					x2: width - MARGIN.right,
					y1: y(value),
					y2: y(value),
				}),
				svg(
					"text",
					{ class: "tick", x: MARGIN.left - 8, y: y(value) + 4, "text-anchor": "end" },
					formatShort(value),
				),
			);
		}
		const every = Math.ceil(points.length / Math.max(2, Math.floor(innerWidth / 76)));
		points.forEach((point, i) => {
			// Counting back from the end keeps the most recent label in place.
			if ((points.length - 1 - i) % every === 0) {
				const last = i === points.length - 1;
				chart.append(
					svg(
						"text",
						{
							class: "tick",
							x: last ? width - MARGIN.right : x(i),
							y: HEIGHT - 6,
							"text-anchor": last ? "end" : "middle",
						},
						point.tick,
					),
				);
			}
		});
		for (const { key } of SERIES) {
			const line = points.map((point, i): [number, number] => [x(i), y(point[key])]);
			if (key === "views") {
				chart.append(
					svg("path", {
						class: "area",
						d: `${linePath(line)}L${x(points.length - 1)},${bottom}L${x(0)},${bottom}Z`,
					}),
				);
			}
			chart.append(svg("path", { class: `line ${key}`, d: linePath(line) }));
		}

		const crosshair = svg("line", {
			class: "crosshair",
			y1: MARGIN.top,
			y2: bottom,
			visibility: "hidden",
		});
		const dots = SERIES.map(({ key }) =>
			svg("circle", { class: `dot ${key}`, r: 4, visibility: "hidden" }),
		);
		chart.append(crosshair, ...dots);

		const show = (index: number) => {
			active = index;
			const point = points[index];
			const visibility = point ? "visible" : "hidden";
			crosshair.setAttribute("visibility", visibility);
			for (const dot of dots) {
				dot.setAttribute("visibility", visibility);
			}
			tooltip.hidden = !point;
			if (!point) {
				return;
			}
			crosshair.setAttribute("x1", String(x(index)));
			crosshair.setAttribute("x2", String(x(index)));
			SERIES.forEach(({ key }, i) => {
				dots[i]!.setAttribute("cx", String(x(index)));
				dots[i]!.setAttribute("cy", String(y(point[key])));
			});
			tooltip.replaceChildren(
				h("div", { class: "tooltip-title" }, point.label),
				...SERIES.map(({ key, name }) =>
					h(
						"div",
						{ class: "tooltip-row" },
						h("span", { class: `key ${key}` }),
						h("strong", {}, formatCount(point[key])),
						name.toLowerCase(),
					),
				),
			);
			const onLeft = x(index) > width / 2;
			const offset = onLeft ? -tooltip.offsetWidth - 12 : 12;
			tooltip.style.transform = `translate(${x(index) + offset}px, ${MARGIN.top}px)`;
		};

		chart.addEventListener("pointermove", (event) => {
			const ratio = (event.offsetX - MARGIN.left) / innerWidth;
			const index = Math.round(ratio * (points.length - 1));
			show(Math.min(points.length - 1, Math.max(0, index)));
		});
		chart.addEventListener("pointerleave", () => show(-1));
		chart.addEventListener("focus", () => {
			if (chart.matches(":focus-visible")) {
				show(points.length - 1);
			}
		});
		chart.addEventListener("blur", () => show(-1));
		chart.addEventListener("keydown", (event) => {
			const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
			if (move) {
				event.preventDefault();
				show(Math.min(points.length - 1, Math.max(0, active + move)));
			}
		});
		plot.replaceChildren(chart, tooltip);
		tooltip.hidden = true;
	};
	let drawnWidth = 0;
	new ResizeObserver(() => {
		if (plot.clientWidth !== drawnWidth) {
			drawnWidth = plot.clientWidth;
			draw();
		}
	}).observe(plot);

	return h(
		"section",
		{ class: "card chart" },
		h(
			"div",
			{ class: "legend" },
			...SERIES.map(({ key, name }) => h("span", {}, h("span", { class: `key ${key}` }), name)),
		),
		plot,
		h(
			"details",
			{},
			h("summary", {}, "Show as table"),
			h(
				"div",
				{ class: "table-scroll" },
				h(
					"table",
					{},
					h(
						"thead",
						{},
						h(
							"tr",
							{},
							h("th", {}, unit === "hour" ? "Hour" : "Day"),
							h("th", {}, "Visitors"),
							h("th", {}, "Views"),
						),
					),
					h(
						"tbody",
						{},
						...points
							.toReversed()
							.map((point) =>
								h(
									"tr",
									{},
									h("td", {}, point.label),
									h("td", {}, formatCount(point.visitors)),
									h("td", {}, formatCount(point.views)),
								),
							),
					),
				),
			),
		),
	);
}

export function sparkline(values: number[]): SVGSVGElement {
	const width = 140;
	const height = 32;
	const max = Math.max(1, ...values);
	const points = values.map((value, i): [number, number] => [
		values.length > 1 ? 2 + (i / (values.length - 1)) * (width - 4) : width / 2,
		height - 3 - (value / max) * (height - 6),
	]);
	const last = points.at(-1)!;
	return svg(
		"svg",
		{ class: "sparkline", width, height, viewBox: `0 0 ${width} ${height}`, "aria-hidden": "true" },
		svg("path", { class: "line muted", d: linePath(points) }),
		svg("circle", { class: "dot views", cx: last[0], cy: last[1], r: 2.5 }),
	);
}
