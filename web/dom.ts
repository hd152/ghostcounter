type Child = Node | string | number | null | undefined | false;
type Props = Record<string, unknown>;

const SVG_NS = "http://www.w3.org/2000/svg";

function fill(element: Element, props: Props, children: Child[]): void {
	for (const [name, value] of Object.entries(props)) {
		if (value === undefined || value === null || value === false) {
			continue;
		}
		if (name.startsWith("on") && typeof value === "function") {
			element.addEventListener(name.slice(2), value as EventListener);
		} else {
			element.setAttribute(name, value === true ? "" : String(value));
		}
	}
	// Strings become text nodes, so page paths and referrers can't inject HTML.
	element.append(
		...children
			.filter((child) => child !== null && child !== undefined && child !== false)
			.map((child) => (typeof child === "number" ? String(child) : child)),
	);
}

export function h<K extends keyof HTMLElementTagNameMap>(
	tag: K,
	props: Props = {},
	...children: Child[]
): HTMLElementTagNameMap[K] {
	const element = document.createElement(tag);
	fill(element, props, children);
	return element;
}

export function svg<K extends keyof SVGElementTagNameMap>(
	tag: K,
	props: Props = {},
	...children: Child[]
): SVGElementTagNameMap[K] {
	const element = document.createElementNS(SVG_NS, tag);
	fill(element, props, children);
	return element;
}

const full = new Intl.NumberFormat("en");
const compact = new Intl.NumberFormat("en", {
	notation: "compact",
	maximumFractionDigits: 1,
});

export function formatCount(value: number): string {
	return full.format(value);
}

export function formatShort(value: number): string {
	return value < 10_000 ? full.format(value) : compact.format(value);
}
