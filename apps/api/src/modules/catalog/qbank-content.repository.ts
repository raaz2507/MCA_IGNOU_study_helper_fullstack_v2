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

export interface AnswerSectionResolved {
	heading?: string;
	paragraphs?: string[];
	code?: string;
	diagram?: Record<string, unknown>;
	highlight?: string;
	blockIds?: {
		heading?: string;
		paragraphs?: string[];
		code?: string;
		diagram?: string;
		highlight?: string;
	};
}

export type AnswerBlock =
	| { id: string; type: "heading"; textKey: string }
	| { id: string; type: "paragraph"; textKey: string }
	| { id: string; type: "code"; language?: string; code: string; captionKey?: string }
	| { id: string; type: "diagram"; diagramId: string; captionKey?: string }
	| {
			id: string;
			type: "table";
			headersKeys: string[];
			rows: Array<Array<{ textKey?: string; raw?: string }>>;
			captionKey?: string;
	  }
	| { id: string; type: "highlight"; textKey: string };

export interface AnswerModeLayout {
	exam: AnswerBlock[];
	simple?: AnswerBlock[];
}

export interface AnswerStructureFile {
	schemaVersion: 2;
	conceptId: string;
	common?: AnswerModeLayout;
	variants?: Record<string, AnswerModeLayout>;
}

export interface AnswerLangFile {
	schemaVersion: 2;
	conceptId: string;
	lang: string;
	style?: "hinglish" | "hindi" | "english";
	texts: Record<string, string>;
}

export interface AnswerIndexFile {
	schemaVersion: 2;
	subjectCode: string;
	updatedAt: string;
	concepts: Record<
		string,
		{
			status: "missing" | "draft" | "approved" | "translated";
			hasCommon: boolean;
			variantCodes: string[];
			diagramIds: string[];
			languages: Record<string, { ready: boolean; style?: string; updatedAt?: string }>;
		}
	>;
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
	const diagPath = path.join(subjDir, "diagrams.que.json");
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
		for (const p of metadata.papers ?? []) {
			if (p.year && p.session && !p.session.includes(String(p.year))) {
				p.session = `${p.session.trim()}, ${p.year}`;
			} else if (p.year && !p.session) {
				p.session = String(p.year);
			}
		}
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

export function loadAnswerIndex(subjDir: string): AnswerIndexFile | null {
	const indexPath = path.resolve(subjDir, "answers", "index.json");
	if (!fs.existsSync(indexPath)) return null;
	return JSON.parse(fs.readFileSync(indexPath, "utf-8")) as AnswerIndexFile;
}

export function loadAnswerDiagrams(subjDir: string): Record<string, Record<string, unknown>> {
	const diagPath = path.resolve(subjDir, "answers", "diagrams.ans.json");
	if (!fs.existsSync(diagPath)) return {};
	return JSON.parse(fs.readFileSync(diagPath, "utf-8")) as Record<string, Record<string, unknown>>;
}

export function loadAnswerStructure(subjDir: string, conceptId: string): AnswerStructureFile | null {
	const safeConcept = conceptId.replace(/[^A-Za-z0-9_-]/g, "");
	if (!safeConcept) return null;
	const structRoot = path.resolve(subjDir, "answers", "structure");
	const filePath = path.resolve(structRoot, `${safeConcept}.json`);
	if (!filePath.startsWith(`${structRoot}${path.sep}`) || !fs.existsSync(filePath)) return null;
	return JSON.parse(fs.readFileSync(filePath, "utf-8")) as AnswerStructureFile;
}

export function loadAnswerLang(subjDir: string, conceptId: string, safeLang: string): AnswerLangFile | null {
	const safeConcept = conceptId.replace(/[^A-Za-z0-9_-]/g, "");
	if (!safeConcept) return null;
	const answersRoot = path.resolve(subjDir, "answers");
	const candidates = [
		path.resolve(answersRoot, safeLang, `${safeConcept}.json`),
		path.resolve(answersRoot, "en", `${safeConcept}.json`)
	];
	for (const filePath of candidates) {
		if (filePath.startsWith(`${answersRoot}${path.sep}`) && fs.existsSync(filePath)) {
			return JSON.parse(fs.readFileSync(filePath, "utf-8")) as AnswerLangFile;
		}
	}
	return null;
}

export function resolveConceptAnswerSections(
	subjDir: string,
	conceptId: string,
	questionCode: string,
	safeLang: string,
	mode: "exam" | "simple" = "exam"
): AnswerSectionResolved[] | null {
	const structure = loadAnswerStructure(subjDir, conceptId);
	if (!structure) return null;

	const blocks =
		structure.variants?.[questionCode]?.[mode] ??
		structure.variants?.[questionCode]?.exam ??
		structure.common?.[mode] ??
		structure.common?.exam ??
		null;
	if (!blocks || blocks.length === 0) return null;

	const langDoc = loadAnswerLang(subjDir, conceptId, safeLang);
	const texts = langDoc?.texts ?? {};
	const diagrams = loadAnswerDiagrams(subjDir);
	const t = (key?: string) => (key ? texts[key] ?? key : "");

	const sections: AnswerSectionResolved[] = [];
	let current: AnswerSectionResolved = {};
	const flush = () => {
		if (current.heading || current.paragraphs?.length || current.code || current.diagram || current.highlight) {
			sections.push(current);
			current = {};
		}
	};

	for (const block of blocks) {
		if (block.type === "heading") {
			flush();
			current.heading = t(block.textKey);
			current.blockIds = { ...(current.blockIds ?? {}), heading: block.id };
		} else if (block.type === "paragraph") {
			current.paragraphs = current.paragraphs ?? [];
			current.paragraphs.push(t(block.textKey));
			current.blockIds = { ...(current.blockIds ?? {}), paragraphs: [...(current.blockIds?.paragraphs ?? []), block.id] };
		} else if (block.type === "code") {
			if (current.code) flush();
			current.code = block.code;
			current.blockIds = { ...(current.blockIds ?? {}), code: block.id };
			if (block.captionKey) {
				current.paragraphs = current.paragraphs ?? [];
				current.paragraphs.push(t(block.captionKey));
			}
		} else if (block.type === "diagram") {
			if (current.diagram) flush();
			const spec = diagrams[block.diagramId];
			if (spec) {
				current.diagram = spec;
				current.blockIds = { ...(current.blockIds ?? {}), diagram: block.id };
			}
			if (block.captionKey) {
				current.paragraphs = current.paragraphs ?? [];
				current.paragraphs.push(t(block.captionKey));
			}
		} else if (block.type === "table") {
			if (current.diagram) flush();
			current.diagram = {
				kind: "table",
				headers: block.headersKeys.map((k) => t(k)),
				rows: block.rows.map((row) => row.map((cell) => (cell.textKey ? t(cell.textKey) : cell.raw ?? "")))
			};
			current.blockIds = { ...(current.blockIds ?? {}), diagram: block.id };
			if (block.captionKey) {
				current.paragraphs = current.paragraphs ?? [];
				current.paragraphs.push(t(block.captionKey));
			}
		} else if (block.type === "highlight") {
			current.highlight = t(block.textKey);
			current.blockIds = { ...(current.blockIds ?? {}), highlight: block.id };
		}
	}
	flush();

	return sections.length > 0 ? sections : null;
}
