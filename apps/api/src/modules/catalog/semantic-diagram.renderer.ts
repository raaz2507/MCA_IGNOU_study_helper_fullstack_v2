import katex from "katex";

export interface SemanticGraphNode {
	id: string;
	label?: string;
	x?: number;
	y?: number;
}

export interface SemanticGraphEdge {
	from: string;
	to: string;
	weight?: string | number;
	label?: string;
	curve?: number;
}

export interface SemanticTreeNode {
	label: string;
	edgeLabel?: string;
	children?: SemanticTreeNode[];
}

export interface SemanticMediaItem {
	id: string;
	kind: "table" | "graph" | "tree" | "matrix" | "math" | "svg" | "image" | string;
	file?: string;
	headers?: string[];
	rows?: Array<Array<string | number>>;
	content?: string;
	directed?: boolean;
	weighted?: boolean;
	nodes?: SemanticGraphNode[];
	edges?: SemanticGraphEdge[];
	root?: SemanticTreeNode;
	label?: string;
	text?: string;
	lhs?: string;
	cases?: Array<{ expr: string; cond: string }>;
}

let svgInstanceCounter = 0;

function esc(raw: string | number): string {
	return String(raw)
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");
}

export function renderSemanticGraphSvg(item: SemanticMediaItem): string {
	const nodes = item.nodes ?? [];
	const edges = item.edges ?? [];
	if (!nodes.length) return "";

	const uid = ++svgInstanceCounter;
	const markerId = `gp-arrow-${uid}`;
	const width = 460;
	const height = 250;
	const padX = 48;
	const padY = 36;

	const pos = new Map<string, { x: number; y: number; label: string }>();
	const nCount = nodes.length;
	nodes.forEach((node, idx) => {
		const hasCoords = typeof node.x === "number" && typeof node.y === "number";
		const angle = (2 * Math.PI * idx) / nCount - Math.PI / 2;
		const px = hasCoords
			? padX + (node.x! / 100) * (width - 2 * padX)
			: width / 2 + Math.cos(angle) * 145;
		const py = hasCoords
			? padY + (node.y! / 100) * (height - 2 * padY)
			: height / 2 + Math.sin(angle) * 85;
		pos.set(node.id, { x: px, y: py, label: node.label ?? node.id });
	});

	const nodeRadius = 17;
	const directed = Boolean(item.directed);
	const markerDef = directed
		? `<defs><marker id="${markerId}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="#1e293b"/></marker></defs>`
		: "";

	const edgeSvg = edges
		.map((edge) => {
			const a = pos.get(edge.from);
			const b = pos.get(edge.to);
			if (!a || !b) return "";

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
			const pathD = curve !== 0 ? `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}` : `M ${sx.toFixed(1)} ${sy.toFixed(1)} L ${ex.toFixed(1)} ${ey.toFixed(1)}`;
			const markerAttr = directed ? ` marker-end="url(#${markerId})"` : "";

			const lbl = edge.weight !== undefined ? String(edge.weight) : edge.label;
			let labelSvg = "";
			if (lbl !== undefined && lbl !== "") {
				const lx = curve !== 0 ? (sx + 2 * mx + ex) / 4 : (sx + ex) / 2;
				const ly = curve !== 0 ? (sy + 2 * my + ey) / 4 : (sy + ey) / 2;
				const boxW = Math.max(18, lbl.length * 7 + 8);
				labelSvg = `<rect x="${(lx - boxW / 2).toFixed(1)}" y="${(ly - 9).toFixed(1)}" width="${boxW}" height="18" rx="4" fill="#ffffff" stroke="#cbd5e1" stroke-width="0.8"/><text x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" text-anchor="middle" font-size="11" font-family="Georgia, serif" font-weight="600" fill="#0f172a">${esc(lbl)}</text>`;
			}

			return `<path d="${pathD}" fill="none" stroke="#334155" stroke-width="1.6"${markerAttr}/>${labelSvg}`;
		})
		.join("");

	const nodeSvg = Array.from(pos.values())
		.map(
			(n) =>
				`<circle cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="${nodeRadius}" fill="#f8fafc" stroke="#1e293b" stroke-width="1.7"/><text x="${n.x.toFixed(1)}" y="${(n.y + 4).toFixed(1)}" text-anchor="middle" font-size="12" font-family="Georgia, serif" font-weight="700" fill="#0f172a">${esc(n.label)}</text>`
		)
		.join("");

	return `<div style="margin:12px 0;text-align:center;"><svg viewBox="0 0 ${width} ${height}" style="width:100%;max-width:440px;height:auto;border:1px solid #e2e8f0;border-radius:8px;background:#ffffff;" role="img" aria-label="Graph diagram">${markerDef}${edgeSvg}${nodeSvg}</svg></div>`;
}

export function renderSemanticTreeSvg(item: SemanticMediaItem): string {
	if (!item.root) return "";

	interface LaidOutNode {
		label: string;
		edgeLabel?: string;
		x: number;
		y: number;
		parentX?: number;
		parentY?: number;
	}

	function countLeaves(node: SemanticTreeNode): number {
		if (!node.children?.length) return 1;
		return node.children.reduce((sum, c) => sum + countLeaves(c), 0);
	}

	function maxDepth(node: SemanticTreeNode): number {
		if (!node.children?.length) return 1;
		return 1 + Math.max(...node.children.map(maxDepth));
	}

	const totalLeaves = Math.max(1, countLeaves(item.root));
	const depth = maxDepth(item.root);
	const width = Math.max(360, totalLeaves * 68);
	const height = Math.max(170, depth * 64 + 32);
	const placed: LaidOutNode[] = [];

	let leafCursor = 0;
	function layout(node: SemanticTreeNode, level: number, parent?: { x: number; y: number }): { x: number; y: number } {
		const y = 32 + level * 60;
		let x: number;
		if (!node.children?.length) {
			x = ((leafCursor + 0.5) / totalLeaves) * (width - 40) + 20;
			leafCursor += 1;
		} else {
			const childCoords = node.children.map((c) => layout(c, level + 1, undefined));
			x = childCoords.reduce((s, c) => s + c.x, 0) / childCoords.length;
			for (const idx in node.children) {
				const childCoord = childCoords[Number(idx)]!;
				const match = placed.find((p) => p.x === childCoord.x && p.y === childCoord.y);
				if (match) {
					match.parentX = x;
					match.parentY = y;
				}
			}
		}
		placed.push({ label: node.label, edgeLabel: node.edgeLabel, x, y, parentX: parent?.x, parentY: parent?.y });
		return { x, y };
	}

	layout(item.root, 0);

	const edgesSvg = placed
		.filter((n) => n.parentX !== undefined && n.parentY !== undefined)
		.map((n) => {
			const line = `<line x1="${n.parentX!.toFixed(1)}" y1="${n.parentY!.toFixed(1)}" x2="${n.x.toFixed(1)}" y2="${n.y.toFixed(1)}" stroke="#334155" stroke-width="1.5"/>`;
			if (!n.edgeLabel) return line;
			const mx = (n.parentX! + n.x) / 2;
			const my = (n.parentY! + n.y) / 2;
			return `${line}<rect x="${(mx - 10).toFixed(1)}" y="${(my - 8).toFixed(1)}" width="20" height="16" rx="3" fill="#ffffff"/><text x="${mx.toFixed(1)}" y="${(my + 4).toFixed(1)}" text-anchor="middle" font-size="11" font-family="Georgia, serif" font-weight="600" fill="#0f172a">${esc(n.edgeLabel)}</text>`;
		})
		.join("");

	const nodesSvg = placed
		.map((n) => {
			const rx = Math.max(16, n.label.length * 4.5 + 8);
			return `<ellipse cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" rx="${rx.toFixed(1)}" ry="14" fill="#f8fafc" stroke="#1e293b" stroke-width="1.5"/><text x="${n.x.toFixed(1)}" y="${(n.y + 4).toFixed(1)}" text-anchor="middle" font-size="11.5" font-family="Georgia, serif" font-weight="700" fill="#0f172a">${esc(n.label)}</text>`;
		})
		.join("");

	return `<div style="margin:12px 0;text-align:center;"><svg viewBox="0 0 ${width} ${height}" style="width:100%;max-width:440px;height:auto;border:1px solid #e2e8f0;border-radius:8px;background:#ffffff;" role="img" aria-label="Tree diagram">${edgesSvg}${nodesSvg}</svg></div>`;
}

export function renderSemanticMatrixHtml(item: SemanticMediaItem): string {
	const rows = item.rows ?? [];
	if (!rows.length) return "";
	const labelHtml = item.label ? `<span style="font-weight:700;margin-right:8px;">${esc(item.label)} =</span>` : "";
	const cellsHtml = rows
		.map((r) => `<tr>${r.map((c) => `<td style="border:none;padding:3px 9px;text-align:center;">${esc(c)}</td>`).join("")}</tr>`)
		.join("");
	return `<div style="margin:12px 0;display:flex;align-items:center;justify-content:center;font-family:'Cambria Math',Georgia,serif;font-size:15px;">${labelHtml}<div style="display:inline-block;border-left:2px solid #1e293b;border-right:2px solid #1e293b;border-radius:4px;padding:2px 4px;"><table style="width:auto;margin:0;border-collapse:collapse;"><tbody>${cellsHtml}</tbody></table></div></div>`;
}

export function renderInlineMathText(rawText: string): string {
	// Split on $...$ inline LaTeX tokens first, escape prose, render math with KaTeX MathML
	const parts = rawText.split(/(\$[^$\n]+\$)/g);
	return parts
		.map((part) => {
			if (part.startsWith("$") && part.endsWith("$") && part.length > 2) {
				const latex = part.slice(1, -1);
				try {
					return katex.renderToString(latex, { output: "mathml", throwOnError: false, displayMode: false });
				} catch {
					return esc(part);
				}
			}
			return esc(part)
				.replace(/\^\{([^}]+)\}/g, "<sup>$1</sup>")
				.replace(/\^([0-9a-zA-Z]+)/g, "<sup>$1</sup>")
				.replace(/_\{([^}]+)\}/g, "<sub>$1</sub>")
				.replace(/_([0-9a-zA-Z]+)/g, "<sub>$1</sub>");
		})
		.join("");
}

export function renderSemanticMathHtml(item: SemanticMediaItem): string {
	if (item.cases?.length) {
		const lhs = item.lhs ? `${item.lhs} = ` : "";
		const caseLines = item.cases.map((c) => `${c.expr} & \\text{${c.cond}}`).join(" \\\\ ");
		const latex = `${lhs}\\begin{cases} ${caseLines} \\end{cases}`;
		try {
			const mathHtml = katex.renderToString(latex, { output: "mathml", throwOnError: false, displayMode: true });
			return `<div style="margin:12px 0;text-align:center;font-size:15px;">${mathHtml}</div>`;
		} catch {
			// Fallback to clean HTML table if KaTeX fails
		}
		const lhsHtml = item.lhs ? `<span style="font-weight:600;margin-right:8px;">${esc(item.lhs)} =</span>` : "";
		const rows = item.cases
			.map(
				(c) =>
					`<tr><td style="border:none;padding:2px 12px 2px 6px;">${renderInlineMathText(c.expr)}</td><td style="border:none;padding:2px 6px;color:#475569;">${renderInlineMathText(c.cond)}</td></tr>`
			)
			.join("");
		return `<div style="margin:12px 0;display:flex;align-items:center;justify-content:center;font-family:'Cambria Math',Georgia,serif;font-size:15px;">${lhsHtml}<span style="font-size:28px;font-weight:300;line-height:1;margin-right:4px;">{</span><table style="width:auto;margin:0;border-collapse:collapse;"><tbody>${rows}</tbody></table></div>`;
	}
	if (item.text) {
		try {
			const mathHtml = katex.renderToString(item.text, { output: "mathml", throwOnError: false, displayMode: true });
			return `<div style="margin:10px 0;padding:8px 14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;text-align:center;font-size:15px;">${mathHtml}</div>`;
		} catch {
			return `<div style="margin:10px 0;padding:8px 14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;text-align:center;font-family:'Cambria Math',Georgia,serif;font-size:15px;">${renderInlineMathText(item.text)}</div>`;
		}
	}
	return "";
}
