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
