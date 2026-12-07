import katex from "katex";

export interface SemanticGraphNode {
	id: string;
	label?: string;
	x?: number;
	y?: number;
	initial?: boolean;
	accepting?: boolean;
	initialLabel?: string;
	goalLabel?: string;
}

export interface SemanticCircuitGate {
	id: string;
	type: "AND" | "OR" | "NOT" | "NAND" | "NOR" | "XOR" | "XNOR" | string;
	inputs: string[];
	output?: string;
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
	headerRows?: Array<Array<{ text: string; colspan?: number; rowspan?: number }>>;
	rows?: Array<Array<string | number>>;
	content?: string;
	directed?: boolean;
	weighted?: boolean;
	title?: string;
	nodes?: SemanticGraphNode[];
	edges?: SemanticGraphEdge[];
	root?: SemanticTreeNode;
	label?: string;
	text?: string;
	lhs?: string;
	cases?: Array<{ expr: string; cond: string }>;
	gates?: SemanticCircuitGate[];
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
	const width = 560;
	const height = nodes.length >= 7 ? 360 : 260;
	const padX = 48;
	const padY = 36;

	const pos = new Map<string, { x: number; y: number; label: string; initial: boolean; accepting: boolean; initialLabel?: string; goalLabel?: string }>();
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
		pos.set(node.id, {
			x: px,
			y: py,
			label: node.label ?? node.id,
			initial: Boolean(node.initial),
			accepting: Boolean(node.accepting),
			initialLabel: node.initialLabel,
			goalLabel: node.goalLabel,
		});
	});

	const directed = Boolean(item.directed);
	const isDotStyle =
		!directed &&
		!nodes.some((n) => n.initial || n.accepting) &&
		nodes.every((n) => (n.label ?? n.id).length <= 2);
	const nodeRadius = isDotStyle ? 4 : 17;
	const markerDef = directed
		? `<defs><marker id="${markerId}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="#1e293b"/></marker></defs>`
		: "";

	const edgeSvg = edges
		.map((edge) => {
			const a = pos.get(edge.from);
			const b = pos.get(edge.to);
			if (!a || !b) return "";

			if (edge.from === edge.to) {
				const sx = a.x - 7;
				const sy = a.y + nodeRadius - 2;
				const ex = a.x + 7;
				const ey = a.y + nodeRadius - 2;
				const loopD = `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${(a.x - 24).toFixed(1)} ${(a.y + 52).toFixed(1)}, ${(a.x + 24).toFixed(1)} ${(a.y + 52).toFixed(1)}, ${ex.toFixed(1)} ${ey.toFixed(1)}`;
				const markerAttr = directed ? ` marker-end="url(#${markerId})"` : "";
				const lbl = edge.weight !== undefined ? String(edge.weight) : edge.label;
				let labelSvg = "";
				if (lbl !== undefined && lbl !== "") {
					const lx = a.x;
					const ly = a.y + 48;
					const boxW = Math.max(18, lbl.length * 7 + 8);
					labelSvg = `<rect x="${(lx - boxW / 2).toFixed(1)}" y="${(ly - 9).toFixed(1)}" width="${boxW}" height="18" rx="4" fill="#ffffff" stroke="#cbd5e1" stroke-width="0.8"/><text x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" text-anchor="middle" font-size="11" font-family="Georgia, serif" font-weight="600" fill="#0f172a">${esc(lbl)}</text>`;
				}
				return `<path d="${loopD}" fill="none" stroke="#334155" stroke-width="1.6"${markerAttr}/>${labelSvg}`;
			}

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

	const posValues = Array.from(pos.values());
	const avgX = posValues.reduce((s, p) => s + p.x, 0) / posValues.length;
	const avgY = posValues.reduce((s, p) => s + p.y, 0) / posValues.length;

	const nodeSvg = posValues
		.map((n) => {
			if (isDotStyle) {
				const dx = n.x - avgX;
				const dy = n.y - avgY;
				const d = Math.hypot(dx, dy) || 1;
				const lx = n.x + (dx / d) * 14;
				const ly = n.y + (dy / d) * 14 + 4;
				return `<circle cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="${nodeRadius}" fill="#1e293b"/><text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" font-size="13" font-family="Georgia, serif" font-weight="700" fill="#0f172a">${esc(n.label)}</text>`;
			}
			const lblLen = (n.label || "").length;
			const pillW = lblLen > 3 ? Math.max(nodeRadius * 2, lblLen * 7.4 + 16) : nodeRadius * 2;
			const halfW = pillW / 2;
			const initArrow = n.initialLabel
				? `<path d="M ${(n.x + halfW + 26).toFixed(1)} ${(n.y - 16).toFixed(1)} L ${(n.x + halfW * 0.72 + 4).toFixed(1)} ${(n.y - nodeRadius * 0.68 - 2).toFixed(1)}" fill="none" stroke="#1e293b" stroke-width="1.5" marker-end="url(#${markerId})"/><text x="${(n.x + halfW + 30).toFixed(1)}" y="${(n.y - 13).toFixed(1)}" text-anchor="start" font-size="11.5" font-family="Georgia, serif" fill="#0f172a">${esc(n.initialLabel)}</text>`
				: n.initial
					? `<path d="M ${(n.x - halfW - 26).toFixed(1)} ${n.y.toFixed(1)} L ${(n.x - halfW - 4).toFixed(1)} ${n.y.toFixed(1)}" fill="none" stroke="#1e293b" stroke-width="1.7" marker-end="url(#${markerId})"/>`
					: "";
			const goalArrow = n.goalLabel
				? `<path d="M ${(n.x + halfW + 26).toFixed(1)} ${(n.y + 18).toFixed(1)} L ${(n.x + halfW * 0.72 + 4).toFixed(1)} ${(n.y + nodeRadius * 0.68 + 2).toFixed(1)}" fill="none" stroke="#1e293b" stroke-width="1.5" marker-end="url(#${markerId})"/><text x="${(n.x + halfW + 30).toFixed(1)}" y="${(n.y + 22).toFixed(1)}" text-anchor="start" font-size="11.5" font-family="Georgia, serif" fill="#0f172a">${esc(n.goalLabel)}</text>`
				: "";
			if (lblLen > 3) {
				const innerRect = n.accepting
					? `<rect x="${(n.x - halfW + 4).toFixed(1)}" y="${(n.y - nodeRadius + 4).toFixed(1)}" width="${(pillW - 8).toFixed(1)}" height="${(nodeRadius * 2 - 8).toFixed(1)}" rx="${nodeRadius - 4}" fill="none" stroke="#1e293b" stroke-width="1.3"/>`
					: "";
				return `${initArrow}${goalArrow}<rect x="${(n.x - halfW).toFixed(1)}" y="${(n.y - nodeRadius).toFixed(1)}" width="${pillW.toFixed(1)}" height="${(nodeRadius * 2).toFixed(1)}" rx="${nodeRadius}" fill="#f8fafc" stroke="#1e293b" stroke-width="1.7"/>${innerRect}<text x="${n.x.toFixed(1)}" y="${(n.y + 4).toFixed(1)}" text-anchor="middle" font-size="11" font-family="Georgia, serif" font-weight="700" fill="#0f172a">${esc(n.label)}</text>`;
			}
			const innerRing = n.accepting
				? `<circle cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="${nodeRadius - 4}" fill="none" stroke="#1e293b" stroke-width="1.3"/>`
				: "";
			return `${initArrow}${goalArrow}<circle cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="${nodeRadius}" fill="#f8fafc" stroke="#1e293b" stroke-width="1.7"/>${innerRing}<text x="${n.x.toFixed(1)}" y="${(n.y + 4).toFixed(1)}" text-anchor="middle" font-size="12" font-family="Georgia, serif" font-weight="700" fill="#0f172a">${esc(n.label)}</text>`;
		})
		.join("");

	const maxLabelPad = Math.max(28, ...posValues.map((p) => ((p.label || "").length > 3 ? (p.label || "").length * 4 + 22 : 28)));
	const hasRightAnnotation = posValues.some((p) => Boolean(p.initialLabel || p.goalLabel));
	const curvePts: Array<{ x: number; y: number }> = [];
	for (const edge of edges) {
		if (!edge.curve) continue;
		const a = pos.get(edge.from);
		const b = pos.get(edge.to);
		if (!a || !b || a === b) continue;
		const dx = b.x - a.x;
		const dy = b.y - a.y;
		const dist = Math.hypot(dx, dy) || 1;
		const ux = dx / dist;
		const uy = dy / dist;
		const mx = (a.x + b.x) / 2 - uy * edge.curve;
		const my = (a.y + b.y) / 2 + ux * edge.curve;
		curvePts.push({ x: (a.x + 2 * mx + b.x) / 4, y: (a.y + 2 * my + b.y) / 4 });
	}
	const allX = [...posValues.map((p) => p.x), ...curvePts.map((p) => p.x)];
	const allY = [...posValues.map((p) => p.y), ...curvePts.map((p) => p.y)];
	const minX = Math.min(...allX) - (isDotStyle ? 28 : Math.max(42, maxLabelPad));
	const maxX = Math.max(...allX) + (isDotStyle ? 28 : Math.max(42, maxLabelPad)) + (hasRightAnnotation ? 64 : 0);
	const minY = Math.min(...allY) - (isDotStyle ? 24 : 32);
	const hasSelfLoop = edges.some((e) => e.from === e.to);
	const maxY = Math.max(...allY) + (hasSelfLoop ? 64 : isDotStyle ? 24 : 32);
	const vbW = Math.max(120, maxX - minX);
	const vbH = Math.max(80, maxY - minY);

	const caption = (item.title || item.label || "").trim();
	const cleanCap = caption.replace(/\$/g, "");
	const centerFree =
		isDotStyle &&
		posValues.every((p) => Math.hypot(p.x - avgX, p.y - avgY) > 28) &&
		cleanCap.length > 0 &&
		cleanCap.length <= 5 &&
		!/^G/i.test(cleanCap);

	let centerTextSvg = "";
	let captionHtml = "";
	if (caption) {
		if (centerFree) {
			const subM = cleanCap.match(/^([A-Za-z]+)_?\{?([0-9A-Za-z]+)\}?$/);
			const svgLabel = subM
				? `${esc(subM[1]!)}<tspan dy="4" font-size="11">${esc(subM[2]!)}</tspan>`
				: esc(cleanCap);
			centerTextSvg = `<text x="${avgX.toFixed(1)}" y="${(avgY + 5).toFixed(1)}" text-anchor="middle" font-size="17" font-family="Georgia, serif" font-weight="600" fill="#0f172a">${svgLabel}</text>`;
		} else {
			captionHtml = `<div style="margin-top:2px;font-family:Georgia,serif;font-weight:700;font-size:13px;color:#0f172a;">${renderInlineMathText(caption)}</div>`;
		}
	}

	return `<div style="margin:8px 0;text-align:center;"><svg viewBox="${minX.toFixed(1)} ${minY.toFixed(1)} ${vbW.toFixed(1)} ${vbH.toFixed(1)}" style="width:100%;max-width:${Math.min(560, Math.round(vbW * 1.15))}px;height:auto;background:transparent;" role="img" aria-label="Graph diagram">${markerDef}${edgeSvg}${nodeSvg}${centerTextSvg}</svg>${captionHtml}</div>`;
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

export function renderSemanticCircuitSvg(item: SemanticMediaItem): string {
	const gates = item.gates ?? [];
	if (!gates.length) return "";

	const producedBy = new Map<string, SemanticCircuitGate>();
	for (const g of gates) {
		producedBy.set(g.output || g.id, g);
	}

	const levelMemo = new Map<string, number>();
	const getLevel = (sig: string, visiting = new Set<string>()): number => {
		if (levelMemo.has(sig)) return levelMemo.get(sig)!;
		const gate = producedBy.get(sig);
		if (!gate || visiting.has(sig)) return 0;
		visiting.add(sig);
		const lvl = 1 + Math.max(0, ...gate.inputs.map((inp) => getLevel(inp, visiting)));
		visiting.delete(sig);
		levelMemo.set(sig, lvl);
		return lvl;
	};

	const maxLevel = Math.max(1, ...gates.map((g) => getLevel(g.output || g.id)));
	const byLevel = new Map<number, SemanticCircuitGate[]>();
	for (const g of gates) {
		const lvl = getLevel(g.output || g.id);
		const list = byLevel.get(lvl) ?? [];
		list.push(g);
		byLevel.set(lvl, list);
	}

	const primaryInputs: string[] = [];
	for (const g of gates) {
		for (const inp of g.inputs) {
			if (!producedBy.has(inp) && !primaryInputs.includes(inp)) primaryInputs.push(inp);
		}
	}

	const colWidth = 105;
	const leftPad = 48;
	const rowGap = 54;
	const maxRows = Math.max(primaryInputs.length, ...Array.from(byLevel.values()).map((l) => l.length));
	const height = Math.max(130, maxRows * rowGap + 36);
	const width = leftPad + maxLevel * colWidth + 70;

	const outPos = new Map<string, { x: number; y: number }>();
	const parts: string[] = [];

	primaryInputs.forEach((inp, idx) => {
		const y = ((idx + 1) / (primaryInputs.length + 1)) * (height - 20) + 10;
		outPos.set(inp, { x: leftPad, y });
		parts.push(`<text x="${leftPad - 12}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="13" font-family="Georgia, serif" font-style="italic" font-weight="700" fill="#0f172a">${esc(inp)}</text>`);
	});

	for (let lvl = 1; lvl <= maxLevel; lvl++) {
		const lvlGates = byLevel.get(lvl) ?? [];
		const gx = leftPad + lvl * colWidth - 36;
		lvlGates.forEach((g, idx) => {
			const gy = ((idx + 1) / (lvlGates.length + 1)) * (height - 20) + 10;
			const kind = g.type.toUpperCase();
			const hasBubble = kind === "NOT" || kind === "NAND" || kind === "NOR" || kind === "XNOR";
			const gateW = kind === "NOT" ? 26 : 38;
			const gateH = kind === "NOT" ? 24 : 34;

			// Draw input wires
			const nIn = g.inputs.length;
			g.inputs.forEach((inp, iIdx) => {
				const src = outPos.get(inp);
				if (!src) return;
				const iy = nIn === 1 ? gy : gy - 9 + (iIdx / Math.max(1, nIn - 1)) * 18;
				const ix = kind === "OR" || kind === "NOR" || kind === "XOR" || kind === "XNOR" ? gx + 4 : gx;
				const midX = (src.x + ix) / 2;
				parts.push(`<polyline points="${src.x.toFixed(1)},${src.y.toFixed(1)} ${midX.toFixed(1)},${src.y.toFixed(1)} ${midX.toFixed(1)},${iy.toFixed(1)} ${ix.toFixed(1)},${iy.toFixed(1)}" fill="none" stroke="#334155" stroke-width="1.6"/>`);
			});

			// Draw gate body
			const top = gy - gateH / 2;
			const bot = gy + gateH / 2;
			if (kind === "NOT") {
				parts.push(`<path d="M ${gx} ${top} L ${gx + gateW} ${gy} L ${gx} ${bot} Z" fill="#f8fafc" stroke="#1e293b" stroke-width="1.7"/>`);
			} else if (kind === "AND" || kind === "NAND") {
				const r = gateH / 2;
				parts.push(`<path d="M ${gx} ${top} L ${gx + gateW - r} ${top} A ${r} ${r} 0 0 1 ${gx + gateW - r} ${bot} L ${gx} ${bot} Z" fill="#f8fafc" stroke="#1e293b" stroke-width="1.7"/>`);
			} else {
				const xShift = kind === "XOR" || kind === "XNOR" ? 5 : 0;
				if (xShift > 0) {
					parts.push(`<path d="M ${gx - 5} ${top} Q ${gx + 2} ${gy} ${gx - 5} ${bot}" fill="none" stroke="#1e293b" stroke-width="1.7"/>`);
				}
				parts.push(`<path d="M ${gx} ${top} Q ${gx + 18} ${top} ${gx + gateW} ${gy} Q ${gx + 18} ${bot} ${gx} ${bot} Q ${gx + 8} ${gy} ${gx} ${top} Z" fill="#f8fafc" stroke="#1e293b" stroke-width="1.7"/>`);
			}

			let outX = gx + gateW;
			if (hasBubble) {
				parts.push(`<circle cx="${outX + 4}" cy="${gy}" r="3.8" fill="#ffffff" stroke="#1e293b" stroke-width="1.6"/>`);
				outX += 8;
			}
			const outSig = g.output || g.id;
			outPos.set(outSig, { x: outX, y: gy });

			// Final output stub if not consumed by another gate
			const isConsumed = gates.some((other) => other.inputs.includes(outSig));
			if (!isConsumed) {
				const endX = outX + 26;
				parts.push(`<line x1="${outX}" y1="${gy}" x2="${endX}" y2="${gy}" stroke="#334155" stroke-width="1.6"/>`);
				parts.push(`<text x="${endX + 8}" y="${(gy + 4).toFixed(1)}" font-size="13" font-family="Georgia, serif" font-style="italic" font-weight="700" fill="#0f172a">${esc(outSig)}</text>`);
			}
		});
	}

	return `<div style="margin:12px 0;text-align:center;"><svg viewBox="0 0 ${width} ${height}" style="width:100%;max-width:460px;height:auto;border:1px solid #e2e8f0;border-radius:8px;background:#ffffff;" role="img" aria-label="Logic circuit diagram">${parts.join("")}</svg></div>`;
}
