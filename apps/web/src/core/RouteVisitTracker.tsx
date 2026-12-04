import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { api } from "./api.js";

function getOrCreateSessionId(): string {
	try {
		const existing = sessionStorage.getItem("gp_visit_session_id");
		if (existing) return existing;
		const id = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `sess-${Date.now()}`;
		sessionStorage.setItem("gp_visit_session_id", id);
		return id;
	} catch {
		return `sess-${Date.now()}`;
	}
}

function detectBrowser(): string {
	const ua = navigator.userAgent;
	if (/Edg\//i.test(ua)) return "Edge";
	if (/Chrome\//i.test(ua)) return "Chrome";
	if (/Firefox\//i.test(ua)) return "Firefox";
	if (/Safari\//i.test(ua)) return "Safari";
	return "Other";
}

export function RouteVisitTracker() {
	const location = useLocation();
	const lastTrackedRef = useRef<string>("");

	useEffect(() => {
		const path = `${location.pathname}${location.search}`;
		if (location.pathname.startsWith("/admin") || location.pathname.startsWith("/editor")) {
			return;
		}
		if (lastTrackedRef.current === path) return;
		lastTrackedRef.current = path;

		const deviceType = window.innerWidth <= 768 ? "mobile" : "desktop";
		void api
			.post("/api/analytics/visit", {
				sessionId: getOrCreateSessionId(),
				pagePath: path.slice(0, 200),
				referrerSource: document.referrer ? new URL(document.referrer).hostname.slice(0, 120) : "direct",
				deviceType,
				browser: detectBrowser()
			})
			.catch(() => undefined);
	}, [location.pathname, location.search]);

	return null;
}
