import fs from "node:fs";
import path from "node:path";
import type { SemanticMediaItem } from "./semantic-diagram.renderer.js";

export type QBankMediaItem = SemanticMediaItem;

export interface QBankMediaRef {
	id: string;
	diagramId?: string;
	kind?: string;
}

export interface QBankMetadata {
	programCode: string;
	subjectCode: string;
	paperDefaults: {
		programTitle: string;
		subjectLine: string;
		time: string;
		maxMarks: number;
		weightage?: string;
		note?: string;
	};
	papers: Array<{
		id: string;
		year: number;
		session: string;
		set?: string;
		note?: string;
		items: Array<{ qNum: string; questionCode: string }>;
		scannedPages?: string[];
	}>;
	questions: Record<
		string,
		{
			marks?: number;
			marksLabel?: string;
			media?: Array<QBankMediaItem | QBankMediaRef>;
		}
	>;
}

export interface QBankConceptsFile {
	subjectCode: string;
	blocks: Record<string, string>;
	units: Record<string, { block: string; name: string }>;
	concepts: Record<
		string,
		{
			title: string;
			unit: string;
			tags: string[];
			difficulty: "EASY" | "MEDIUM" | "HARD";
			questions: Record<string, "EXACT" | "SIMILAR" | "UNIQUE">;
		}
	>;
}

export type QBankI18nMap = Record<string, { title?: string; question?: string }>;
export type QBankDiagramMap = Record<string, Omit<QBankMediaItem, "id"> & { id?: string }>;

export interface ConceptAnswerFile {
	conceptId: string;
	common?: { exam?: unknown[]; simple?: unknown[] };
	variants?: Record<string, { exam?: unknown[]; simple?: unknown[] }>;
}

interface CachedQBankEntry {
	mtimeMs: number;
	metadata: QBankMetadata;
	diagrams: QBankDiagramMap;
	concepts: QBankConceptsFile | null;
	i18nByLang: Map<string, QBankI18nMap>;
}

const qbankMemoryCache = new Map<string, CachedQBankEntry>();

export function resolveQBankRoot(): string | null {
	const candidates = [
		path.resolve(process.cwd(), "content/qbank"),
		path.resolve(process.cwd(), "apps/api/content/qbank")
	];
	for (const dir of candidates) {
		if (fs.existsSync(dir)) return dir;
	}
	return null;
}

export function findQBankSubjectDir(subjectCode: string): { programCode: string; dir: string } | null {
	const root = resolveQBankRoot();
	if (!root) return null;
	const target = subjectCode.toUpperCase();
	for (const progEntry of fs.readdirSync(root, { withFileTypes: true })) {
		if (!progEntry.isDirectory()) continue;
		const progDir = path.join(root, progEntry.name);
		for (const subjEntry of fs.readdirSync(progDir, { withFileTypes: true })) {
			if (!subjEntry.isDirectory()) continue;
			if (subjEntry.name.toUpperCase() === target) {
				const dir = path.join(progDir, subjEntry.name);
				if (fs.existsSync(path.join(dir, "metadata.json"))) {
					return { programCode: progEntry.name, dir };
				}
			}
		}
	}
	return null;
}

export function hasQBankConceptsForSubject(subjectCode: string): boolean {
	const found = findQBankSubjectDir(subjectCode);
	return Boolean(found && fs.existsSync(path.join(found.dir, "concepts.json")));
}

export function loadQBankCached(
	subjDir: string,
	safeLang: string
): {
	metadata: QBankMetadata;
	diagrams: QBankDiagramMap;
	concepts: QBankConceptsFile | null;
	primaryI18n: QBankI18nMap;
	fallbackI18n: QBankI18nMap;
} {
	const metaPath = path.join(subjDir, "metadata.json");
	const diagPath = path.join(subjDir, "diagrams.json");
	const conceptsPath = path.join(subjDir, "concepts.json");
	const enPath = path.join(subjDir, "i18n", "en.json");
	const langPath = path.join(subjDir, "i18n", `${safeLang}.json`);

	const latestMtime = Math.max(
		fs.statSync(metaPath).mtimeMs,
		fs.existsSync(diagPath) ? fs.statSync(diagPath).mtimeMs : 0,
		fs.existsSync(conceptsPath) ? fs.statSync(conceptsPath).mtimeMs : 0,
		fs.existsSync(enPath) ? fs.statSync(enPath).mtimeMs : 0,
		safeLang !== "en" && fs.existsSync(langPath) ? fs.statSync(langPath).mtimeMs : 0
	);

	let cached = qbankMemoryCache.get(subjDir);
	if (!cached || cached.mtimeMs < latestMtime) {
		const metadata = JSON.parse(fs.readFileSync(metaPath, "utf-8")) as QBankMetadata;
		const diagrams = fs.existsSync(diagPath) ? (JSON.parse(fs.readFileSync(diagPath, "utf-8")) as QBankDiagramMap) : {};
		const concepts = fs.existsSync(conceptsPath) ? (JSON.parse(fs.readFileSync(conceptsPath, "utf-8")) as QBankConceptsFile) : null;
		const i18nByLang = new Map<string, QBankI18nMap>();
		if (fs.existsSync(enPath)) {
			i18nByLang.set("en", JSON.parse(fs.readFileSync(enPath, "utf-8")) as QBankI18nMap);
		}
		cached = { mtimeMs: latestMtime, metadata, diagrams, concepts, i18nByLang };
		qbankMemoryCache.set(subjDir, cached);
	}

	const fallbackI18n = cached.i18nByLang.get("en") ?? {};
	let primaryI18n = fallbackI18n;
	if (safeLang !== "en" && fs.existsSync(langPath)) {
		if (!cached.i18nByLang.has(safeLang)) {
			cached.i18nByLang.set(safeLang, JSON.parse(fs.readFileSync(langPath, "utf-8")) as QBankI18nMap);
		}
		primaryI18n = cached.i18nByLang.get(safeLang) ?? fallbackI18n;
	}

	return {
		metadata: cached.metadata,
		diagrams: cached.diagrams,
		concepts: cached.concepts,
		primaryI18n,
		fallbackI18n
	};
}

export function loadConceptAnswerFile(subjDir: string, conceptId: string, safeLang: string): ConceptAnswerFile | null {
	const safeConcept = conceptId.replace(/[^A-Za-z0-9_-]/g, "");
	if (!safeConcept) return null;
	const answersRoot = path.resolve(subjDir, "answers");
	const candidates = [
		path.resolve(answersRoot, safeLang, `${safeConcept}.json`),
		path.resolve(answersRoot, "en", `${safeConcept}.json`)
	];
	for (const filePath of candidates) {
		if (filePath.startsWith(`${answersRoot}${path.sep}`) && fs.existsSync(filePath)) {
			return JSON.parse(fs.readFileSync(filePath, "utf-8")) as ConceptAnswerFile;
		}
	}
	return null;
}
