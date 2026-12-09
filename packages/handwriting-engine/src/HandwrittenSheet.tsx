import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import rough from "roughjs";
import { paginateWithDomMeasurement, renderDisplayMathHtml, renderInlineMath, type PaginatedSheetPage } from "./domPaginator";
import "./handwriting-sheet.css";

export interface SheetDiagramSpec {
	id?: string;
	kind: "table" | "graph" | "tree" | "matrix" | "math" | string;
	headers?: string[];
	rows?: Array<Array<string | number>>;
	directed?: boolean;
	weighted?: boolean;
	nodes?: Array<{ id: string; label?: string; x?: number; y?: number }>;
	edges?: Array<{ from: string; to: string; weight?: string | number; label?: string; curve?: number }>;
	text?: string;
	lhs?: string;
	cases?: Array<{ expr: string; cond: string }>;
}

export interface SheetAnswerSection {
	heading?: string;
	paragraphs?: string[];
	code?: string;
	diagram?: SheetDiagramSpec;
	highlight?: string;
	blockIds?: {
		heading?: string;
		paragraphs?: string[];
		code?: string;
		diagram?: string;
		highlight?: string;
	};
}

export interface HandwrittenSheetDoc {
	subjectCode: string;
	session: string;
	qNum: string;
	marks?: string;
	questionText: string;
	questionMedia?: Array<{ id: string; spec: SheetDiagramSpec }>;
	answerSections?: SheetAnswerSection[] | null;
}

export type SheetPaperStyle = "ruled" | "cream" | "grid" | "plain";

interface HandwrittenSheetProps {
	doc: HandwrittenSheetDoc;
	styleMode: "handwritten" | "clean";
	paperStyle?: SheetPaperStyle;
	fontFamily?: string;
	selectedBlockId?: string | null;
	onSelectBlock?: (blockId: string) => void;
}

function RoughCodeBox({ text }: { text: string }) {
	const wrapRef = useRef<HTMLDivElement | null>(null);
	const svgRef = useRef<SVGSVGElement | null>(null);

	useEffect(() => {
		const el = wrapRef.current;
		const svg = svgRef.current;
		if (!el || !svg) return;

		const draw = () => {
			const w = Math.max(80, el.offsetWidth);
			const h = Math.max(30, el.offsetHeight);
			svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
			while (svg.firstChild) svg.removeChild(svg.firstChild);

			const rc = rough.svg(svg);
			const box = rc.rectangle(2, 2, w - 4, h - 4, {
				stroke: "rgba(21, 128, 61, 0.65)",
				strokeWidth: 1.25,
				roughness: 1.2,
				fill: "rgba(240, 253, 244, 0.35)",
				fillStyle: "hachure",
				fillWeight: 0.65,
				hachureAngle: -42,
				hachureGap: 7
			});
			svg.appendChild(box);
		};

		draw();
		const ro = new ResizeObserver(draw);
		ro.observe(el);
		return () => ro.disconnect();
	}, [text]);

	return (
		<div ref={wrapRef} className="hw-code-box-wrap">
			<svg ref={svgRef} className="hw-rough-code-overlay" aria-hidden="true" />
			<pre className="hw-code-block">{text}</pre>
		</div>
	);
}

function RoughSnappedTable({ headers, rows, handwritten }: { headers: string[]; rows: Array<Array<string | number>>; handwritten: boolean }) {
	const tableRef = useRef<HTMLTableElement | null>(null);
	const svgRef = useRef<SVGSVGElement | null>(null);

	useEffect(() => {
		const tbl = tableRef.current;
		const svg = svgRef.current;
		if (!tbl || !svg || !handwritten) return;

		const draw = () => {
			const w = tbl.offsetWidth || 320;
			const h = tbl.offsetHeight || 120;
			svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
			while (svg.firstChild) svg.removeChild(svg.firstChild);

			const rc = rough.svg(svg);
			const stroke = "rgba(30, 58, 138, 0.72)";
			const opts = { roughness: 1.0, bowing: 0.5, stroke, strokeWidth: 1.3 };
			svg.appendChild(rc.line(0, 1, w, 1, opts));
			svg.appendChild(rc.line(0, h - 1, w, h - 1, opts));
			svg.appendChild(rc.line(1, 0, 1, h, opts));
			svg.appendChild(rc.line(w - 1, 0, w - 1, h, opts));

			const trs = tbl.querySelectorAll("tr");
			trs.forEach((tr, idx) => {
				if (idx < trs.length - 1) {
					const y = tr.offsetTop + tr.offsetHeight;
					svg.appendChild(rc.line(0, y, w, y, { ...opts, strokeWidth: idx === 0 ? 1.5 : 1.0 }));
				}
			});
			const firstCells = trs[0]?.querySelectorAll("th, td") ?? [];
			for (let i = 0; i < firstCells.length - 1; i++) {
				const cell = firstCells[i] as HTMLElement;
				const x = cell.offsetLeft + cell.offsetWidth;
				svg.appendChild(rc.line(x, 0, x, h, { ...opts, strokeWidth: 1.0 }));
			}
		};

		draw();
		const ro = new ResizeObserver(draw);
		ro.observe(tbl);
		return () => ro.disconnect();
	}, [headers, rows, handwritten]);

	return (
		<div className="hw-center">
			<div className="hw-table-wrap">
				<table ref={tableRef} className="hw-table">
					<thead>
						<tr>
							{headers.map((h, i) => (
								<th key={i}>{String(h)}</th>
							))}
						</tr>
					</thead>
					<tbody>
						{rows.map((r, ri) => (
							<tr key={ri}>
								{r.map((c, ci) => (
									<td key={ci}>{String(c)}</td>
								))}
							</tr>
						))}
					</tbody>
				</table>
				{handwritten && <svg ref={svgRef} className="hw-rough-table-overlay" aria-hidden="true" />}
			</div>
		</div>
	);
}

function RoughSheetGraph({ spec, handwritten }: { spec: SheetDiagramSpec; handwritten: boolean }) {
	const svgRef = useRef<SVGSVGElement | null>(null);
	const arrowId = useId().replace(/:/g, "");

	useEffect(() => {
		const svgEl = svgRef.current;
		if (!svgEl) return;
		while (svgEl.firstChild) svgEl.removeChild(svgEl.firstChild);

		const nodes = spec.nodes ?? [];
		const edges = spec.edges ?? [];
		if (!nodes.length) return;

		const width = 540;
		const height = 300;
		const padX = 64;
		const padY = 38;
		const directed = Boolean(spec.directed);
		const ink = handwritten ? "#1e3a8a" : "#1e293b";
		const fontFamily = handwritten ? '"Caveat", "Kalam", cursive' : "Georgia, serif";

		const pos = new Map<string, { x: number; y: number; rx: number; ry: number; label: string }>();
		nodes.forEach((node, idx) => {
			const label = node.label ?? node.id;
			const rx = Math.max(24, label.length * 5.2 + 12);
			const ry = 22;
			const hasCoords = typeof node.x === "number" && typeof node.y === "number";
			const angle = (2 * Math.PI * idx) / nodes.length - Math.PI / 2;
			const px = hasCoords ? padX + (node.x! / 100) * (width - 2 * padX) : width / 2 + Math.cos(angle) * 165;
			const py = hasCoords ? padY + (node.y! / 100) * (height - 2 * padY) : height / 2 + Math.sin(angle) * 100;
			pos.set(node.id, { x: px, y: py, rx, ry, label });
		});

		const ns = "http://www.w3.org/2000/svg";
		if (directed) {
			const defs = document.createElementNS(ns, "defs");
			const marker = document.createElementNS(ns, "marker");
			marker.setAttribute("id", `hw-arr-${arrowId}`);
			marker.setAttribute("viewBox", "0 0 10 10");
			marker.setAttribute("refX", "9");
			marker.setAttribute("refY", "5");
			marker.setAttribute("markerWidth", "6");
			marker.setAttribute("markerHeight", "6");
			marker.setAttribute("orient", "auto-start-reverse");
			const p = document.createElementNS(ns, "path");
			p.setAttribute("d", "M 0 1 L 10 5 L 0 9 z");
			p.setAttribute("fill", ink);
			marker.appendChild(p);
			defs.appendChild(marker);
			svgEl.appendChild(defs);
		}

		const rc = handwritten ? rough.svg(svgEl) : null;
		for (const edge of edges) {
			const a = pos.get(edge.from);
			const b = pos.get(edge.to);
			if (!a || !b) continue;
			const dx = b.x - a.x;
			const dy = b.y - a.y;
			const dist = Math.hypot(dx, dy) || 1;
			const ux = dx / dist;
			const uy = dy / dist;
			const rStart = 1 / (Math.hypot(ux / a.rx, uy / a.ry) || 1);
			const rEnd = 1 / (Math.hypot(ux / b.rx, uy / b.ry) || 1);
			const sx = a.x + ux * rStart;
			const sy = a.y + uy * rStart;
			const ex = b.x - ux * (directed ? rEnd + 4 : rEnd);
			const ey = b.y - uy * (directed ? rEnd + 4 : rEnd);
			const curve = edge.curve ?? 0;
			const mx = (sx + ex) / 2 - uy * curve;
			const my = (sy + ey) / 2 + ux * curve;
			const pathD = curve !== 0 ? `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}` : `M ${sx.toFixed(1)} ${sy.toFixed(1)} L ${ex.toFixed(1)} ${ey.toFixed(1)}`;

			if (rc) {
				const el = curve !== 0 ? rc.path(pathD, { stroke: ink, strokeWidth: 1.4, roughness: 1.0 }) : rc.line(sx, sy, ex, ey, { stroke: ink, strokeWidth: 1.4, roughness: 1.0 });
				if (directed) el.querySelector("path")?.setAttribute("marker-end", `url(#hw-arr-${arrowId})`);
				svgEl.appendChild(el);
			} else {
				const p = document.createElementNS(ns, "path");
				p.setAttribute("d", pathD);
				p.setAttribute("fill", "none");
				p.setAttribute("stroke", ink);
				p.setAttribute("stroke-width", "1.5");
				if (directed) p.setAttribute("marker-end", `url(#hw-arr-${arrowId})`);
				svgEl.appendChild(p);
			}

			const lbl = edge.weight !== undefined ? String(edge.weight) : edge.label;
			if (lbl) {
				const isVertical = Math.abs(dx) < 20;
				const lx = (curve !== 0 ? (sx + 2 * mx + ex) / 4 : (sx + ex) / 2) + (isVertical ? 26 : 0);
				const ly = curve !== 0 ? (sy + 2 * my + ey) / 4 : (sy + ey) / 2;
				const t = document.createElementNS(ns, "text");
				t.setAttribute("x", lx.toFixed(1));
				t.setAttribute("y", (ly + (isVertical ? 5 : -5)).toFixed(1));
				t.setAttribute("text-anchor", "middle");
				t.setAttribute("font-size", handwritten ? "16" : "12");
				t.setAttribute("font-weight", "700");
				t.setAttribute("font-family", fontFamily);
				t.setAttribute("fill", "#15803d");
				t.textContent = lbl;
				svgEl.appendChild(t);
			}
		}

		for (const n of pos.values()) {
			const isWide = n.rx > 26;
			if (rc) {
				const shape = isWide
					? rc.ellipse(n.x, n.y, n.rx * 2, n.ry * 2, { fill: "#fcfaf5", fillStyle: "solid", stroke: ink, strokeWidth: 1.5, roughness: 1.0 })
					: rc.circle(n.x, n.y, n.rx * 2, { fill: "#fcfaf5", fillStyle: "solid", stroke: ink, strokeWidth: 1.5, roughness: 1.0 });
				svgEl.appendChild(shape);
			} else {
				const el = document.createElementNS(ns, "ellipse");
				el.setAttribute("cx", n.x.toFixed(1));
				el.setAttribute("cy", n.y.toFixed(1));
				el.setAttribute("rx", n.rx.toFixed(1));
				el.setAttribute("ry", n.ry.toFixed(1));
				el.setAttribute("fill", "#fcfaf5");
				el.setAttribute("stroke", ink);
				el.setAttribute("stroke-width", "1.6");
				svgEl.appendChild(el);
			}
			const t = document.createElementNS(ns, "text");
			t.setAttribute("x", n.x.toFixed(1));
			t.setAttribute("y", (n.y + 5).toFixed(1));
			t.setAttribute("text-anchor", "middle");
			t.setAttribute("font-size", handwritten ? "17" : "13");
			t.setAttribute("font-weight", "700");
			t.setAttribute("font-family", fontFamily);
			t.setAttribute("fill", ink);
			t.textContent = n.label;
			svgEl.appendChild(t);
		}
	}, [spec, handwritten, arrowId]);

	return (
		<div className="hw-diagram-wrap">
			<svg ref={svgRef} viewBox="0 0 540 300" role="img" aria-label="Hand-drawn graph" />
		</div>
	);
}

function SheetDiagram({ spec, handwritten }: { spec: SheetDiagramSpec; handwritten: boolean }) {
	if (spec.kind === "table") {
		return <RoughSnappedTable headers={spec.headers ?? []} rows={spec.rows ?? []} handwritten={handwritten} />;
	}
	if (spec.kind === "graph") {
		return <RoughSheetGraph spec={spec} handwritten={handwritten} />;
	}
	if (spec.kind === "math") {
		const html = renderDisplayMathHtml(spec);
		return <div className="hw-math-display" dangerouslySetInnerHTML={{ __html: html }} />;
	}
	return null;
}

export function HandwrittenSheet({
	doc,
	styleMode,
	paperStyle = "ruled",
	fontFamily,
	selectedBlockId,
	onSelectBlock
}: HandwrittenSheetProps) {
	const handwritten = styleMode === "handwritten";
	const fontStyle = fontFamily ? ({ "--hw-font-override": fontFamily } as React.CSSProperties) : undefined;
	const stackRef = useRef<HTMLDivElement | null>(null);
	const [sheetWidthPx, setSheetWidthPx] = useState(760);
	const [fontReadyTick, setFontReadyTick] = useState(0);

	const { textLines, mediaSpecs } = useMemo(() => {
		const lines = doc.questionText
			.split(/\n+/)
			.map((l) => l.trim())
			.filter(Boolean);
		const mediaMap = new Map((doc.questionMedia ?? []).map((m) => [m.id, m.spec]));
		const tLines: string[] = [];
		const mSpecs: Array<{ key: string; spec: SheetDiagramSpec }> = [];

		lines.forEach((line, idx) => {
			const m = line.match(/^\{\{MEDIA:([^}]+)\}\}$/);
			if (m) {
				const spec = mediaMap.get(m[1]!);
				if (spec) mSpecs.push({ key: `${m[1]!}-${idx}`, spec });
			} else {
				tLines.push(line);
			}
		});
		return { textLines: tLines, mediaSpecs: mSpecs };
	}, [doc.questionText, doc.questionMedia]);

	useEffect(() => {
		const el = stackRef.current;
		if (!el) return;
		const updateWidth = () => {
			const w = Math.min(760, Math.max(320, el.clientWidth - 28));
			setSheetWidthPx(w);
		};
		updateWidth();
		const ro = new ResizeObserver(updateWidth);
		ro.observe(el);
		return () => ro.disconnect();
	}, []);

	useEffect(() => {
		if (typeof document !== "undefined" && "fonts" in document) {
			void document.fonts.ready.then(() => setFontReadyTick((t) => t + 1));
		}
	}, []);

	const [pages, setPages] = useState<PaginatedSheetPage[]>([{ showQuestion: true, blocks: [] }]);

	useLayoutEffect(() => {
		const nextPages = paginateWithDomMeasurement({
			textLines,
			mediaSpecs,
			answerSections: doc.answerSections,
			styleMode,
			paperStyle,
			fontFamily,
			sheetWidthPx
		});
		setPages(nextPages);
	}, [doc.answerSections, textLines, mediaSpecs, styleMode, paperStyle, fontFamily, sheetWidthPx, fontReadyTick]);

	return (
		<div ref={stackRef} className="hw-pages-stack">
			{pages.map((pg, pgIdx) => (
				<div key={pgIdx} className={`hw-sheet ${styleMode} paper-${paperStyle}${fontFamily ? " has-font-override" : ""}`} style={fontStyle}>
					<header className="hw-header-zone">
						<span>
							Session: <span className="hw-header-hand">{doc.session}</span>
						</span>
						<span className="hw-header-hand">{doc.subjectCode}</span>
						<span>
							Page: <span className="hw-header-hand">{String(pgIdx + 1).padStart(2, "0")} / {String(pages.length).padStart(2, "0")}</span>
						</span>
					</header>

					<div className="hw-writing-zone">
						{pg.showQuestion && (
							<div className="hw-q-block">
								<span className="hw-margin-label">Q.{doc.qNum}</span>
								{doc.marks && <span className="hw-marks-circle">{doc.marks}</span>}
								{textLines.map((line, i) => (
									<p key={i} className="hw-p" dangerouslySetInnerHTML={{ __html: renderInlineMath(line) }} />
								))}
								{mediaSpecs.map((d) => (
									<SheetDiagram key={d.key} spec={d.spec} handwritten={handwritten} />
								))}
							</div>
						)}

						<div className="hw-ans-block">
							{pg.showQuestion && (
								<span className="hw-margin-label hw-margin-label--ans">
									Ans.
								</span>
							)}
							{pg.blocks.length > 0 ? (
								pg.blocks.map((blk, idx) => {
									const isInteractive = Boolean(onSelectBlock && blk.blockId);
									const isSelected = Boolean(selectedBlockId && blk.blockId && selectedBlockId === blk.blockId);
									const wrapClass = isInteractive
										? `hw-editable-block ${isSelected ? "hw-editable-block--selected" : ""}`
										: "";
									const onClick = isInteractive ? () => onSelectBlock?.(blk.blockId!) : undefined;

									if (blk.kind === "heading") {
										return (
											<div key={idx} className={`hw-ans-heading ${wrapClass}`} onClick={onClick}>
												{blk.text}
											</div>
										);
									}
									if (blk.kind === "paragraph") {
										return (
											<p
												key={idx}
												className={`hw-p ${wrapClass}`}
												onClick={onClick}
												dangerouslySetInnerHTML={{ __html: renderInlineMath(blk.text) }}
											/>
										);
									}
									if (blk.kind === "code") {
										return (
											<div key={idx} className={wrapClass} onClick={onClick}>
												<RoughCodeBox text={blk.text} />
											</div>
										);
									}
									if (blk.kind === "diagram") {
										return (
											<div key={idx} className={wrapClass} onClick={onClick}>
												<SheetDiagram spec={blk.spec} handwritten={handwritten} />
											</div>
										);
									}
									return (
										<div key={idx} className={`hw-highlight ${wrapClass}`} onClick={onClick}>
											{blk.text}
										</div>
									);
								})
							) : (
								<p className="hw-p">
									Solution not added yet for this question. Open June, 2026 Q1(b) or Q1(h) to view complete exam-length handwritten answers.
								</p>
							)}
						</div>
					</div>

					<footer className="hw-footer-zone">
						<span>GyanPath Exam Answer Sheet</span>
						<span>Page {pgIdx + 1} of {pages.length}</span>
					</footer>
				</div>
			))}
		</div>
	);
}
