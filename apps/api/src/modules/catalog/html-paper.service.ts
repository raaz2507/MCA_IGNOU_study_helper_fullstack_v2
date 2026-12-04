import fs from "node:fs";
import path from "node:path";
import { ErrorCode } from "@gyanpath/shared";
import { env } from "../../config/env.js";
import { AppError } from "../../shared/errors/app-error.js";
import {
	findQBankSubjectDir,
	loadQBankCached,
	resolveQBankRoot,
	type QBankDiagramMap,
	type QBankI18nMap,
	type QBankMediaItem,
	type QBankMediaRef,
	type QBankMetadata
} from "./qbank-content.repository.js";
import {
	renderInlineMathText,
	renderSemanticGraphSvg,
	renderSemanticMathHtml,
	renderSemanticMatrixHtml,
	renderSemanticTreeSvg
} from "./semantic-diagram.renderer.js";

export interface HtmlPaperSection {
	id: string;
	label: string;
}

export interface HtmlPaperItem {
	id: string;
	title: string;
	path: string;
	sections: HtmlPaperSection[];
}

const FALLBACK_PAPER_STYLE = `
<style>
  *, *::before, *::after { box-sizing: border-box; }
  html, body { background: transparent; margin: 0; padding: 0; }
  body { font-family: Georgia, "Times New Roman", serif; line-height: 1.55; color: #1e293b; font-size: 14px; }
  .page { width: min(100%, 700px); min-height: 794px; margin: 0 auto 24px; padding: 32px 40px; border: 1px solid #e2e8f0; border-radius: 10px; background: #ffffff; box-shadow: 0 2px 10px rgba(15, 23, 42, 0.06); }
  .q-row { display: flex; align-items: flex-end; gap: 18px; }
  .q-text { flex: 1; min-width: 0; text-align: justify; }
  .q-text p { margin: 4px 0; }
  .q-marks { flex: 0 0 64px; text-align: right; font-weight: 700; white-space: nowrap; color: #0f172a; padding-bottom: 4px; }
  ol { padding-left: 22px; }
  li { margin-bottom: 10px; }
  header h2, header h3, header h4 { margin: 4px 0; text-align: center; }
  header p { text-align: center; margin: 6px 0; }
  table { width: 100%; border-collapse: collapse; margin: 12px 0; }
  th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; }
  pre, code { background: #f8fafc; border-radius: 6px; padding: 2px 6px; font-family: Consolas, monospace; }
  pre { padding: 12px; overflow-x: auto; }
  #navToggle, body > nav, body > header:empty { display: none; }
</style>
<script>
  window.addEventListener("message", function (ev) {
    if (!ev.data || ev.data.type !== "gyanpath-scroll-section") return;
    var el = document.getElementById(ev.data.sectionId);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });
</script>
`;

const MONTH_SHORT: Record<string, string> = {
	january: "Jan", february: "Feb", march: "Mar", april: "Apr",
	may: "May", june: "June", july: "July", august: "Aug",
	september: "Sept", october: "Oct", november: "Nov", december: "Dec"
};

function formatSectionLabel(rawText: string, id: string, index: number): string {
	const textMatch = rawText.match(/\b(january|february|march|april|may|june|july|august|september|october|november|december)[,\s-]+(20\d{2})\b/i);
	if (textMatch) {
		const month = MONTH_SHORT[textMatch[1]!.toLowerCase()] ?? textMatch[1]!;
		return `${textMatch[2]} ${month}`;
	}
	const idMatch = id.match(/(20\d{2})[_-]?(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec)/i);
	if (idMatch) {
		const rawMonth = idMatch[2]!.toLowerCase();
		const month = MONTH_SHORT[rawMonth] ?? rawMonth.charAt(0).toUpperCase() + rawMonth.slice(1);
		return `${idMatch[1]} ${month}`;
	}
	return `Paper ${index + 1}`;
}

function extractSectionsFromHtml(html: string): HtmlPaperSection[] {
	const sections: HtmlPaperSection[] = [];
	const pageTagRegex = /<div\b[^>]*class=["'][^"']*\bpage\b[^"']*["'][^>]*\bid=["']([^"']+)["'][^>]*>/gi;
	const matches = Array.from(html.matchAll(pageTagRegex));
	for (let i = 0; i < matches.length; i++) {
		const m = matches[i]!;
		const id = m[1]!;
		const start = m.index ?? 0;
		const end = matches[i + 1]?.index ?? Math.min(html.length, start + 800);
		const snippet = html.slice(start, end);
		const h3Match = snippet.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i);
		const headingText = h3Match ? h3Match[1]!.replace(/<[^>]+>/g, " ").trim() : "";
		sections.push({ id, label: formatSectionLabel(headingText, id, i) });
	}
	return sections;
}

function isRemoteBase(baseUrl: string): boolean {
	return /^https?:\/\//i.test(baseUrl);
}

function findDirCaseInsensitive(parentDir: string, targetName: string): string | null {
	if (!fs.existsSync(parentDir)) return null;
	const lower = targetName.toLowerCase();
	for (const entry of fs.readdirSync(parentDir, { withFileTypes: true })) {
		if (entry.isDirectory() && entry.name.toLowerCase() === lower) {
			return path.join(parentDir, entry.name);
		}
	}
	return null;
}

function escapeHtml(raw: string): string {
	return raw
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");
}

function renderMediaItemHtml(item: QBankMediaItem, subjDir?: string): string {
	if (item.kind === "table") {
		const thead = (item.headers ?? []).map((h) => `<th>${escapeHtml(String(h))}</th>`).join("");
		const tbody = (item.rows ?? [])
			.map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(String(cell))}</td>`).join("")}</tr>`)
			.join("");
		return `<div style="overflow-x:auto;margin:14px 0;"><table><thead><tr>${thead}</tr></thead><tbody>${tbody}</tbody></table></div>`;
	}
	if (item.kind === "graph") {
		return renderSemanticGraphSvg(item);
	}
	if (item.kind === "tree") {
		return renderSemanticTreeSvg(item);
	}
	if (item.kind === "matrix") {
		return renderSemanticMatrixHtml(item);
	}
	if (item.kind === "math") {
		return renderSemanticMathHtml(item);
	}
	if (item.kind === "svg") {
		let svg = item.content || "";
		if (!svg && item.file && subjDir) {
			const filePath = path.resolve(subjDir, item.file);
			if (filePath.startsWith(`${path.resolve(subjDir)}${path.sep}`) && fs.existsSync(filePath)) {
				svg = fs.readFileSync(filePath, "utf-8");
			}
		}
		if (svg) {
			const b64 = Buffer.from(svg, "utf-8").toString("base64");
			return `<div style="margin:14px 0;text-align:center;"><img src="data:image/svg+xml;base64,${b64}" alt="Question diagram" style="display:block;margin:0 auto;max-width:min(100%,440px);max-height:280px;width:auto;height:auto;object-fit:contain;" /></div>`;
		}
	}
	if (item.kind === "image" && item.file && subjDir) {
		const filePath = path.resolve(subjDir, item.file);
		if (filePath.startsWith(`${path.resolve(subjDir)}${path.sep}`) && fs.existsSync(filePath)) {
			const ext = path.extname(filePath).slice(1).toLowerCase() || "png";
			const b64 = fs.readFileSync(filePath).toString("base64");
			return `<div style="margin:14px 0;text-align:center;"><img src="data:image/${ext};base64,${b64}" alt="Question diagram" style="display:block;margin:0 auto;max-width:min(100%,440px);max-height:280px;width:auto;height:auto;object-fit:contain;border:1px solid #cbd5e1;border-radius:6px;padding:4px;background:#fff;" /></div>`;
		}
	}
	return "";
}

function resolveQuestionMedia(
	rawMedia: Array<QBankMediaItem | QBankMediaRef> | undefined,
	diagrams: QBankDiagramMap
): QBankMediaItem[] {
	if (!rawMedia?.length) return [];
	return rawMedia.map((m) => {
		const ref = m as QBankMediaRef;
		if (ref.diagramId && diagrams[ref.diagramId]) {
			return { ...diagrams[ref.diagramId], id: m.id } as QBankMediaItem;
		}
		return m as QBankMediaItem;
	});
}

function renderQuestionPromptHtml(
	text: string,
	marks: number | string | undefined,
	media: QBankMediaItem[] | undefined,
	subjDir?: string
): string {
	const rendered = renderInlineMathText(text);
	const marksHtml = marks !== undefined && marks !== "" ? `[${escapeHtml(String(marks))}]` : "";
	const lines = rendered.split(/\n+/).map((l) => l.trim()).filter(Boolean);

	const mediaTokenRe = /^\{\{MEDIA:([^}]+)\}\}$/;
	const mediaById = new Map((media ?? []).map((m) => [m.id, m]));
	const textParts: string[] = [];
	const trailingMedia: string[] = [];
	let seenText = false;

	for (const line of lines) {
		const mMatch = line.match(mediaTokenRe);
		if (mMatch) {
			const item = mediaById.get(mMatch[1]!);
			const mHtml = item ? renderMediaItemHtml(item, subjDir) : "";
			if (!seenText) {
				textParts.push(mHtml);
			} else {
				trailingMedia.push(mHtml);
			}
		} else {
			seenText = true;
			let pLine = line;
			for (const m of media ?? []) {
				if (pLine.includes(`{{MEDIA:${m.id}}}`)) {
					pLine = pLine.replace(`{{MEDIA:${m.id}}}`, renderMediaItemHtml(m, subjDir));
				}
			}
			textParts.push(`<p>${pLine}</p>`);
		}
	}

	const rowHtml = `<div class="q-row"><div class="q-text">${textParts.join("")}</div><div class="q-marks">${marksHtml}</div></div>`;
	return `${rowHtml}${trailingMedia.join("")}`;
}

function renderQBankHtmlDocument(
	metadata: QBankMetadata,
	diagrams: QBankDiagramMap,
	primaryI18n: QBankI18nMap,
	fallbackI18n: QBankI18nMap,
	subjDir?: string
): string {
	const def = metadata.paperDefaults;
	const pagesHtml = metadata.papers
		.map((paper, idx) => {
			const grouped = new Map<number, Array<{ sub: string; questionCode: string }>>();
			for (const item of paper.items) {
				const m = item.qNum.match(/^(\d+)([a-z]*)$/i);
				const mainNum = m ? Number(m[1]) : 1;
				const sub = m?.[2] ?? "";
				const list = grouped.get(mainNum) ?? [];
				list.push({ sub, questionCode: item.questionCode });
				grouped.set(mainNum, list);
			}

			const questionsHtml = Array.from(grouped.entries())
				.sort((a, b) => a[0] - b[0])
				.map(([, subItems]) => {
					const inner =
						subItems.length > 1 || subItems[0]?.sub
							? `<ol type="a">${subItems
									.map((s) => {
										const qMeta = metadata.questions[s.questionCode];
										const qText = primaryI18n[s.questionCode]?.question ?? fallbackI18n[s.questionCode]?.question ?? s.questionCode;
										const resolvedMedia = resolveQuestionMedia(qMeta?.media, diagrams);
										return `<li>${renderQuestionPromptHtml(qText, qMeta?.marksLabel ?? qMeta?.marks, resolvedMedia, subjDir)}</li>`;
									})
									.join("")}</ol>`
							: (() => {
									const s = subItems[0]!;
									const qMeta = metadata.questions[s.questionCode];
									const qText = primaryI18n[s.questionCode]?.question ?? fallbackI18n[s.questionCode]?.question ?? s.questionCode;
									const resolvedMedia = resolveQuestionMedia(qMeta?.media, diagrams);
									return renderQuestionPromptHtml(qText, qMeta?.marksLabel ?? qMeta?.marks, resolvedMedia, subjDir);
								})();
					return `<li>${inner}</li>`;
				})
				.join("<hr />");

			const scannedHtml =
				!paper.items.length && paper.scannedPages?.length && subjDir
					? paper.scannedPages
							.map((rel) => {
								const filePath = path.resolve(subjDir, rel);
								if (!filePath.startsWith(`${path.resolve(subjDir)}${path.sep}`) || !fs.existsSync(filePath)) return "";
								const ext = path.extname(filePath).slice(1).toLowerCase() || "png";
								const b64 = fs.readFileSync(filePath).toString("base64");
								return `<div style="margin:12px 0;text-align:center;"><img src="data:image/${ext};base64,${b64}" alt="Scanned question paper page" style="max-width:100%;height:auto;border:1px solid #cbd5e1;border-radius:6px;" /></div>`;
							})
							.join("")
					: "";

			const bodyContentHtml = scannedHtml || `<ol type="1">${questionsHtml}</ol>`;
			const weightageText = def.weightage ? ` (Weightage: ${escapeHtml(def.weightage)})` : "";
			const noteText = paper.note ?? def.note;
			return `<div class="page" data-set="${idx + 1}" id="${escapeHtml(paper.id)}">
				<header data-set="${idx + 1}">
					<h2>${escapeHtml(def.programTitle)}</h2>
					<h3>Term-End Examination: ${escapeHtml(paper.session)}</h3>
					<h4>${escapeHtml(def.subjectLine)}</h4>
					<p><strong>Time:</strong> ${escapeHtml(def.time)} | <strong>Maximum Marks:</strong> ${def.maxMarks}${weightageText}</p>
					${noteText ? `<p><em>Note: ${escapeHtml(noteText)}</em></p>` : ""}
				</header>
				<hr />
				${bodyContentHtml}
			</div>`;
		})
		.join("\n");

	return `<!doctype html><html lang="en"><head><meta charset="UTF-8" /><title>${escapeHtml(def.subjectLine)}</title>${FALLBACK_PAPER_STYLE}</head><body>${pagesHtml}</body></html>`;
}

export class HtmlPaperService {
	async listBySubject(subjectCode: string, semester: number): Promise<HtmlPaperItem[]> {
		const results: HtmlPaperItem[] = [];
		const seenPaths = new Set<string>();

		// 0. Check Single-Source-of-Truth Q-Bank JSON (metadata.json + i18n/*.json)
		const qbankMatch = findQBankSubjectDir(subjectCode);
		if (qbankMatch) {
			try {
				const metadata = JSON.parse(fs.readFileSync(path.join(qbankMatch.dir, "metadata.json"), "utf-8")) as QBankMetadata;
				const qbankPath = `qbank://${qbankMatch.programCode}/${metadata.subjectCode}`;
				seenPaths.add(qbankPath);
				results.push({
					id: qbankPath,
					title: `${metadata.subjectCode} Exam Papers (${metadata.papers.length} Sessions • JSON)`,
					path: qbankPath,
					sections: metadata.papers.map((p, idx) => ({
						id: p.id,
						label: formatSectionLabel(p.session, p.id, idx)
					}))
				});
				return results;
			} catch {
				// Fall through to legacy static HTML scan
			}
		}

		// 1. Check content.manifest.json for any .html entries (works in both local and production)
		const manifestPath = env.contentManifestPath || path.resolve(process.cwd(), "data/content.manifest.json");
		if (fs.existsSync(manifestPath)) {
			try {
				const raw = JSON.parse(fs.readFileSync(manifestPath, "utf-8")) as {
					files?: Array<{ id?: string; path?: string; title?: string; subjectCode?: string }>;
				};
				const normCode = subjectCode.toUpperCase();
				for (const entry of raw.files ?? []) {
					if (!entry.path || !entry.path.toLowerCase().endsWith(".html")) continue;
					if (entry.subjectCode?.toUpperCase() === normCode) {
						seenPaths.add(entry.path);
						results.push({
							id: entry.id || entry.path,
							title: entry.title || path.basename(entry.path, ".html"),
							path: entry.path,
							sections: []
						});
					}
				}
			} catch {
				// Ignore manifest parse error
			}
		}

		// 2. Scan local resource directory if PDF_RESOURCE_BASE_URL is a local path
		const baseUrl = env.pdfResourceBaseUrl;
		if (baseUrl && !isRemoteBase(baseUrl)) {
			const rootDir = path.resolve(baseUrl);
			const semDir = findDirCaseInsensitive(rootDir, `Semester_${semester}`);
			if (semDir) {
				const underscored = subjectCode.replace(/-/g, "_");
				const subjDir =
					findDirCaseInsensitive(semDir, underscored) ?? findDirCaseInsensitive(semDir, subjectCode);
				if (subjDir) {
					const examDir = findDirCaseInsensitive(subjDir, "exam_papers");
					if (examDir && fs.existsSync(examDir)) {
						for (const file of fs.readdirSync(examDir)) {
							if (!file.toLowerCase().endsWith(".html")) continue;
							const fullPath = path.join(examDir, file);
							const relPath = path.relative(rootDir, fullPath).replace(/\\/g, "/");
							if (seenPaths.has(relPath)) continue;
							seenPaths.add(relPath);
							let sections: HtmlPaperSection[] = [];
							try {
								sections = extractSectionsFromHtml(fs.readFileSync(fullPath, "utf-8"));
							} catch {
								sections = [];
							}
							results.push({
								id: relPath,
								title: path.basename(file, ".html").replace(/[_-]+/g, " ").trim(),
								path: relPath,
								sections
							});
						}
					}
				}
			}
		}

		return results;
	}

	async loadHtmlContent(rawPath: string, lang = "en"): Promise<string> {
		const trimmed = rawPath.trim();
		if (trimmed.startsWith("qbank://")) {
			const parts = trimmed.slice("qbank://".length).split("/").filter(Boolean);
			const programCode = parts[0] || "";
			const subjectCode = parts[1] || "";
			const root = resolveQBankRoot();
			if (!root || !programCode || !subjectCode) {
				throw new AppError(404, ErrorCode.NOT_FOUND, "Q-Bank paper source not found");
			}
			const subjDir = path.resolve(root, programCode, subjectCode);
			const metaPath = path.join(subjDir, "metadata.json");
			if (!subjDir.startsWith(`${path.resolve(root)}${path.sep}`) || !fs.existsSync(metaPath)) {
				throw new AppError(404, ErrorCode.NOT_FOUND, "Q-Bank metadata not found");
			}
			const safeLang = lang.replace(/[^a-z-]/gi, "").toLowerCase() || "en";
			const { metadata, diagrams, primaryI18n, fallbackI18n } = loadQBankCached(subjDir, safeLang);
			return renderQBankHtmlDocument(metadata, diagrams, primaryI18n, fallbackI18n, subjDir);
		}

		const baseUrl = env.pdfResourceBaseUrl;
		if (!baseUrl) {
			throw new AppError(503, ErrorCode.INTERNAL_ERROR, "PDF_RESOURCE_BASE_URL is not configured");
		}
		if (!trimmed.toLowerCase().endsWith(".html")) {
			throw new AppError(400, ErrorCode.VALIDATION_ERROR, "Only HTML resources are allowed");
		}

		let html: string;
		if (isRemoteBase(baseUrl)) {
			const cleanBase = baseUrl.replace(/\/+$/, "");
			const targetUrl = /^https?:\/\//i.test(trimmed)
				? trimmed
				: `${cleanBase}/${trimmed.replace(/^\/+/, "")}`;
			if (!targetUrl.startsWith(`${cleanBase}/`)) {
				throw new AppError(403, ErrorCode.FORBIDDEN, "HTML origin is not allowed");
			}
			const upstream = await fetch(targetUrl);
			if (!upstream.ok) {
				throw new AppError(404, ErrorCode.NOT_FOUND, "HTML paper could not be loaded");
			}
			html = await upstream.text();
		} else {
			if (/^https?:\/\//i.test(trimmed)) {
				throw new AppError(403, ErrorCode.FORBIDDEN, "HTML origin is not allowed");
			}
			const rootDir = path.resolve(baseUrl);
			const resolved = path.resolve(rootDir, decodeURIComponent(trimmed).replace(/^\/+/, ""));
			if (!resolved.startsWith(`${rootDir}${path.sep}`) || !fs.existsSync(resolved)) {
				throw new AppError(404, ErrorCode.NOT_FOUND, "HTML paper could not be loaded");
			}
			html = fs.readFileSync(resolved, "utf-8");
		}

		return html.includes("</head>") ? html.replace("</head>", `${FALLBACK_PAPER_STYLE}</head>`) : `${FALLBACK_PAPER_STYLE}${html}`;
	}
}

export const htmlPaperService = new HtmlPaperService();
