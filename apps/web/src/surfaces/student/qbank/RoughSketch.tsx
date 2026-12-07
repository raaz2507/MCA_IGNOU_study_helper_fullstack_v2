import { useEffect, useRef, type ReactNode } from "react";
import rough from "roughjs";

interface RoughPencilFrameProps {
	children: ReactNode;
	className?: string;
	stroke?: string;
	roughness?: number;
}

/** Draws a lightweight rough.js graphite pencil rectangle around its content. */
export function RoughPencilFrame({
	children,
	className = "",
	stroke = "rgba(100, 116, 139, 0.72)",
	roughness = 1.35
}: RoughPencilFrameProps) {
	const wrapRef = useRef<HTMLDivElement | null>(null);
	const svgRef = useRef<SVGSVGElement | null>(null);

	useEffect(() => {
		const wrap = wrapRef.current;
		const svg = svgRef.current;
		if (!wrap || !svg) return;

		const draw = () => {
			const w = Math.max(40, wrap.clientWidth);
			const h = Math.max(24, wrap.clientHeight);
			svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
			while (svg.firstChild) svg.removeChild(svg.firstChild);

			const rc = rough.svg(svg);
			const rect = rc.rectangle(2, 2, w - 4, h - 4, {
				stroke,
				strokeWidth: 1.05,
				roughness,
				bowing: 1.2
			});
			svg.appendChild(rect);
		};

		draw();
		const ro = new ResizeObserver(draw);
		ro.observe(wrap);
		return () => ro.disconnect();
	}, [stroke, roughness]);

	return (
		<div ref={wrapRef} className={`gp-rough-frame ${className}`}>
			<svg ref={svgRef} className="gp-rough-frame-svg" aria-hidden="true" />
			<div className="gp-rough-frame-inner">{children}</div>
		</div>
	);
}

interface RoughPencilPillProps {
	children: ReactNode;
	fill?: string;
	stroke?: string;
	onClick?: () => void;
	title?: string;
	className?: string;
	isButton?: boolean;
}

/** Draws a color-pencil hachure-shaded pill / underline badge using rough.js. */
export function RoughPencilPill({
	children,
	fill = "rgba(253, 224, 71, 0.34)",
	stroke = "rgba(120, 113, 108, 0.72)",
	onClick,
	title,
	className = "",
	isButton = true
}: RoughPencilPillProps) {
	const wrapRef = useRef<HTMLElement | null>(null);
	const svgRef = useRef<SVGSVGElement | null>(null);

	useEffect(() => {
		const el = wrapRef.current;
		const svg = svgRef.current;
		if (!el || !svg) return;

		const draw = () => {
			const w = Math.max(30, el.clientWidth);
			const h = Math.max(20, el.clientHeight);
			svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
			while (svg.firstChild) svg.removeChild(svg.firstChild);

			const rc = rough.svg(svg);
			const box = rc.rectangle(2, 2, w - 4, h - 4, {
				fill,
				fillStyle: "hachure",
				fillWeight: 1.1,
				hachureAngle: -38,
				hachureGap: 4.5,
				stroke,
				strokeWidth: 1.0,
				roughness: 1.25
			});
			svg.appendChild(box);
		};

		draw();
		const ro = new ResizeObserver(draw);
		ro.observe(el);
		return () => ro.disconnect();
	}, [fill, stroke]);

	if (!isButton) {
		return (
			<span ref={wrapRef as React.RefObject<HTMLSpanElement>} className={`gp-rough-pill ${className}`}>
				<svg ref={svgRef} className="gp-rough-pill-svg" aria-hidden="true" />
				<span className="gp-rough-pill-label">{children}</span>
			</span>
		);
	}

	return (
		<button
			ref={wrapRef as React.RefObject<HTMLButtonElement>}
			type="button"
			className={`gp-rough-pill ${className}`}
			onClick={onClick}
			title={title}
		>
			<svg ref={svgRef} className="gp-rough-pill-svg" aria-hidden="true" />
			<span className="gp-rough-pill-label">{children}</span>
		</button>
	);
}

interface RoughCircleBackButtonProps {
	onClick: () => void;
	ariaLabel: string;
	title?: string;
}

/** Draws a hand-drawn circular back button (<) using rough.js. */
export function RoughCircleBackButton({ onClick, ariaLabel, title }: RoughCircleBackButtonProps) {
	const svgRef = useRef<SVGSVGElement | null>(null);

	useEffect(() => {
		const svg = svgRef.current;
		if (!svg) return;
		while (svg.firstChild) svg.removeChild(svg.firstChild);

		const rc = rough.svg(svg);
		const circle = rc.circle(18, 18, 30, {
			fill: "rgba(254, 249, 195, 0.28)",
			fillStyle: "hachure",
			fillWeight: 0.85,
			hachureAngle: -42,
			hachureGap: 5,
			stroke: "rgba(51, 65, 85, 0.78)",
			strokeWidth: 1.35,
			roughness: 1.35
		});
		const arrow = rc.linearPath(
			[
				[21, 11],
				[13, 18],
				[21, 25]
			],
			{
				stroke: "#1e293b",
				strokeWidth: 2,
				roughness: 0.95
			}
		);
		svg.appendChild(circle);
		svg.appendChild(arrow);
	}, []);

	return (
		<button
			type="button"
			className="gp-rough-circle-btn"
			onClick={onClick}
			aria-label={ariaLabel}
			title={title}
		>
			<svg ref={svgRef} width="36" height="36" viewBox="0 0 36 36" aria-hidden="true" />
		</button>
	);
}

/** Draws a hand-drawn circle with an optional tick over it using rough.js. */
export function RoughCheckCircle({ checked }: { checked: boolean }) {
	const svgRef = useRef<SVGSVGElement | null>(null);

	useEffect(() => {
		const svg = svgRef.current;
		if (!svg) return;
		while (svg.firstChild) svg.removeChild(svg.firstChild);

		const rc = rough.svg(svg);
		const color = checked ? "#15803d" : "#64748b";
		const circle = rc.circle(7, 10, 8, {
			stroke: color,
			strokeWidth: 1.25,
			roughness: 1.1,
			fill: checked ? "rgba(187, 247, 208, 0.45)" : undefined,
			fillStyle: "hachure",
			fillWeight: 0.9,
			hachureGap: 3
		});
		svg.appendChild(circle);

		if (checked) {
			const tick = rc.linearPath(
				[
					[3.5, 9.5],
					[7.2, 13.5],
					[17.5, 1.5]
				],
				{
					stroke: "#15803d",
					strokeWidth: 2,
					roughness: 1.0
				}
			);
			svg.appendChild(tick);
		}
	}, [checked]);

	return <svg ref={svgRef} width="20" height="18" viewBox="0 0 20 18" aria-hidden="true" style={{ flexShrink: 0, overflow: "visible" }} />;
}

/** Draws a hand-drawn 5-point star using rough.js. */
export function RoughStar({ filled }: { filled: boolean }) {
	const svgRef = useRef<SVGSVGElement | null>(null);

	useEffect(() => {
		const svg = svgRef.current;
		if (!svg) return;
		while (svg.firstChild) svg.removeChild(svg.firstChild);

		const rc = rough.svg(svg);
		const points: [number, number][] = [];
		for (let i = 0; i < 10; i++) {
			const angle = -Math.PI / 2 + (i * Math.PI) / 5;
			const radius = i % 2 === 0 ? 7 : 3;
			points.push([9 + Math.cos(angle) * radius, 9.5 + Math.sin(angle) * radius]);
		}

		const star = rc.polygon(points, {
			stroke: filled ? "#0284c7" : "#64748b",
			strokeWidth: 1.25,
			roughness: 1.0,
			fill: filled ? "rgba(125, 211, 252, 0.65)" : undefined,
			fillStyle: "hachure",
			fillWeight: 1.1,
			hachureGap: 2.5
		});
		svg.appendChild(star);
	}, [filled]);

	return <svg ref={svgRef} width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" style={{ flexShrink: 0 }} />;
}
