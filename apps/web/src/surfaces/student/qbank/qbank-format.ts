import katex from "katex";
import type { QBankDiagramSpec } from "./qbank.types.js";

export type RepeatFilter = "ALL" | "HIGH_YIELD" | "EXACT" | "SIMILAR" | "UNIQUE" | "BOOKMARKED" | "UNREVISED";

function escapeHtml(raw: string): string {
	return raw
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");
}

export function renderInlineMathHtml(rawText: string): string {
	const parts = rawText.split(/(\$[^$\n]+\$)/g);
	return parts
		.map((part) => {
			if (part.startsWith("$") && part.endsWith("$") && part.length > 2) {
				try {
					return katex.renderToString(part.slice(1, -1), { output: "mathml", throwOnError: false, displayMode: false });
				} catch {
					return escapeHtml(part);
				}
			}
			return escapeHtml(part)
				.replace(/\^\{([^}]+)\}/g, "<sup>$1</sup>")
				.replace(/\^([0-9a-zA-Z]+)/g, "<sup>$1</sup>")
				.replace(/_\{([^}]+)\}/g, "<sub>$1</sub>")
				.replace(/_([0-9a-zA-Z]+)/g, "<sub>$1</sub>");
		})
		.join("");
}

export function formatQNum(raw: string): string {
	const romanSub = raw.match(/^(\d+)([a-z])(viii|vii|iii|vi|iv|ii|ix|i|v|x)$/i);
	if (romanSub) {
		return `${romanSub[1]}. (${romanSub[2]})(${romanSub[3]!.toLowerCase()})`;
	}
	const m = raw.match(/^(\d+)([a-z]*)$/i);
	if (!m) return raw;
	return m[2] ? `${m[1]}. (${m[2]})` : `${m[1]}.`;
}

export function parseQuestionPromptParts(questionText: string, media: Array<{ id: string; spec: QBankDiagramSpec }>) {
	const rawLines = questionText
		.split(/\r?\n+/)
		.map((l) => l.trim())
		.filter(Boolean);
	const lines = rawLines.flatMap((l) =>
		/^\((?:i|ii|iii|iv|v|vi|vii|viii|ix|x)\)\s+/i.test(l)
			? l.split(/\s+(?=\((?:ii|iii|iv|v|vi|vii|viii|ix|x)\)\s+)/i)
			: [l]
	);
	const mediaMap = new Map(media.map((m) => [m.id, m.spec]));
	const mediaTokenRe = /^\{\{MEDIA:([^}]+)\}\}$/;
	const textLines: string[] = [];
	const mediaSpecs: Array<{ key: string; spec: QBankDiagramSpec }> = [];

	lines.forEach((line, idx) => {
		const m = line.match(mediaTokenRe);
		if (m) {
			const spec = mediaMap.get(m[1]!);
			if (spec) mediaSpecs.push({ key: `${m[1]!}-${idx}`, spec });
		} else {
			textLines.push(line);
		}
	});
	return { textLines, mediaSpecs };
}
