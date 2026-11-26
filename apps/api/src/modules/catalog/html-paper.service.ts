import fs from "node:fs";
import path from "node:path";
import { ErrorCode } from "@gyanpath/shared";
import { env } from "../../config/env.js";
import { AppError } from "../../shared/errors/app-error.js";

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
  .page { width: min(100%, 560px); min-height: 794px; margin: 0 auto 24px; padding: 26px 28px; border: 1px solid #e2e8f0; border-radius: 10px; background: #ffffff; box-shadow: 0 2px 10px rgba(15, 23, 42, 0.06); }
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

export class HtmlPaperService {
	async listBySubject(subjectCode: string, semester: number): Promise<HtmlPaperItem[]> {
		const results: HtmlPaperItem[] = [];
		const seenPaths = new Set<string>();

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

	async loadHtmlContent(rawPath: string): Promise<string> {
		const baseUrl = env.pdfResourceBaseUrl;
		if (!baseUrl) {
			throw new AppError(503, ErrorCode.INTERNAL_ERROR, "PDF_RESOURCE_BASE_URL is not configured");
		}
		const trimmed = rawPath.trim();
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
