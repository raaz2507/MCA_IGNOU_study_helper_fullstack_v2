import fs from "node:fs";
import path from "node:path";
import { env } from "../../config/env.js";
import { resolveContentManifestPath } from "../../config/manifest-path.js";

export interface ManifestFileMeta {
	sizeBytes: number | null;
	pageCount: number | null;
}

interface ManifestFileEntry {
	path?: string;
	size?: number;
	pageCount?: number;
}

let cachedMetaMap: Map<string, ManifestFileMeta> | null = null;
const cachedLocalPageCounts = new Map<string, number | null>();

function extractPdfPageCount(filePath: string): number | null {
	try {
		const buf = fs.readFileSync(filePath);
		const text = buf.toString("latin1");

		let maxCount = 0;
		const pagesPattern = /\/Type\s*\/Pages\b[\s\S]{0,250}?\/Count\s+(\d+)/g;
		for (const match of text.matchAll(pagesPattern)) {
			const n = Number.parseInt(match[1] ?? "0", 10);
			if (Number.isFinite(n) && n > maxCount) {
				maxCount = n;
			}
		}
		if (maxCount > 0) return maxCount;

		const singlePages = text.match(/\/Type\s*\/Page(?![s\w])/g);
		return singlePages && singlePages.length > 0 ? singlePages.length : null;
	} catch {
		return null;
	}
}

function resolveLocalPdfPath(relativePath: string): string | null {
	const baseUrl = env.pdfResourceBaseUrl;
	if (!baseUrl || /^https?:\/\//i.test(baseUrl)) return null;
	const rootDir = path.resolve(baseUrl);
	const resolved = path.resolve(rootDir, relativePath.replace(/^\/+/, ""));
	if (!resolved.startsWith(`${rootDir}${path.sep}`)) return null;
	return resolved;
}

function loadManifestMetaMap(): Map<string, ManifestFileMeta> {
	if (cachedMetaMap) return cachedMetaMap;
	const map = new Map<string, ManifestFileMeta>();
	const candidatePath = resolveContentManifestPath();
	try {
		if (fs.existsSync(candidatePath)) {
			const raw = JSON.parse(fs.readFileSync(candidatePath, "utf-8")) as { files?: ManifestFileEntry[] };
			for (const entry of raw.files ?? []) {
				if (!entry.path) continue;
				map.set(entry.path, {
					sizeBytes: typeof entry.size === "number" ? entry.size : null,
					pageCount: typeof entry.pageCount === "number" ? entry.pageCount : null
				});
			}
		}
	} catch {
		// Ignore manifest read errors so catalog API continues gracefully
	}
	cachedMetaMap = map;
	return map;
}

export function getManifestFileMeta(filePath?: string | null): ManifestFileMeta {
	if (!filePath) return { sizeBytes: null, pageCount: null };
	const manifestMeta = loadManifestMetaMap().get(filePath) ?? { sizeBytes: null, pageCount: null };

	let pageCount = manifestMeta.pageCount;
	let sizeBytes = manifestMeta.sizeBytes;

	if ((pageCount === null || sizeBytes === null) && filePath.toLowerCase().endsWith(".pdf")) {
		const localPath = resolveLocalPdfPath(filePath);
		if (localPath && fs.existsSync(localPath)) {
			if (sizeBytes === null) {
				sizeBytes = fs.statSync(localPath).size;
			}
			if (pageCount === null) {
				if (!cachedLocalPageCounts.has(localPath)) {
					cachedLocalPageCounts.set(localPath, extractPdfPageCount(localPath));
				}
				pageCount = cachedLocalPageCounts.get(localPath) ?? null;
			}
		}
	}

	return { sizeBytes, pageCount };
}
