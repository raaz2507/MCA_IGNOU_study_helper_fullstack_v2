import katex from "katex";
import type { SheetAnswerSection, SheetDiagramSpec } from "./HandwrittenSheet";

export type FlatAnswerBlock =
	| { kind: "heading"; text: string; blockId?: string }
	| { kind: "paragraph"; text: string; blockId?: string }
	| { kind: "code"; text: string; blockId?: string }
	| { kind: "diagram"; spec: SheetDiagramSpec; blockId?: string }
	| { kind: "highlight"; text: string; blockId?: string };

export interface PaginatedSheetPage {
	showQuestion: boolean;
	blocks: FlatAnswerBlock[];
}

function esc(raw: string): string {
	return raw
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");
}

export function renderInlineMath(rawText: string): string {
	return rawText
		.split(/(\$[^$\n]+\$)/g)
		.map((part) => {
			if (part.startsWith("$") && part.endsWith("$") && part.length > 2) {
				try {
					return katex.renderToString(part.slice(1, -1), { output: "mathml", throwOnError: false, displayMode: false });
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

export function renderDisplayMathHtml(spec: SheetDiagramSpec): string {
	if (spec.cases?.length) {
		const lhs = spec.lhs ? `${spec.lhs} = ` : "";
		const caseLines = spec.cases.map((c) => `${c.expr} & \\text{${c.cond}}`).join(" \\\\ ");
		return katex.renderToString(`${lhs}\\begin{cases} ${caseLines} \\end{cases}`, {
			output: "mathml",
			throwOnError: false,
			displayMode: true
		});
	}
	if (spec.text) {
		return katex.renderToString(spec.text, { output: "mathml", throwOnError: false, displayMode: true });
	}
	return "";
}

/** Splits text on whitespace while keeping `$...$` math spans atomic. */
function splitPreservingMath(text: string): string[] {
	const tokens: string[] = [];
	const parts = text.split(/(\$[^$\n]+\$)/g);
	for (const part of parts) {
		if (!part) continue;
		if (part.startsWith("$") && part.endsWith("$") && part.length > 2) {
			tokens.push(part);
		} else {
			for (const w of part.trim().split(/\s+/)) {
				if (w) tokens.push(w);
			}
		}
	}
	return tokens;
}

function flattenSections(sections: SheetAnswerSection[]): FlatAnswerBlock[] {
	const flat: FlatAnswerBlock[] = [];
	for (const sec of sections) {
		if (sec.heading) flat.push({ kind: "heading", text: sec.heading, blockId: sec.blockIds?.heading });
		(sec.paragraphs ?? []).forEach((p, idx) => {
			if (p.trim()) flat.push({ kind: "paragraph", text: p, blockId: sec.blockIds?.paragraphs?.[idx] });
		});
		if (sec.code?.trim()) flat.push({ kind: "code", text: sec.code, blockId: sec.blockIds?.code });
		if (sec.diagram) flat.push({ kind: "diagram", spec: sec.diagram, blockId: sec.blockIds?.diagram });
		if (sec.highlight?.trim()) flat.push({ kind: "highlight", text: sec.highlight, blockId: sec.blockIds?.highlight });
	}
	return flat;
}

function createDiagramProbeEl(spec: SheetDiagramSpec): HTMLElement {
	if (spec.kind === "table") {
		const wrap = document.createElement("div");
		wrap.style.textAlign = "center";
		const inner = document.createElement("div");
		inner.className = "hw-table-wrap";
		const tbl = document.createElement("table");
		tbl.className = "hw-table";
		const thead = document.createElement("thead");
		const htr = document.createElement("tr");
		for (const h of spec.headers ?? []) {
			const th = document.createElement("th");
			th.textContent = String(h);
			htr.appendChild(th);
		}
		thead.appendChild(htr);
		tbl.appendChild(thead);
		const tbody = document.createElement("tbody");
		for (const r of spec.rows ?? []) {
			const tr = document.createElement("tr");
			for (const c of r) {
				const td = document.createElement("td");
				td.textContent = String(c);
				tr.appendChild(td);
			}
			tbody.appendChild(tr);
		}
		tbl.appendChild(tbody);
		inner.appendChild(tbl);
		wrap.appendChild(inner);
		return wrap;
	}
	if (spec.kind === "graph") {
		const box = document.createElement("div");
		box.className = "hw-diagram-wrap";
		box.style.height = "300px";
		return box;
	}
	const mathDiv = document.createElement("div");
	mathDiv.style.textAlign = "center";
	mathDiv.style.margin = "4px 0";
	mathDiv.innerHTML = renderDisplayMathHtml(spec);
	return mathDiv;
}

function createBlockProbeEl(block: FlatAnswerBlock): HTMLElement {
	switch (block.kind) {
		case "heading": {
			const d = document.createElement("div");
			d.className = "hw-ans-heading";
			d.textContent = block.text;
			return d;
		}
		case "paragraph": {
			const p = document.createElement("p");
			p.style.margin = "0";
			p.innerHTML = renderInlineMath(block.text);
			return p;
		}
		case "code": {
			const pre = document.createElement("pre");
			pre.className = "hw-code-block";
			pre.textContent = block.text;
			return pre;
		}
		case "diagram":
			return createDiagramProbeEl(block.spec);
		case "highlight": {
			const d = document.createElement("div");
			d.className = "hw-highlight";
			d.textContent = block.text;
			return d;
		}
	}
}

export function paginateWithDomMeasurement(params: {
	textLines: string[];
	mediaSpecs: Array<{ key: string; spec: SheetDiagramSpec }>;
	answerSections?: SheetAnswerSection[] | null;
	styleMode: "handwritten" | "clean";
	paperStyle?: "ruled" | "cream" | "grid" | "plain";
	fontFamily?: string;
	sheetWidthPx: number;
}): PaginatedSheetPage[] {
	const { textLines, mediaSpecs, answerSections, styleMode, paperStyle = "ruled", fontFamily, sheetWidthPx } = params;
	const flat = flattenSections(answerSections ?? []);
	if (!flat.length || typeof document === "undefined") {
		return [{ showQuestion: true, blocks: flat }];
	}

	// Build hidden A4 probe matching exact CSS geometry & typography
	const probeSheet = document.createElement("div");
	probeSheet.className = `hw-sheet ${styleMode} paper-${paperStyle}${fontFamily ? " has-font-override" : ""}`;
	probeSheet.style.cssText = `position:fixed;top:-99999px;left:-99999px;width:${Math.max(320, Math.min(760, sheetWidthPx))}px;height:auto;visibility:hidden;pointer-events:none;overflow:visible;`;
	if (fontFamily) {
		probeSheet.style.setProperty("--hw-font-override", fontFamily);
	}

	const probeZone = document.createElement("div");
	probeZone.className = "hw-writing-zone";
	probeZone.style.height = "auto";
	probeZone.style.overflow = "visible";
	probeSheet.appendChild(probeZone);
	document.body.appendChild(probeSheet);

	const SAFE_USABLE_HEIGHT = 936; // 960px writing zone minus 24px (<1 line) bottom safety buffer

	const resetProbe = (includeQuestion: boolean): HTMLElement => {
		probeZone.innerHTML = "";
		if (includeQuestion) {
			const qBlock = document.createElement("div");
			qBlock.className = "hw-q-block";
			for (const line of textLines) {
				const p = document.createElement("p");
				p.style.margin = "0";
				p.innerHTML = renderInlineMath(line);
				qBlock.appendChild(p);
			}
			for (const ms of mediaSpecs) {
				qBlock.appendChild(createDiagramProbeEl(ms.spec));
			}
			probeZone.appendChild(qBlock);
		}
		const ansBlock = document.createElement("div");
		ansBlock.className = "hw-ans-block";
		probeZone.appendChild(ansBlock);
		return ansBlock;
	};

	const pages: PaginatedSheetPage[] = [];
	let isFirstPage = true;
	let curAnsEl = resetProbe(true);
	let curBlocks: FlatAnswerBlock[] = [];

	const pushPage = () => {
		pages.push({ showQuestion: isFirstPage, blocks: curBlocks });
		isFirstPage = false;
		curBlocks = [];
		curAnsEl = resetProbe(false);
	};

	const queue: FlatAnswerBlock[] = [...flat];
	try {
		while (queue.length > 0) {
			const block = queue.shift()!;
			const el = createBlockProbeEl(block);
			curAnsEl.appendChild(el);
			const heightWithBlock = probeZone.offsetHeight;

			if (block.kind === "heading") {
				// Prevent orphan heading at bottom of page (require >= 42px below heading)
				if (curBlocks.length > 0 && heightWithBlock > SAFE_USABLE_HEIGHT - 42) {
					curAnsEl.removeChild(el);
					pushPage();
					curAnsEl.appendChild(el);
				}
				curBlocks.push(block);
				continue;
			}

			if (heightWithBlock <= SAFE_USABLE_HEIGHT) {
				curBlocks.push(block);
				continue;
			}

			// Overflowed SAFE_USABLE_HEIGHT
			curAnsEl.removeChild(el);
			const remainingPx = SAFE_USABLE_HEIGHT - probeZone.offsetHeight;

			if (block.kind === "paragraph" && remainingPx >= 48) {
				const tokens = splitPreservingMath(block.text);
				if (tokens.length > 1) {
					let low = 1;
					let high = tokens.length;
					let bestFit = 0;
					const testP = document.createElement("p");
					testP.style.margin = "0";
					curAnsEl.appendChild(testP);

					while (low <= high) {
						const mid = Math.floor((low + high) / 2);
						testP.innerHTML = renderInlineMath(tokens.slice(0, mid).join(" "));
						if (probeZone.offsetHeight <= SAFE_USABLE_HEIGHT) {
							bestFit = mid;
							low = mid + 1;
						} else {
							high = mid - 1;
						}
					}
					curAnsEl.removeChild(testP);

					if (bestFit > 0 && bestFit < tokens.length) {
						const fitText = tokens.slice(0, bestFit).join(" ");
						const restText = tokens.slice(bestFit).join(" ");
						curAnsEl.appendChild(createBlockProbeEl({ kind: "paragraph", text: fitText, blockId: block.blockId }));
						curBlocks.push({ kind: "paragraph", text: fitText, blockId: block.blockId });
						pushPage();
						queue.unshift({ kind: "paragraph", text: restText, blockId: block.blockId });
						continue;
					}
				}
			}

			if (block.kind === "code" && remainingPx >= 75) {
				const codeLines = block.text.split("\n");
				if (codeLines.length > 3) {
					let low = 2;
					let high = codeLines.length;
					let bestLines = 0;
					const testPre = document.createElement("pre");
					testPre.className = "hw-code-block";
					curAnsEl.appendChild(testPre);

					while (low <= high) {
						const mid = Math.floor((low + high) / 2);
						testPre.textContent = codeLines.slice(0, mid).join("\n");
						if (probeZone.offsetHeight <= SAFE_USABLE_HEIGHT) {
							bestLines = mid;
							low = mid + 1;
						} else {
							high = mid - 1;
						}
					}
					curAnsEl.removeChild(testPre);

					if (bestLines >= 2 && bestLines < codeLines.length) {
						const fitCode = codeLines.slice(0, bestLines).join("\n");
						const restCode = codeLines.slice(bestLines).join("\n");
						curAnsEl.appendChild(createBlockProbeEl({ kind: "code", text: fitCode }));
						curBlocks.push({ kind: "code", text: fitCode });
						pushPage();
						queue.unshift({ kind: "code", text: restCode });
						continue;
					}
				}
			}

			// Atomic move to next page if current page already has content
			if (curBlocks.length > 0) {
				pushPage();
				curAnsEl.appendChild(el);
			}
			curBlocks.push(block);
		}

		if (curBlocks.length > 0 || pages.length === 0) {
			pages.push({ showQuestion: isFirstPage, blocks: curBlocks });
		}
	} finally {
		document.body.removeChild(probeSheet);
	}

	return pages;
}
