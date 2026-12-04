import { useEffect, useId, useMemo, useRef } from "react";
import katex from "katex";
import rough from "roughjs";
import type { QBankDiagramSpec, ReadingStyle } from "./qbank.types.js";

interface RoughDiagramProps {
	spec: QBankDiagramSpec;
	styleMode: ReadingStyle;
}

function renderKatexMathMl(latex: string, displayMode: boolean): string {
	try {
		return katex.renderToString(latex, { output: "mathml", throwOnError: false, displayMode });
	} catch {
		return latex;
	}
}

export function RoughDiagram({ spec, styleMode }: RoughDiagramProps) {
	const svgRef = useRef<SVGSVGElement | null>(null);
	const arrowId = useId().replace(/:/g, "");

	const mathHtml = useMemo(() => {
		if (spec.kind !== "math") return "";
		if (spec.cases?.length) {
			const lhs = spec.lhs ? `${spec.lhs} = ` : "";
			const caseLines = spec.cases.map((c) => `${c.expr} & \\text{${c.cond}}`).join(" \\\\ ");
			return renderKatexMathMl(`${lhs}\\begin{cases} ${caseLines} \\end{cases}`, true);
		}
		return spec.text ? renderKatexMathMl(spec.text, true) : "";
	}, [spec]);

	useEffect(() => {
		const svgEl = svgRef.current;
		if (!svgEl || spec.kind !== "graph") return;

		while (svgEl.firstChild) {
			svgEl.removeChild(svgEl.firstChild);
		}

		const nodes = spec.nodes ?? [];
		const edges = spec.edges ?? [];
		if (!nodes.length) return;

		const width = 460;
		const height = 250;
		const padX = 48;
		const padY = 36;
		const nodeRadius = 17;
		const directed = Boolean(spec.directed);

		const cs = getComputedStyle(svgEl);
		const ink = cs.getPropertyValue("--gp-text").trim() || "#1e293b";
		const bg = cs.getPropertyValue("--gp-surface").trim() || "#ffffff";
		const border = cs.getPropertyValue("--gp-border").trim() || "#cbd5e1";
		const accent = cs.getPropertyValue("--gp-primary").trim() || "#1d4ed8";

		const pos = new Map<string, { x: number; y: number; label: string }>();
		nodes.forEach((node, idx) => {
			const hasCoords = typeof node.x === "number" && typeof node.y === "number";
			const angle = (2 * Math.PI * idx) / nodes.length - Math.PI / 2;
			const px = hasCoords ? padX + (node.x! / 100) * (width - 2 * padX) : width / 2 + Math.cos(angle) * 145;
			const py = hasCoords ? padY + (node.y! / 100) * (height - 2 * padY) : height / 2 + Math.sin(angle) * 85;
			pos.set(node.id, { x: px, y: py, label: node.label ?? node.id });
		});

		const ns = "http://www.w3.org/2000/svg";
		if (directed) {
			const defs = document.createElementNS(ns, "defs");
			const marker = document.createElementNS(ns, "marker");
			marker.setAttribute("id", `arrow-${arrowId}`);
			marker.setAttribute("viewBox", "0 0 10 10");
			marker.setAttribute("refX", "9");
			marker.setAttribute("refY", "5");
			marker.setAttribute("markerWidth", "6");
			marker.setAttribute("markerHeight", "6");
			marker.setAttribute("orient", "auto-start-reverse");
			const path = document.createElementNS(ns, "path");
			path.setAttribute("d", "M 0 1 L 10 5 L 0 9 z");
			path.setAttribute("fill", ink);
			marker.appendChild(path);
			defs.appendChild(marker);
			svgEl.appendChild(defs);
		}

		const rc = styleMode === "handwritten" ? rough.svg(svgEl) : null;
		const fontFamily = styleMode === "handwritten" ? '"Kalam", cursive' : "Georgia, serif";

		for (const edge of edges) {
			const a = pos.get(edge.from);
			const b = pos.get(edge.to);
			if (!a || !b) continue;

			const dx = b.x - a.x;
			const dy = b.y - a.y;
			const dist = Math.hypot(dx, dy) || 1;
			const ux = dx / dist;
			const uy = dy / dist;

			const sx = a.x + ux * nodeRadius;
			const sy = a.y + uy * nodeRadius;
			const ex = b.x - ux * (directed ? nodeRadius + 4 : nodeRadius);
			const ey = b.y - uy * (directed ? nodeRadius + 4 : nodeRadius);

			const curve = edge.curve ?? 0;
			const mx = (sx + ex) / 2 - uy * curve;
			const my = (sy + ey) / 2 + ux * curve;
			const pathD =
				curve !== 0
					? `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`
					: `M ${sx.toFixed(1)} ${sy.toFixed(1)} L ${ex.toFixed(1)} ${ey.toFixed(1)}`;

			if (rc) {
				const edgeNode =
					curve !== 0
						? rc.path(pathD, { stroke: ink, strokeWidth: 1.5, roughness: 1.15 })
						: rc.line(sx, sy, ex, ey, { stroke: ink, strokeWidth: 1.5, roughness: 1.15 });
				if (directed) {
					const pathChild = edgeNode.querySelector("path");
					pathChild?.setAttribute("marker-end", `url(#arrow-${arrowId})`);
				}
				svgEl.appendChild(edgeNode);
			} else {
				const p = document.createElementNS(ns, "path");
				p.setAttribute("d", pathD);
				p.setAttribute("fill", "none");
				p.setAttribute("stroke", ink);
				p.setAttribute("stroke-width", "1.6");
				if (directed) p.setAttribute("marker-end", `url(#arrow-${arrowId})`);
				svgEl.appendChild(p);
			}

			const lbl = edge.weight !== undefined ? String(edge.weight) : edge.label;
			if (lbl !== undefined && lbl !== "") {
				const lx = curve !== 0 ? (sx + 2 * mx + ex) / 4 : (sx + ex) / 2;
				const ly = curve !== 0 ? (sy + 2 * my + ey) / 4 : (sy + ey) / 2;
				const boxW = Math.max(18, lbl.length * 7 + 8);
				const rect = document.createElementNS(ns, "rect");
				rect.setAttribute("x", (lx - boxW / 2).toFixed(1));
				rect.setAttribute("y", (ly - 9).toFixed(1));
				rect.setAttribute("width", String(boxW));
				rect.setAttribute("height", "18");
				rect.setAttribute("rx", "4");
				rect.setAttribute("fill", bg);
				rect.setAttribute("stroke", border);
				rect.setAttribute("stroke-width", "0.9");
				svgEl.appendChild(rect);

				const txt = document.createElementNS(ns, "text");
				txt.setAttribute("x", lx.toFixed(1));
				txt.setAttribute("y", (ly + 4).toFixed(1));
				txt.setAttribute("text-anchor", "middle");
				txt.setAttribute("font-size", "11.5");
				txt.setAttribute("font-weight", "700");
				txt.setAttribute("font-family", fontFamily);
				txt.setAttribute("fill", accent);
				txt.textContent = lbl;
				svgEl.appendChild(txt);
			}
		}

		for (const n of pos.values()) {
			if (rc) {
				const circ = rc.circle(n.x, n.y, nodeRadius * 2, {
					fill: bg,
					fillStyle: "solid",
					stroke: ink,
					strokeWidth: 1.6,
					roughness: 1.2
				});
				svgEl.appendChild(circ);
			} else {
				const circ = document.createElementNS(ns, "circle");
				circ.setAttribute("cx", n.x.toFixed(1));
				circ.setAttribute("cy", n.y.toFixed(1));
				circ.setAttribute("r", String(nodeRadius));
				circ.setAttribute("fill", bg);
				circ.setAttribute("stroke", ink);
				circ.setAttribute("stroke-width", "1.7");
				svgEl.appendChild(circ);
			}
			const txt = document.createElementNS(ns, "text");
			txt.setAttribute("x", n.x.toFixed(1));
			txt.setAttribute("y", (n.y + 4).toFixed(1));
			txt.setAttribute("text-anchor", "middle");
			txt.setAttribute("font-size", "12.5");
			txt.setAttribute("font-weight", "700");
			txt.setAttribute("font-family", fontFamily);
			txt.setAttribute("fill", ink);
			txt.textContent = n.label;
			svgEl.appendChild(txt);
		}
	}, [spec, styleMode, arrowId]);

	if (spec.kind === "table") {
		return (
			<div className={`gp-qb-table-wrap ${styleMode}`}>
				<table className={`gp-qb-table ${styleMode}`}>
					<thead>
						<tr>
							{(spec.headers ?? []).map((h, i) => (
								<th key={i}>{String(h)}</th>
							))}
						</tr>
					</thead>
					<tbody>
						{(spec.rows ?? []).map((row, ri) => (
							<tr key={ri}>
								{row.map((cell, ci) => (
									<td key={ci}>{String(cell)}</td>
								))}
							</tr>
						))}
					</tbody>
				</table>
			</div>
		);
	}

	if (spec.kind === "math") {
		const isClean = styleMode === "clean";
		return (
			<div
				style={{
					margin: "10px 0",
					padding: isClean ? "4px 0" : "8px 12px",
					borderRadius: isClean ? "0" : "10px 4px 8px 5px / 5px 8px 4px 10px",
					border: isClean ? "none" : "1px dashed #cbd5e1",
					background: isClean ? "transparent" : "rgba(248, 246, 238, 0.55)",
					textAlign: "center",
					fontSize: "15.5px"
				}}
				dangerouslySetInnerHTML={{ __html: mathHtml }}
			/>
		);
	}

	if (spec.kind === "graph") {
		return (
			<div className={`gp-diagram-box ${styleMode}`}>
				<svg ref={svgRef} viewBox="0 0 460 250" role="img" aria-label="Question graph diagram" />
			</div>
		);
	}

	return null;
}
