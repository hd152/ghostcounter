// GhostCounter: <script async src="https://YOUR-HOST/count.js" data-site="CODE"></script>
// SPDX-License-Identifier: GPL-3.0-or-later · https://github.com/hd152/ghostcounter
// No cookies, nothing stored on the visitor's device unless they opt out.
(() => {
	const script = document.currentScript;
	const site = script?.dataset.site;
	if (!site) {
		console.warn("GhostCounter: the script tag needs a data-site attribute.");
		return;
	}
	const endpoint = new URL("/count", script.src);

	// Visit any page with #ghostcounter-off (or -on) to stop counting yourself.
	const storage = (action) => {
		try {
			return action(localStorage);
		} catch {
			return null;
		}
	};
	if (location.hash === "#ghostcounter-off") {
		storage((store) => store.setItem("ghostcounter", "off"));
	} else if (location.hash === "#ghostcounter-on") {
		storage((store) => store.removeItem("ghostcounter"));
	}

	const ignored = () =>
		navigator.webdriver ||
		window.top !== window ||
		!location.protocol.startsWith("http") ||
		(/^(localhost|127\.|\[::1\])/.test(location.hostname) && script.dataset.local === undefined) ||
		storage((store) => store.getItem("ghostcounter")) === "off";

	const send = (params) => {
		if (ignored()) {
			return;
		}
		const url = new URL(endpoint);
		url.search = new URLSearchParams({
			s: site,
			w: String(screen.width),
			...params,
		}).toString();
		fetch(url, { method: "POST", keepalive: true, credentials: "omit" }).catch(() => {});
	};

	let lastPath;
	const countPage = () => {
		if (location.pathname === lastPath) {
			return;
		}
		const first = lastPath === undefined;
		lastPath = location.pathname;
		const query = new URLSearchParams(location.search);
		send({
			p: lastPath,
			// Later pages of a single-page app were reached from within the site.
			r: first ? query.get("utm_source") || query.get("ref") || document.referrer : "",
			c: (first && query.get("utm_campaign")) || "",
		});
	};

	const countEvent = (name) => send({ p: String(name), e: "1" });
	window.ghostcounter = { event: countEvent };
	document.addEventListener("click", (event) => {
		const target = event.target.closest?.("[data-ghost-event]");
		if (target) {
			countEvent(target.dataset.ghostEvent);
		}
	});

	// Pages opened in the background or prerendered count once they're seen.
	const start = () => {
		if (document.visibilityState !== "visible" || document.prerendering) {
			return;
		}
		document.removeEventListener("visibilitychange", start);
		countPage();
		const { pushState } = history;
		history.pushState = function (...args) {
			pushState.apply(this, args);
			countPage();
		};
		addEventListener("popstate", countPage);
	};
	document.addEventListener("visibilitychange", start);
	start();
})();
