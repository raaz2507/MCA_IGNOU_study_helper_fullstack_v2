import type { ReactNode } from "react";

export interface BadgeProps {
	tone?: "neutral" | "primary" | "success" | "warning" | "danger";
	children: ReactNode;
}

export function Badge({ tone = "neutral", children }: BadgeProps) {
	const toneClass = tone === "neutral" ? "" : `gp-badge--${tone}`;
	return <span className={`gp-badge ${toneClass}`.trim()}>{children}</span>;
}
