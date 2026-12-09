import fs from "node:fs";
import path from "node:path";
import { ErrorCode } from "@gyanpath/shared";
import { AppError } from "../../../shared/errors/app-error.js";
import {
	findQBankSubjectDir,
	loadAnswerDiagrams,
	loadAnswerIndex,
	loadAnswerLang,
	loadAnswerStructure,
	loadQBankCached,
	resolveConceptAnswerSections,
	type AnswerBlock,
	type AnswerIndexFile,
	type AnswerLangFile,
	type AnswerStructureFile
} from "../../catalog/qbank-content.repository.js";
import { qbankConceptService } from "../../catalog/qbank-concept.service.js";
import { geminiService } from "./gemini.service.js";

export interface BatchJobState {
	running: boolean;
	stopRequested: boolean;
	kind: "hinglish" | "translate" | null;
	subjectCode: string;
	total: number;
	completed: number;
	failed: number;
	currentConceptId: string | null;
	lastError: string | null;
}

function stripCodeFences(raw: string): string {
	const trimmed = raw.trim();
	const m = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
	return m ? m[1]!.trim() : trimmed;
}

function ensureDir(dir: string) {
	fs.mkdirSync(dir, { recursive: true });
}

function writeJson(filePath: string, data: unknown) {
	ensureDir(path.dirname(filePath));
	fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, "utf-8");
}

function collectDiagramIds(structure: AnswerStructureFile): string[] {
	const ids = new Set<string>();
	const scan = (blocks?: AnswerBlock[]) => {
		for (const b of blocks ?? []) {
			if (b.type === "diagram" && b.diagramId) ids.add(b.diagramId);
		}
	};
	scan(structure.common?.exam);
	scan(structure.common?.simple);
	for (const v of Object.values(structure.variants ?? {})) {
		scan(v.exam);
		scan(v.simple);
	}
	return Array.from(ids);
}

class AnswerStudioService {
	private batchJobs = new Map<string, BatchJobState>();

	getBatchStatus(subjectCode: string): BatchJobState {
		const key = subjectCode.toUpperCase();
		return (
			this.batchJobs.get(key) ?? {
				running: false,
				stopRequested: false,
				kind: null,
				subjectCode: key,
				total: 0,
				completed: 0,
				failed: 0,
				currentConceptId: null,
				lastError: null
			}
		);
	}

	stopBatch(subjectCode: string) {
		const job = this.batchJobs.get(subjectCode.toUpperCase());
		if (job && job.running) {
			job.stopRequested = true;
		}
		return this.getBatchStatus(subjectCode);
	}

	private getOrInitIndex(subjDir: string, subjectCode: string): AnswerIndexFile {
		const existing = loadAnswerIndex(subjDir);
		if (existing) return existing;
		return {
			schemaVersion: 2,
			subjectCode: subjectCode.toUpperCase(),
			updatedAt: new Date().toISOString(),
			concepts: {}
		};
	}

	getSubjectStudioState(subjectCode: string) {
		const found = findQBankSubjectDir(subjectCode);
		if (!found) {
			throw new AppError(404, ErrorCode.NOT_FOUND, `Q-Bank subject not found: ${subjectCode}`);
		}
		const { metadata, concepts: conceptsFile, fallbackI18n, diagrams } = loadQBankCached(found.dir, "en");
		const index = this.getOrInitIndex(found.dir, metadata.subjectCode);

		if (!conceptsFile) {
			const papers = [...metadata.papers]
				.sort((a, b) => b.year - a.year || a.session.localeCompare(b.session))
				.map((p) => ({
					id: p.id,
					year: p.year,
					session: p.session,
					items: p.items.map((it) => {
						const qMeta = metadata.questions[it.questionCode];
						return {
							qNum: it.qNum,
							questionCode: it.questionCode,
							conceptId: it.questionCode,
							conceptTitle: fallbackI18n[it.questionCode]?.title ?? it.questionCode,
							matchType: "UNIQUE" as const,
							marks: qMeta?.marks,
							marksLabel: qMeta?.marksLabel,
							questionText: fallbackI18n[it.questionCode]?.question ?? it.questionCode,
							media: (qMeta?.media ?? []).map((m) => {
								const r = m as { id: string; diagramId?: string };
								return { id: r.id, spec: r.diagramId ? diagrams[r.diagramId] ?? m : m };
							}),
							answerStatus: index.concepts[it.questionCode]?.status ?? ("missing" as const)
						};
					})
				}));

			return {
				programCode: found.programCode,
				subjectCode: metadata.subjectCode,
				paperDefaults: metadata.paperDefaults,
				hasConcepts: false,
				totalConcepts: 0,
				blocks: {},
				units: {},
				papers,
				concepts: [],
				batch: this.getBatchStatus(metadata.subjectCode)
			};
		}

		const dataset = qbankConceptService.getSubjectQBank(subjectCode, "en");
		const conceptsWithStatus = dataset.concepts.map((c) => {
			const entry = index.concepts[c.id];
			return {
				...c,
				answerStatus: entry?.status ?? "missing",
				hasCommon: entry?.hasCommon ?? false,
				variantCodes: entry?.variantCodes ?? [],
				hiReady: entry?.languages?.hi?.ready ?? false,
				enReady: entry?.languages?.en?.ready ?? false
			};
		});

		const mappedItemByCode = new Map<string, (typeof dataset.papers)[number]["items"][number]>();
		for (const dp of dataset.papers) {
			for (const it of dp.items) {
				mappedItemByCode.set(it.variant.questionCode, it);
			}
		}

		const papers = [...metadata.papers]
			.sort((a, b) => b.year - a.year || a.session.localeCompare(b.session))
			.map((p) => ({
				id: p.id,
				year: p.year,
				session: p.session,
				items: p.items.map((rawIt) => {
					const mapped = mappedItemByCode.get(rawIt.questionCode);
					if (mapped) {
						const entry = index.concepts[mapped.conceptId];
						return {
							qNum: mapped.qNum,
							questionCode: mapped.variant.questionCode,
							conceptId: mapped.conceptId,
							conceptTitle: mapped.conceptTitle,
							matchType: mapped.variant.matchType,
							marks: mapped.variant.marks,
							marksLabel: mapped.variant.marksLabel,
							questionText: mapped.variant.questionText,
							media: mapped.variant.media,
							answerStatus: entry?.status ?? ("missing" as const)
						};
					}
					const qMeta = metadata.questions[rawIt.questionCode];
					return {
						qNum: rawIt.qNum,
						questionCode: rawIt.questionCode,
						conceptId: "",
						conceptTitle: "",
						matchType: "UNIQUE" as const,
						marks: qMeta?.marks,
						marksLabel: qMeta?.marksLabel,
						questionText: fallbackI18n[rawIt.questionCode]?.question ?? rawIt.questionCode,
						media: (qMeta?.media ?? []).map((m) => {
							const r = m as { id: string; diagramId?: string };
							return { id: r.id, spec: r.diagramId ? diagrams[r.diagramId] ?? m : m };
						}),
						answerStatus: index.concepts[rawIt.questionCode]?.status ?? ("missing" as const)
					};
				})
			}));

		return {
			programCode: found.programCode,
			subjectCode: dataset.subjectCode,
			paperDefaults: dataset.paperDefaults,
			hasConcepts: true,
			totalConcepts: conceptsWithStatus.length,
			blocks: conceptsFile.blocks ?? {},
			units: conceptsFile.units ?? {},
			papers,
			concepts: conceptsWithStatus,
			batch: this.getBatchStatus(dataset.subjectCode)
		};
	}

	getConceptDetail(subjectCode: string, conceptId: string) {
		const found = findQBankSubjectDir(subjectCode);
		if (!found) {
			throw new AppError(404, ErrorCode.NOT_FOUND, `Q-Bank subject not found: ${subjectCode}`);
		}
		const index = this.getOrInitIndex(found.dir, subjectCode);
		const structure = loadAnswerStructure(found.dir, conceptId);
		const hiDoc = fs.existsSync(path.join(found.dir, "answers", "hi", `${conceptId}.json`))
			? loadAnswerLang(found.dir, conceptId, "hi")
			: null;
		const enDoc = fs.existsSync(path.join(found.dir, "answers", "en", `${conceptId}.json`))
			? loadAnswerLang(found.dir, conceptId, "en")
			: null;
		const allDiagrams = loadAnswerDiagrams(found.dir);
		const usedIds = structure ? collectDiagramIds(structure) : [];
		const diagrams: Record<string, Record<string, unknown>> = {};
		for (const id of usedIds) {
			if (allDiagrams[id]) diagrams[id] = allDiagrams[id]!;
		}

		return {
			conceptId,
			status: index.concepts[conceptId]?.status ?? "missing",
			structure,
			hi: hiDoc,
			en: enDoc,
			diagrams
		};
	}

	async generateConceptHinglish(
		subjectCode: string,
		conceptId: string,
		targetKey: "common" | string = "common"
	) {
		const found = findQBankSubjectDir(subjectCode);
		if (!found) {
			throw new AppError(404, ErrorCode.NOT_FOUND, `Q-Bank subject not found: ${subjectCode}`);
		}
		const dataset = qbankConceptService.getSubjectQBank(subjectCode, "en");
		const concept = dataset.concepts.find((c) => c.id === conceptId);
		if (!concept) {
			throw new AppError(404, ErrorCode.NOT_FOUND, `Concept not found: ${conceptId}`);
		}

		const targetVariant =
			targetKey === "common"
				? concept.variants[0]
				: concept.variants.find((v) => v.questionCode === targetKey) ?? concept.variants[0];

		const marksInfo = targetVariant?.marksLabel ?? (targetVariant?.marks ? `${targetVariant.marks} marks` : "5-10 marks");
		const scopeDesc =
			targetKey === "common"
				? `Shared conceptual answer covering all appearances of "${concept.title}"`
				: `Specific solution for ${targetVariant?.session ?? ""} Q-${targetVariant?.qNum ?? ""} (${targetVariant?.questionCode ?? ""})`;

		const keyPrefix = targetKey === "common" ? "common.exam" : `var.${targetVariant?.qNum ?? "q"}`;
		const systemInstruction =
			"You are an expert IGNOU MCA professor writing crystal-clear exam answers in natural Hinglish (Roman Hindi + English technical terms, like Indian students/teachers speak, e.g. 'Yeh ek Greedy algorithm hai jo...'). Output ONLY valid JSON, no markdown prose.";

		const prompt = `Generate an exam-ready IGNOU MCA answer in Hinglish (Roman script Hindi + English technical terms) for:
Subject: ${dataset.subjectCode}
Concept: ${concept.title} (${concept.unitName})
Marks: ${marksInfo}
Scope: ${scopeDesc}
Question Text: ${targetVariant?.questionText ?? concept.title}

Return ONLY a JSON object with this exact shape:
{
  "blocks": [
    { "id": "b1", "type": "heading", "textKey": "${keyPrefix}.b1" },
    { "id": "b2", "type": "paragraph", "textKey": "${keyPrefix}.b2" },
    { "id": "b3", "type": "code", "language": "pseudocode", "code": "..." },
    { "id": "b4", "type": "highlight", "textKey": "${keyPrefix}.b4" }
  ],
  "texts": {
    "${keyPrefix}.b1": "1. ...",
    "${keyPrefix}.b2": "Hinglish explanation with $LaTeX$ math if needed...",
    "${keyPrefix}.b4": "Final Answer / Key Takeaway..."
  },
  "diagrams": {}
}

Rules:
- Allowed block types: "heading", "paragraph", "code", "table", "diagram", "highlight".
- Keep code inside block.code (do NOT put code in texts).
- If a table is helpful, use { "id": "...", "type": "table", "headersKeys": ["..."], "rows": [[{"raw":"1"},{"textKey":"..."}]] }.
- If a graph/tree diagram is helpful, add it to "diagrams" with ID "ANS_DIAG_${conceptId}_1" (kind "graph" with nodes [{id,label,x,y}] 0..100 and edges [{from,to,weight}]) and reference via { "id": "...", "type": "diagram", "diagramId": "ANS_DIAG_${conceptId}_1" }.
- Every textKey used in blocks MUST exist in texts.
- Keep paragraphs concise, exam-focused, and easy to verify.`;

		const raw = await geminiService.generateText(prompt, systemInstruction);
		let parsed: {
			blocks?: AnswerBlock[];
			texts?: Record<string, string>;
			diagrams?: Record<string, Record<string, unknown>>;
		};
		try {
			parsed = JSON.parse(stripCodeFences(raw)) as typeof parsed;
		} catch (err) {
			throw new AppError(502, ErrorCode.INTERNAL_ERROR, `Gemini returned invalid JSON: ${(err as Error).message}`);
		}

		if (!Array.isArray(parsed.blocks) || parsed.blocks.length === 0 || !parsed.texts) {
			throw new AppError(502, ErrorCode.INTERNAL_ERROR, "Gemini response missing blocks or texts");
		}

		const existingStruct: AnswerStructureFile = loadAnswerStructure(found.dir, conceptId) ?? {
			schemaVersion: 2,
			conceptId
		};
		if (targetKey === "common") {
			existingStruct.common = { ...(existingStruct.common ?? {}), exam: parsed.blocks };
		} else {
			existingStruct.variants = existingStruct.variants ?? {};
			existingStruct.variants[targetKey] = { ...(existingStruct.variants[targetKey] ?? {}), exam: parsed.blocks };
		}

		const existingHi: AnswerLangFile = (fs.existsSync(path.join(found.dir, "answers", "hi", `${conceptId}.json`))
			? loadAnswerLang(found.dir, conceptId, "hi")
			: null) ?? {
			schemaVersion: 2,
			conceptId,
			lang: "hi",
			style: "hinglish",
			texts: {}
		};
		existingHi.texts = { ...existingHi.texts, ...parsed.texts };

		if (parsed.diagrams && Object.keys(parsed.diagrams).length > 0) {
			const allDiagrams = loadAnswerDiagrams(found.dir);
			Object.assign(allDiagrams, parsed.diagrams);
			writeJson(path.join(found.dir, "answers", "diagrams.ans.json"), allDiagrams);
		}

		writeJson(path.join(found.dir, "answers", "structure", `${conceptId}.json`), existingStruct);
		writeJson(path.join(found.dir, "answers", "hi", `${conceptId}.json`), existingHi);

		this.updateIndexEntry(found.dir, dataset.subjectCode, conceptId, existingStruct, {
			status: "draft",
			hiReady: true
		});

		return this.getConceptDetail(subjectCode, conceptId);
	}

	saveConceptDraft(
		subjectCode: string,
		conceptId: string,
		payload: {
			targetKey: "common" | string;
			blocks: AnswerBlock[];
			texts: Record<string, string>;
			diagrams?: Record<string, Record<string, unknown>>;
		}
	) {
		const found = findQBankSubjectDir(subjectCode);
		if (!found) {
			throw new AppError(404, ErrorCode.NOT_FOUND, `Q-Bank subject not found: ${subjectCode}`);
		}

		const existingStruct: AnswerStructureFile = loadAnswerStructure(found.dir, conceptId) ?? {
			schemaVersion: 2,
			conceptId
		};
		if (payload.targetKey === "common") {
			existingStruct.common = { ...(existingStruct.common ?? {}), exam: payload.blocks };
		} else {
			existingStruct.variants = existingStruct.variants ?? {};
			existingStruct.variants[payload.targetKey] = {
				...(existingStruct.variants[payload.targetKey] ?? {}),
				exam: payload.blocks
			};
		}

		const existingHi: AnswerLangFile = (fs.existsSync(path.join(found.dir, "answers", "hi", `${conceptId}.json`))
			? loadAnswerLang(found.dir, conceptId, "hi")
			: null) ?? {
			schemaVersion: 2,
			conceptId,
			lang: "hi",
			style: "hinglish",
			texts: {}
		};
		existingHi.texts = { ...existingHi.texts, ...payload.texts };

		if (payload.diagrams && Object.keys(payload.diagrams).length > 0) {
			const allDiagrams = loadAnswerDiagrams(found.dir);
			Object.assign(allDiagrams, payload.diagrams);
			writeJson(path.join(found.dir, "answers", "diagrams.ans.json"), allDiagrams);
		}

		writeJson(path.join(found.dir, "answers", "structure", `${conceptId}.json`), existingStruct);
		writeJson(path.join(found.dir, "answers", "hi", `${conceptId}.json`), existingHi);

		const index = this.getOrInitIndex(found.dir, subjectCode);
		const prevStatus = index.concepts[conceptId]?.status;
		this.updateIndexEntry(found.dir, subjectCode, conceptId, existingStruct, {
			status: prevStatus === "translated" ? "draft" : prevStatus ?? "draft",
			hiReady: true
		});

		return this.getConceptDetail(subjectCode, conceptId);
	}

	approveConcept(subjectCode: string, conceptId: string) {
		const found = findQBankSubjectDir(subjectCode);
		if (!found) {
			throw new AppError(404, ErrorCode.NOT_FOUND, `Q-Bank subject not found: ${subjectCode}`);
		}
		const structure = loadAnswerStructure(found.dir, conceptId);
		if (!structure) {
			throw new AppError(400, ErrorCode.VALIDATION_ERROR, "Generate or save a draft before approving.");
		}
		this.updateIndexEntry(found.dir, subjectCode, conceptId, structure, {
			status: "approved",
			hiReady: true
		});
		return this.getConceptDetail(subjectCode, conceptId);
	}

	async translateConceptToEnglish(subjectCode: string, conceptId: string) {
		const found = findQBankSubjectDir(subjectCode);
		if (!found) {
			throw new AppError(404, ErrorCode.NOT_FOUND, `Q-Bank subject not found: ${subjectCode}`);
		}
		const hiPath = path.join(found.dir, "answers", "hi", `${conceptId}.json`);
		if (!fs.existsSync(hiPath)) {
			throw new AppError(400, ErrorCode.VALIDATION_ERROR, "Hinglish draft not found. Generate HI draft first.");
		}
		const hiDoc = JSON.parse(fs.readFileSync(hiPath, "utf-8")) as AnswerLangFile;
		const structure = loadAnswerStructure(found.dir, conceptId);
		if (!structure) {
			throw new AppError(400, ErrorCode.VALIDATION_ERROR, "Answer structure missing.");
		}

		const systemInstruction =
			"You are translating an IGNOU MCA exam answer from Hinglish (Roman Hindi + English) into clean, formal, exam-ready academic English. Output ONLY valid JSON.";
		const prompt = `Translate all values in this JSON "texts" map into clear, formal IGNOU MCA exam-ready English.
Rules:
- Keep EVERY key identical.
- Preserve all $...$ LaTeX math, symbols, numbers, and technical terms accurately.
- Return ONLY a JSON object with the exact same keys and translated English string values.

Input JSON:
${JSON.stringify(hiDoc.texts, null, 2)}`;

		const raw = await geminiService.generateText(prompt, systemInstruction);
		let translatedTexts: Record<string, string>;
		try {
			translatedTexts = JSON.parse(stripCodeFences(raw)) as Record<string, string>;
		} catch (err) {
			throw new AppError(502, ErrorCode.INTERNAL_ERROR, `Gemini returned invalid translation JSON: ${(err as Error).message}`);
		}

		const enDoc: AnswerLangFile = {
			schemaVersion: 2,
			conceptId,
			lang: "en",
			style: "english",
			texts: translatedTexts
		};
		writeJson(path.join(found.dir, "answers", "en", `${conceptId}.json`), enDoc);

		this.updateIndexEntry(found.dir, subjectCode, conceptId, structure, {
			status: "translated",
			hiReady: true,
			enReady: true
		});

		return this.getConceptDetail(subjectCode, conceptId);
	}

	saveEnglishTexts(subjectCode: string, conceptId: string, texts: Record<string, string>) {
		const found = findQBankSubjectDir(subjectCode);
		if (!found) {
			throw new AppError(404, ErrorCode.NOT_FOUND, `Q-Bank subject not found: ${subjectCode}`);
		}
		const structure = loadAnswerStructure(found.dir, conceptId);
		if (!structure) {
			throw new AppError(400, ErrorCode.VALIDATION_ERROR, "Answer structure missing.");
		}
		const enDoc: AnswerLangFile = {
			schemaVersion: 2,
			conceptId,
			lang: "en",
			style: "english",
			texts
		};
		writeJson(path.join(found.dir, "answers", "en", `${conceptId}.json`), enDoc);
		this.updateIndexEntry(found.dir, subjectCode, conceptId, structure, {
			status: "translated",
			enReady: true
		});
		return this.getConceptDetail(subjectCode, conceptId);
	}

	deleteConceptAnswer(subjectCode: string, conceptId: string) {
		const found = findQBankSubjectDir(subjectCode);
		if (!found) {
			throw new AppError(404, ErrorCode.NOT_FOUND, `Q-Bank subject not found: ${subjectCode}`);
		}
		for (const sub of ["structure", "hi", "en"]) {
			const p = path.join(found.dir, "answers", sub, `${conceptId}.json`);
			if (fs.existsSync(p)) fs.unlinkSync(p);
		}
		const index = this.getOrInitIndex(found.dir, subjectCode);
		delete index.concepts[conceptId];
		index.updatedAt = new Date().toISOString();
		writeJson(path.join(found.dir, "answers", "index.json"), index);
		return { deleted: true, conceptId };
	}

	getPreviewSections(subjectCode: string, conceptId: string, questionCode: string, lang: "en" | "hi") {
		const found = findQBankSubjectDir(subjectCode);
		if (!found) return null;
		return resolveConceptAnswerSections(found.dir, conceptId, questionCode, lang, "exam");
	}

	startBatchHinglish(subjectCode: string) {
		const key = subjectCode.toUpperCase();
		const existing = this.batchJobs.get(key);
		if (existing?.running) return existing;

		const state = this.getSubjectStudioState(subjectCode);
		const pending = state.concepts.filter((c) => !c.hiReady);

		const job: BatchJobState = {
			running: true,
			stopRequested: false,
			kind: "hinglish",
			subjectCode: key,
			total: pending.length,
			completed: 0,
			failed: 0,
			currentConceptId: null,
			lastError: null
		};
		this.batchJobs.set(key, job);

		void (async () => {
			for (const c of pending) {
				if (job.stopRequested) break;
				job.currentConceptId = c.id;
				try {
					const targetKey = c.dominantMatchType === "EXACT" ? "common" : c.variants[0]?.questionCode ?? "common";
					await this.generateConceptHinglish(subjectCode, c.id, targetKey);
					job.completed += 1;
				} catch (err) {
					job.failed += 1;
					job.lastError = err instanceof Error ? err.message : "Generation failed";
				}
			}
			job.running = false;
			job.currentConceptId = null;
		})();

		return job;
	}

	startBatchTranslate(subjectCode: string) {
		const key = subjectCode.toUpperCase();
		const existing = this.batchJobs.get(key);
		if (existing?.running) return existing;

		const state = this.getSubjectStudioState(subjectCode);
		const approved = state.concepts.filter((c) => c.answerStatus === "approved");

		const job: BatchJobState = {
			running: true,
			stopRequested: false,
			kind: "translate",
			subjectCode: key,
			total: approved.length,
			completed: 0,
			failed: 0,
			currentConceptId: null,
			lastError: null
		};
		this.batchJobs.set(key, job);

		void (async () => {
			for (const c of approved) {
				if (job.stopRequested) break;
				job.currentConceptId = c.id;
				try {
					await this.translateConceptToEnglish(subjectCode, c.id);
					job.completed += 1;
				} catch (err) {
					job.failed += 1;
					job.lastError = err instanceof Error ? err.message : "Translation failed";
				}
			}
			job.running = false;
			job.currentConceptId = null;
		})();

		return job;
	}

	private updateIndexEntry(
		subjDir: string,
		subjectCode: string,
		conceptId: string,
		structure: AnswerStructureFile,
		flags: { status: "missing" | "draft" | "approved" | "translated"; hiReady?: boolean; enReady?: boolean }
	) {
		const index = this.getOrInitIndex(subjDir, subjectCode);
		const prev = index.concepts[conceptId];
		const now = new Date().toISOString();
		index.updatedAt = now;
		index.concepts[conceptId] = {
			status: flags.status,
			hasCommon: Boolean(structure.common?.exam?.length),
			variantCodes: Object.keys(structure.variants ?? {}),
			diagramIds: collectDiagramIds(structure),
			languages: {
				hi: {
					ready: flags.hiReady ?? prev?.languages?.hi?.ready ?? false,
					style: "hinglish",
					updatedAt: flags.hiReady ? now : prev?.languages?.hi?.updatedAt
				},
				en: {
					ready: flags.enReady ?? prev?.languages?.en?.ready ?? false,
					style: "english",
					updatedAt: flags.enReady ? now : prev?.languages?.en?.updatedAt
				}
			}
		};
		writeJson(path.join(subjDir, "answers", "index.json"), index);
	}
}

export const answerStudioService = new AnswerStudioService();
