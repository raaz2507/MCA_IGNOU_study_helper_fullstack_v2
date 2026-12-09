import { useEffect, useRef, useState, type ReactNode } from "react";
import rough from "roughjs";

interface RoughPencilFrameProps {
	children: ReactNode;
	className?: string;
	stroke?: string;
	roughness?: number;
	lightweight?: boolean;
}

/** Draws a lightweight rough.js graphite pencil rectangle around its content. */
export function RoughPencilFrame({
	children,
	className = "",
	stroke = "rgba(100, 116, 139, 0.72)",
	roughness = 1.35,
	lightweight = false
}: RoughPencilFrameProps) {
	const wrapRef = useRef<HTMLDivElement | null>(null);
	const svgRef = useRef<SVGSVGElement | null>(null);

	useEffect(() => {
		if (lightweight) return;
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
	}, [stroke, roughness, lightweight]);

	if (lightweight) {
		return (
			<div className={`gp-rough-frame gp-rough-frame--lite ${className}`.trim()}>
				<div className="gp-rough-frame-inner">{children}</div>
			</div>
		);
	}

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
	lightweight?: boolean;
}

/** Draws a color-pencil hachure-shaded pill / underline badge using rough.js. */
export function RoughPencilPill({
	children,
	fill = "rgba(253, 224, 71, 0.34)",
	stroke = "rgba(120, 113, 108, 0.72)",
	onClick,
	title,
	className = "",
	isButton = true,
	lightweight = false
}: RoughPencilPillProps) {
	const wrapRef = useRef<HTMLElement | null>(null);
	const svgRef = useRef<SVGSVGElement | null>(null);

	useEffect(() => {
		if (lightweight) return;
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
	}, [fill, stroke, lightweight]);

	if (lightweight) {
		const liteStyle = { backgroundColor: fill, borderColor: stroke };
		if (!isButton) {
			return (
				<span className={`gp-rough-pill gp-rough-pill--lite ${className}`.trim()} style={liteStyle}>
					<span className="gp-rough-pill-label">{children}</span>
				</span>
			);
		}
		return (
			<button
				type="button"
				className={`gp-rough-pill gp-rough-pill--lite ${className}`.trim()}
				style={liteStyle}
				onClick={onClick}
				title={title}
			>
				<span className="gp-rough-pill-label">{children}</span>
			</button>
		);
	}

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

interface RoughCircleIconButtonProps {
	icon: "prev" | "next" | "close";
	onClick?: () => void;
	disabled?: boolean;
	ariaLabel: string;
	title?: string;
	tone?: "default" | "danger";
}

/** Reusable rough.js hand-drawn circular icon button (<, >, X). */
export function RoughCircleIconButton({
	icon,
	onClick,
	disabled = false,
	ariaLabel,
	title,
	tone = "default"
}: RoughCircleIconButtonProps) {
	const svgRef = useRef<SVGSVGElement | null>(null);

	useEffect(() => {
		const svg = svgRef.current;
		if (!svg) return;
		while (svg.firstChild) svg.removeChild(svg.firstChild);

		const isDanger = tone === "danger";
		const rc = rough.svg(svg);
		if (isDanger) {
			svg.appendChild(
				rc.circle(18, 18, 30, {
					fill: "#fff5f5",
					fillStyle: "solid",
					stroke: "none"
				})
			);
		}
		const circle = rc.circle(18, 18, 30, {
			fill: isDanger ? "rgba(254, 202, 202, 0.55)" : "rgba(254, 249, 195, 0.28)",
			fillStyle: "hachure",
			fillWeight: 0.85,
			hachureAngle: -42,
			hachureGap: 5,
			stroke: isDanger ? "rgba(220, 38, 38, 0.85)" : "rgba(51, 65, 85, 0.78)",
			strokeWidth: 1.35,
			roughness: 1.35
		});
		svg.appendChild(circle);

		const strokeColor = isDanger ? "#dc2626" : "#1e293b";
		if (icon === "close") {
			svg.appendChild(rc.line(12, 12, 24, 24, { stroke: strokeColor, strokeWidth: 2.1, roughness: 0.9 }));
			svg.appendChild(rc.line(24, 12, 12, 24, { stroke: strokeColor, strokeWidth: 2.1, roughness: 0.9 }));
		} else {
			const pts: [number, number][] =
				icon === "prev"
					? [
							[21, 11],
							[13, 18],
							[21, 25]
						]
					: [
							[15, 11],
							[23, 18],
							[15, 25]
						];
			svg.appendChild(
				rc.linearPath(pts, {
					stroke: strokeColor,
					strokeWidth: 2,
					roughness: 0.95
				})
			);
		}
	}, [icon, tone]);

	return (
		<button
			type="button"
			className={`gp-rough-circle-btn ${tone === "danger" ? "gp-rough-circle-btn--danger" : ""}`}
			onClick={onClick}
			disabled={disabled}
			aria-label={ariaLabel}
			title={title}
		>
			<svg ref={svgRef} width="36" height="36" viewBox="0 0 36 36" aria-hidden="true" />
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
	return <RoughCircleIconButton icon="prev" onClick={onClick} ariaLabel={ariaLabel} title={title} />;
}

export interface RoughDropdownOption {
	id: string;
	label: string;
	group?: string;
	fontFamily?: string;
}

interface RoughSelectDropdownProps {
	labelPrefix: string;
	options: RoughDropdownOption[];
	value: string;
	onChange: (id: string) => void;
	previewOptionFont?: boolean;
	openDirection?: "down" | "up";
	ariaLabel?: string;
}

/** Hand-drawn rough.js dropdown menu with optional grouped font previews and active check indicator. */
export function RoughSelectDropdown({
	labelPrefix,
	options,
	value,
	onChange,
	previewOptionFont = false,
	openDirection = "down",
	ariaLabel
}: RoughSelectDropdownProps) {
	const [open, setOpen] = useState(false);
	const rootRef = useRef<HTMLDivElement | null>(null);
	const selected = options.find((o) => o.id === value) ?? options[0];

	useEffect(() => {
		if (!open) return;
		const onDocClick = (e: MouseEvent) => {
			if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
				setOpen(false);
			}
		};
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") setOpen(false);
		};
		document.addEventListener("mousedown", onDocClick);
		window.addEventListener("keydown", onKey);
		return () => {
			document.removeEventListener("mousedown", onDocClick);
			window.removeEventListener("keydown", onKey);
		};
	}, [open]);

	const groups = Array.from(new Set(options.map((o) => o.group ?? "")));

	return (
		<div ref={rootRef} className="gp-rough-dd">
			<RoughPencilPill
				fill={open ? "rgba(191, 219, 254, 0.42)" : "rgba(254, 249, 195, 0.45)"}
				stroke="rgba(51, 65, 85, 0.72)"
				onClick={() => setOpen((v) => !v)}
				title={ariaLabel ?? labelPrefix}
			>
				<span
					className="gp-dd-trigger-inner"
					style={previewOptionFont && selected?.fontFamily ? { fontFamily: selected.fontFamily } : undefined}
				>
					<span className="gp-dd-prefix">
						{labelPrefix}
					</span>
					<span>{selected?.label}</span>
					<svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
						<path d={open ? "M2 8l4-4 4 4" : "M2 4l4 4 4-4"} />
					</svg>
				</span>
			</RoughPencilPill>

			{open && (
				<div
					className={`gp-rough-dd-menu ${openDirection === "up" ? "gp-rough-dd-menu--up" : ""}`}
					role="listbox"
					aria-label={ariaLabel ?? labelPrefix}
				>
					<RoughPencilFrame className="gp-rough-dd-frame">
						{groups.map((grp) => (
							<div key={grp || "default"} className="gp-rough-dd-group">
								{grp && <div className="gp-rough-dd-group-label">{grp}</div>}
								{options
									.filter((o) => (o.group ?? "") === grp)
									.map((opt) => {
										const isActive = opt.id === selected?.id;
										return (
											<button
												key={opt.id}
												type="button"
												role="option"
												aria-selected={isActive}
												className={`gp-rough-dd-item ${isActive ? "active" : ""}`}
												style={{ fontFamily: previewOptionFont ? opt.fontFamily : '"Kalam", Georgia, serif' }}
												onClick={() => {
													onChange(opt.id);
													setOpen(false);
												}}
											>
												<span className="gp-rough-dd-check">{isActive ? "✓" : ""}</span>
												<span>{opt.label}</span>
											</button>
										);
									})}
							</div>
						))}
					</RoughPencilFrame>
				</div>
			)}
		</div>
	);
}

function drawTornPaperSvg(
	el: HTMLElement,
	svg: SVGSVGElement,
	opts: { fill: string; stroke: string; multiRuled?: boolean; noRuled?: boolean }
) {
	const w = Math.max(220, el.clientWidth);
	const h = Math.max(48, el.clientHeight);
	svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
	while (svg.firstChild) svg.removeChild(svg.firstChild);

	const pts: [number, number][] = [];
	const step = 12;
	for (let x = 4; x <= w - 4; x += step) {
		const jitter = ((x * 17) % 5) - 2;
		pts.push([x, 3 + Math.abs(jitter)]);
	}
	for (let y = 6; y <= h - 6; y += 10) {
		const jitter = ((y * 13) % 4) - 2;
		pts.push([w - 3 + jitter, y]);
	}
	for (let x = w - 4; x >= 4; x -= step) {
		const jitter = ((x * 23) % 5) - 2;
		pts.push([x, h - 3 - Math.abs(jitter)]);
	}
	for (let y = h - 6; y >= 6; y -= 10) {
		const jitter = ((y * 19) % 4) - 2;
		pts.push([3 + jitter, y]);
	}

	const rc = rough.svg(svg);
	svg.appendChild(
		rc.polygon(pts, {
			fill: opts.fill,
			fillStyle: "solid",
			stroke: opts.stroke,
			strokeWidth: 1.15,
			roughness: 0.9
		})
	);

	if (opts.noRuled) {
		return;
	}
	if (opts.multiRuled) {
		for (let y = 26; y < h - 10; y += 22) {
			svg.appendChild(
				rc.line(10, y, w - 10, y, {
					stroke: "rgba(65, 125, 180, 0.22)",
					strokeWidth: 0.9,
					roughness: 0.45
				})
			);
		}
	} else {
		svg.appendChild(
			rc.line(10, Math.round(h * 0.72), w - 10, Math.round(h * 0.72), {
				stroke: "rgba(65, 125, 180, 0.25)",
				strokeWidth: 1,
				roughness: 0.5
			})
		);
	}
}

/** Renders a floating torn-paper control strip using rough.js jagged edges. */
export function RoughTornPaperBar({ children, slip }: { children: ReactNode; slip?: ReactNode }) {
	const wrapRef = useRef<HTMLDivElement | null>(null);
	const svgRef = useRef<SVGSVGElement | null>(null);

	useEffect(() => {
		const el = wrapRef.current;
		const svg = svgRef.current;
		if (!el || !svg) return;
		const draw = () => drawTornPaperSvg(el, svg, { fill: "#fcf7e8", stroke: "rgba(120, 113, 108, 0.55)" });
		draw();
		const ro = new ResizeObserver(draw);
		ro.observe(el);
		return () => ro.disconnect();
	}, []);

	return (
		<div className="gp-torn-bar-dock">
			{slip}
			<div ref={wrapRef} className="gp-torn-bar">
				<svg ref={svgRef} className="gp-torn-bar-svg" aria-hidden="true" />
				<div className="gp-torn-bar-content">{children}</div>
			</div>
		</div>
	);
}

/** Separate torn-paper chit slip that peeks out from behind the floating control bar. */
export function RoughChitSlip({
	children,
	state,
	onAnimationEnd
}: {
	children: ReactNode;
	state: "opening" | "closing";
	onAnimationEnd: () => void;
}) {
	const wrapRef = useRef<HTMLDivElement | null>(null);
	const svgRef = useRef<SVGSVGElement | null>(null);

	useEffect(() => {
		const el = wrapRef.current;
		const svg = svgRef.current;
		if (!el || !svg) return;
		const draw = () =>
			drawTornPaperSvg(el, svg, {
				fill: "#fef9e7",
				stroke: "rgba(120, 113, 108, 0.62)",
				multiRuled: true
			});
		draw();
		const ro = new ResizeObserver(draw);
		ro.observe(el);
		return () => ro.disconnect();
	}, []);

	return (
		<div className="gp-chit-pocket">
			<div
				ref={wrapRef}
				className={`gp-chit-slip gp-chit-slip--${state}`}
				onAnimationEnd={onAnimationEnd}
				role="region"
				aria-label="Question Information"
			>
				<svg ref={svgRef} className="gp-torn-bar-svg" aria-hidden="true" />
				<div className="gp-chit-slip-content">{children}</div>
			</div>
		</div>
	);
}

/** Renders a torn exam-paper cutout card using rough.js jagged edges. */
export function RoughTornQuestionSlip({
	children,
	tone = "paper"
}: {
	children: ReactNode;
	tone?: "paper" | "unlink";
}) {
	const wrapRef = useRef<HTMLDivElement | null>(null);
	const svgRef = useRef<SVGSVGElement | null>(null);

	useEffect(() => {
		const el = wrapRef.current;
		const svg = svgRef.current;
		if (!el || !svg) return;
		const fill = tone === "unlink" ? "#fff5f5" : "#fffdf7";
		const stroke = tone === "unlink" ? "rgba(220, 38, 38, 0.48)" : "rgba(100, 116, 139, 0.48)";
		const draw = () => drawTornPaperSvg(el, svg, { fill, stroke, noRuled: true });
		draw();
		const ro = new ResizeObserver(draw);
		ro.observe(el);
		return () => ro.disconnect();
	}, [tone]);

	return (
		<div ref={wrapRef} className="gp-torn-qslip">
			<svg ref={svgRef} className="gp-torn-bar-svg" aria-hidden="true" />
			<div className="gp-torn-qslip-content">{children}</div>
		</div>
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

	return <svg ref={svgRef} width="20" height="18" viewBox="0 0 20 18" aria-hidden="true" className="gp-rough-icon-svg" />;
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

	return <svg ref={svgRef} width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" className="gp-rough-icon-svg" />;
}
