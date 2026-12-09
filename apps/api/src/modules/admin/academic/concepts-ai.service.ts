import fs from "node:fs";
import path from "node:path";
import { ErrorCode } from "@gyanpath/shared";
import { z } from "zod";
import { AppError } from "../../../shared/errors/app-error.js";
import { findQBankSubjectDir, loadQBankCached } from "../../catalog/qbank-content.repository.js";
import { conceptsManagerService } from "./concepts-manager.service.js";
import { geminiService } from "./gemini.service.js";

export type AiGroupingScope = "unmapped" | "missing_unit" | "paper" | "all";
export type AiItemDiffStatus = "NEW" | "SAME" | "CONFLICT";
export type AiRunMode = "restart" | "resume" | "single_batch";

export interface AiSuggestedQuestion {
	questionCode: string;
	session: string;
	qNum: string;
	questionText: string;
	matchType: "EXACT" | "SIMILAR" | "UNIQUE";
	diffStatus: AiItemDiffStatus;
	existingConceptId?: string;
	existingConceptTitle?: string;
}

export interface AiSuggestedGroup {
	conceptId: string;
	title: string;
	unitId: string | null;
	unitLabel: string | null;
	difficulty: "EASY" | "MEDIUM" | "HARD" | null;
	tags: string[];
	groupStatus: AiItemDiffStatus;
	existsInSaved: boolean;
	questions: AiSuggestedQuestion[];
}

export interface AiGroupingAudit {
	invalidQuestionCodes: string[];
	duplicateAssignments: string[];
	skippedQuestionCodes: string[];
	invalidUnitAssignments: Array<{ conceptId: string; rawUnitId: string | null }>;
}

export interface AiGroupingLogEntry {
	ts: string;
	level: "info" | "warn" | "error";
	message: string;
}

export interface AiBatchStatus {
	batchNum: number;
	count: number;
	status: "pending" | "running" | "done" | "error";
	groupsCount?: number;
	error?: string;
}

export interface AiGroupingResult {
	scope: AiGroupingScope;
	totalAnalyzed: number;
	promptUsed: string;
	groups: AiSuggestedGroup[];
	stats: { newSafe: number; conflicts: number; same: number };
	audit: AiGroupingAudit;
}

export interface AiGroupingJobState {
	subjectCode: string;
	status: "idle" | "running" | "done" | "error" | "stopped";
	scope: AiGroupingScope;
	currentBatch: number;
	totalBatches: number;
	processedQuestions: number;
	totalQuestions: number;
	batches: AiBatchStatus[];
	logs: AiGroupingLogEntry[];
	lastPromptSent: string | null;
	error: string | null;
	result: AiGroupingResult | null;
}

interface JobCheckpoint {
	scope: AiGroupingScope;
	subjectTitleLine: string;
	targetQuestions: Array<{ questionCode: string; session: string; qNum: string; questionText: string }>;
	mergedBlocks: Record<string, string>;
	mergedUnits: Record<string, { block: string; name: string }>;
	savedByQuestion: Map<string, { conceptId: string; title: string; unit: string }>;
	savedConceptsMap: Record<string, { title: string; unit: string }>;
	knownConceptsMap: Map<string, { title: string; unit: string | null }>;
	batchGroups: Map<number, Array<z.infer<typeof RawAiGroupSchema>>>;
	batchSize: number;
}

const RawAiQuestionSchema = z.object({
	questionCode: z.string().min(1),
	matchType: z.enum(["EXACT", "SIMILAR", "UNIQUE"])
});

const RawAiGroupSchema = z.object({
	conceptId: z.string().min(1),
	title: z.string().min(1),
	unitId: z.string().nullable().optional(),
	difficulty: z.enum(["EASY", "MEDIUM", "HARD"]).nullable().optional(),
	tags: z.array(z.string()).optional(),
	questions: z.array(RawAiQuestionSchema).min(1)
});

const RawAiResponseSchema = z.object({
	groups: z.array(RawAiGroupSchema)
});

export const DEFAULT_AI_GROUPING_INSTRUCTION =
	"Group repeated or conceptually equivalent IGNOU MCA exam questions into clean Concept Groups. Reuse existing Concept IDs when a question matches an existing topic, pick the exact matching Unit ID from the provided list (or null if none fits), and assign concise UPPER_SNAKE_CASE IDs for new topics. Keep distinct topics separate even if they share keywords.";

function extractFirstJsonBlock(text: string): string {
	const objStart = text.indexOf("{");
	const arrStart = text.indexOf("[");
	const useArr = arrStart >= 0 && (objStart < 0 || arrStart < objStart);
	const start = useArr ? arrStart : objStart;
	if (start < 0) return text;

	const openCh = useArr ? "[" : "{";
	const closeCh = useArr ? "]" : "}";
	let depth = 0;
	let inString = false;
	let escaped = false;
	for (let i = start; i < text.length; i++) {
		const ch = text[i]!;
		if (escaped) {
			escaped = false;
			continue;
		}
		if (ch === "\\") {
			escaped = true;
			continue;
		}
		if (ch === '"') {
			inString = !inString;
			continue;
		}
		if (!inString) {
			if (ch === openCh) depth++;
			else if (ch === closeCh) {
				depth--;
				if (depth === 0) {
					return text.slice(start, i + 1);
				}
			}
		}
	}
	const lastClose = text.lastIndexOf(closeCh);
	return lastClose > start ? text.slice(start, lastClose + 1) : text.slice(start);
}

function parseJsonFromGemini(raw: string): z.infer<typeof RawAiResponseSchema> {
	const cleaned = raw
		.replace(/^```(?:json)?\s*/i, "")
		.replace(/\s*```$/i, "")
		.trim();
	const slice = extractFirstJsonBlock(cleaned);
	const rawParsed: unknown = JSON.parse(slice);
	const normalized = Array.isArray(rawParsed)
		? { groups: rawParsed }
		: rawParsed && typeof rawParsed === "object" && "conceptId" in rawParsed && !("groups" in rawParsed)
			? { groups: [rawParsed] }
			: rawParsed;
	return RawAiResponseSchema.parse(normalized);
}

class ConceptsAiService {
	private jobs = new Map<string, AiGroupingJobState>();
	private checkpoints = new Map<string, JobCheckpoint>();
	private stopFlags = new Set<string>();

	private keyFor(subjectCode: string): string {
		return subjectCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "_");
	}

	private getCachePath(key: string): string {
		return path.resolve(process.cwd(), "data", "ai-cache", `${key}.json`);
	}

	private saveCache(key: string) {
		try {
			const job = this.jobs.get(key);
			const cp = this.checkpoints.get(key);
			if (!job) return;
			const cachePath = this.getCachePath(key);
			fs.mkdirSync(path.dirname(cachePath), { recursive: true });
			const payload = {
				job,
				checkpoint: cp
					? {
							...cp,
							savedByQuestion: Array.from(cp.savedByQuestion.entries()),
							knownConceptsMap: Array.from(cp.knownConceptsMap.entries()),
							batchGroups: Array.from(cp.batchGroups.entries())
						}
					: null
			};
			fs.writeFileSync(cachePath, JSON.stringify(payload), "utf-8");
		} catch {
			// non-fatal cache write error
		}
	}

	private loadCacheIfNeeded(key: string) {
		if (this.jobs.has(key)) return;
		const cachePath = this.getCachePath(key);
		if (!fs.existsSync(cachePath)) return;
		try {
			const raw = JSON.parse(fs.readFileSync(cachePath, "utf-8")) as {
				job?: AiGroupingJobState;
				checkpoint?: Omit<JobCheckpoint, "savedByQuestion" | "knownConceptsMap" | "batchGroups"> & {
					savedByQuestion: Array<[string, { conceptId: string; title: string; unit: string }]>;
					knownConceptsMap: Array<[string, { title: string; unit: string | null }]>;
					batchGroups: Array<[number, Array<z.infer<typeof RawAiGroupSchema>>]>;
				};
			};
			if (raw.job) {
				if (raw.job.status === "running") {
					raw.job.status = "stopped";
					this.pushLog(raw.job, "warn", "Loaded previous run from disk cache (interrupted by server restart).");
				}
				this.jobs.set(key, raw.job);
			}
			if (raw.checkpoint) {
				this.checkpoints.set(key, {
					...raw.checkpoint,
					savedByQuestion: new Map(raw.checkpoint.savedByQuestion ?? []),
					knownConceptsMap: new Map(raw.checkpoint.knownConceptsMap ?? []),
					batchGroups: new Map(raw.checkpoint.batchGroups ?? [])
				});
			}
		} catch {
			// ignore corrupt cache
		}
	}

	clearCache(subjectCode: string): AiGroupingJobState {
		const key = this.keyFor(subjectCode);
		this.stopFlags.delete(key);
		this.jobs.delete(key);
		this.checkpoints.delete(key);
		const cachePath = this.getCachePath(key);
		if (fs.existsSync(cachePath)) {
			try {
				fs.unlinkSync(cachePath);
			} catch {
				// ignore
			}
		}
		return this.getJobStatus(subjectCode);
	}

	private pushLog(job: AiGroupingJobState, level: AiGroupingLogEntry["level"], message: string) {
		job.logs.push({ ts: new Date().toLocaleTimeString("en-IN", { hour12: false }), level, message });
		if (job.logs.length > 120) job.logs.shift();
	}

	getJobStatus(subjectCode: string): AiGroupingJobState {
		const key = this.keyFor(subjectCode);
		this.loadCacheIfNeeded(key);
		return (
			this.jobs.get(key) ?? {
				subjectCode: key,
				status: "idle",
				scope: "unmapped",
				currentBatch: 0,
				totalBatches: 0,
				processedQuestions: 0,
				totalQuestions: 0,
				batches: [],
				logs: [],
				lastPromptSent: null,
				error: null,
				result: null
			}
		);
	}

	stopJob(subjectCode: string): AiGroupingJobState {
		const key = this.keyFor(subjectCode);
		this.stopFlags.add(key);
		const job = this.jobs.get(key);
		if (job && job.status === "running") {
			this.pushLog(job, "warn", "Stop requested by editor. Finishing current batch...");
		}
		return this.getJobStatus(subjectCode);
	}

	startGroupingJob(
		subjectCode: string,
		options: {
			scope?: AiGroupingScope;
			paperId?: string;
			customPrompt?: string;
			model?: string;
			autoRetry?: boolean;
			mode?: AiRunMode;
			batchNumber?: number;
		}
	): AiGroupingJobState {
		const key = this.keyFor(subjectCode);
		const existing = this.jobs.get(key);
		if (existing?.status === "running") {
			return existing;
		}
		this.stopFlags.delete(key);

		const mode: AiRunMode =
			options.mode === "resume" || options.mode === "single_batch" ? options.mode : "restart";
		this.loadCacheIfNeeded(key);
		const existingCheckpoint = this.checkpoints.get(key);
		const scope: AiGroupingScope =
			options.scope === "paper" || options.scope === "all" || options.scope === "missing_unit"
				? options.scope
				: "unmapped";

		if (mode === "restart" || !existingCheckpoint || !existing) {
			const job: AiGroupingJobState = {
				subjectCode: key,
				status: "running",
				scope,
				currentBatch: 0,
				totalBatches: 0,
				processedQuestions: 0,
				totalQuestions: 0,
				batches: [],
				logs: [],
				lastPromptSent: null,
				error: null,
				result: null
			};
			this.jobs.set(key, job);
			this.checkpoints.delete(key);
			const modelLabel = options.model?.trim() || "default (.env)";
			this.pushLog(
				job,
				"info",
				`Starting fresh AI Grouping (${scope}, model: ${modelLabel}, autoRetry: ${options.autoRetry !== false}) for ${key}...`
			);
			void this.executeGroupingJob(key, { ...options, mode: "restart" }, job);
			return job;
		}

		// Resume or Retry Single Batch using existing checkpoint
		existing.status = "running";
		existing.error = null;
		const modelLabel = options.model?.trim() || "default (.env)";
		this.pushLog(
			existing,
			"info",
			mode === "single_batch"
				? `Retrying Batch ${options.batchNumber} (model: ${modelLabel}, autoRetry: ${options.autoRetry !== false})...`
				: `Resuming remaining batches (model: ${modelLabel}, autoRetry: ${options.autoRetry !== false})...`
		);
		void this.executeGroupingJob(key, { ...options, mode }, existing, existingCheckpoint);
		return existing;
	}

	private async executeGroupingJob(
		subjectCode: string,
		options: {
			scope?: AiGroupingScope;
			paperId?: string;
			customPrompt?: string;
			model?: string;
			autoRetry?: boolean;
			mode: AiRunMode;
			batchNumber?: number;
		},
		job: AiGroupingJobState,
		checkpoint?: JobCheckpoint
	) {
		try {
			const result = await this.runWithCheckpoint(subjectCode, options, job, checkpoint);
			if (this.stopFlags.has(subjectCode)) {
				job.status = "stopped";
				job.result = result;
				this.pushLog(job, "warn", `Job stopped by editor (${result.groups.length} groups preserved).`);
			} else {
				const anyError = job.batches.some((b) => b.status === "error");
				job.status = anyError ? "error" : "done";
				job.result = result;
				this.pushLog(
					job,
					"info",
					`Finished: ${result.groups.length} groups (${result.stats.newSafe} New Safe, ${result.stats.conflicts} Conflicts, ${result.stats.same} Same).`
				);
			}
		} catch (err) {
			job.status = "error";
			job.error = err instanceof Error ? err.message : "AI Grouping failed";
			this.pushLog(job, "error", job.error);
		} finally {
			this.stopFlags.delete(subjectCode);
			this.saveCache(subjectCode);
		}
	}

	private buildResultFromCheckpoint(cp: JobCheckpoint, effectiveInstruction: string): AiGroupingResult {
		const mergedAiGroups = new Map<string, z.infer<typeof RawAiGroupSchema>>();
		for (const batchNum of Array.from(cp.batchGroups.keys()).sort((a, b) => a - b)) {
			for (const g of cp.batchGroups.get(batchNum) ?? []) {
				const cleanCid = g.conceptId.trim().toUpperCase().replace(/[^A-Z0-9_]/g, "_");
				if (!cleanCid) continue;
				const existing = mergedAiGroups.get(cleanCid);
				if (!existing) {
					mergedAiGroups.set(cleanCid, { ...g, conceptId: cleanCid, questions: [...g.questions] });
				} else {
					existing.questions = [...existing.questions, ...g.questions];
				}
			}
		}

		const questionLookup = new Map(cp.targetQuestions.map((q) => [q.questionCode, q]));
		const assignedGlobally = new Set<string>();
		const invalidQuestionCodes: string[] = [];
		const duplicateAssignments: string[] = [];
		const invalidUnitAssignments: Array<{ conceptId: string; rawUnitId: string | null }> = [];

		const groups: AiSuggestedGroup[] = [];
		let newSafe = 0;
		let conflicts = 0;
		let same = 0;

		for (const rawG of mergedAiGroups.values()) {
			const cid = rawG.conceptId;
			const savedConcept = cp.savedConceptsMap[cid];

			let unitId: string | null = null;
			if (rawG.unitId && cp.mergedUnits[rawG.unitId]) {
				unitId = rawG.unitId;
			} else if (savedConcept?.unit && cp.mergedUnits[savedConcept.unit]) {
				unitId = savedConcept.unit;
			} else {
				invalidUnitAssignments.push({ conceptId: cid, rawUnitId: rawG.unitId ?? null });
			}

			const unitObj = unitId ? cp.mergedUnits[unitId] : undefined;
			const unitLabel = unitObj ? `${unitObj.block} · ${unitObj.name}` : null;
			const difficulty = rawG.difficulty ?? null;
			const tags = (rawG.tags ?? []).map((t) => t.trim()).filter(Boolean).slice(0, 6);

			const questions: AiSuggestedQuestion[] = [];
			let hasConflict = false;
			let hasNew = false;

			for (const rq of rawG.questions) {
				const qCode = rq.questionCode.trim();
				const qInfo = questionLookup.get(qCode);
				if (!qInfo) {
					invalidQuestionCodes.push(qCode);
					continue;
				}
				if (assignedGlobally.has(qCode)) {
					duplicateAssignments.push(`${qCode} -> ${cid}`);
					continue;
				}
				assignedGlobally.add(qCode);

				const savedOwner = cp.savedByQuestion.get(qCode);
				let diffStatus: AiItemDiffStatus = "NEW";
				if (!savedOwner) {
					diffStatus = "NEW";
					hasNew = true;
				} else if (savedOwner.conceptId === cid) {
					diffStatus = "SAME";
				} else {
					diffStatus = "CONFLICT";
					hasConflict = true;
				}

				questions.push({
					questionCode: qCode,
					session: qInfo.session,
					qNum: qInfo.qNum,
					questionText: qInfo.questionText,
					matchType: rq.matchType,
					diffStatus,
					existingConceptId: savedOwner?.conceptId,
					existingConceptTitle: savedOwner?.title
				});
			}

			if (questions.length === 0) continue;

			const unitChangedFromEmpty = Boolean(savedConcept && (!savedConcept.unit || !cp.mergedUnits[savedConcept.unit]) && unitId !== null);
			const groupStatus: AiItemDiffStatus = hasConflict ? "CONFLICT" : hasNew || unitChangedFromEmpty ? "NEW" : "SAME";
			if (groupStatus === "CONFLICT") conflicts++;
			else if (groupStatus === "NEW") newSafe++;
			else same++;

			groups.push({
				conceptId: cid,
				title: rawG.title.trim() || cid,
				unitId,
				unitLabel,
				difficulty,
				tags,
				groupStatus,
				existsInSaved: Boolean(savedConcept),
				questions
			});
		}

		const analyzedCount = Array.from(cp.batchGroups.keys()).reduce(
			(sum, bNum) => sum + Math.min(cp.batchSize, Math.max(0, cp.targetQuestions.length - (bNum - 1) * cp.batchSize)),
			0
		);
		const completedCodes = new Set<string>();
		for (const bNum of cp.batchGroups.keys()) {
			const start = (bNum - 1) * cp.batchSize;
			for (const q of cp.targetQuestions.slice(start, start + cp.batchSize)) {
				completedCodes.add(q.questionCode);
			}
		}
		const skippedQuestionCodes = Array.from(completedCodes).filter((code) => !assignedGlobally.has(code));

		groups.sort((a, b) => {
			const rank = (s: AiItemDiffStatus) => (s === "CONFLICT" ? 0 : s === "NEW" ? 1 : 2);
			return rank(a.groupStatus) - rank(b.groupStatus) || b.questions.length - a.questions.length;
		});

		return {
			scope: cp.scope,
			totalAnalyzed: analyzedCount,
			promptUsed: effectiveInstruction,
			groups,
			stats: { newSafe, conflicts, same },
			audit: {
				invalidQuestionCodes,
				duplicateAssignments,
				skippedQuestionCodes,
				invalidUnitAssignments
			}
		};
	}

	private async runWithCheckpoint(
		subjectCode: string,
		options: {
			scope?: AiGroupingScope;
			paperId?: string;
			customPrompt?: string;
			model?: string;
			autoRetry?: boolean;
			mode: AiRunMode;
			batchNumber?: number;
		},
		job: AiGroupingJobState,
		existingCp?: JobCheckpoint
	): Promise<AiGroupingResult> {
		const effectiveInstruction = (options.customPrompt ?? "").trim() || DEFAULT_AI_GROUPING_INSTRUCTION;
		const autoRetry = options.autoRetry !== false;

		let cp = existingCp;
		if (!cp) {
			const found = findQBankSubjectDir(subjectCode);
			if (!found) {
				throw new AppError(404, ErrorCode.NOT_FOUND, `Q-Bank subject not found: ${subjectCode}`);
			}
			const scope: AiGroupingScope =
				options.scope === "paper" || options.scope === "all" || options.scope === "missing_unit"
					? options.scope
					: "unmapped";
			const { metadata, concepts: conceptsFile, fallbackI18n } = loadQBankCached(found.dir, "en");
			const derived = await conceptsManagerService.deriveStructureFromResources(subjectCode);
			const mergedBlocks = { ...derived.blocks, ...(conceptsFile?.blocks ?? {}) };
			const mergedUnits = { ...derived.units, ...(conceptsFile?.units ?? {}) };

			const savedByQuestion = new Map<string, { conceptId: string; title: string; unit: string }>();
			const savedConceptsMap: Record<string, { title: string; unit: string }> = {};
			const knownConceptsMap = new Map<string, { title: string; unit: string | null }>();
			for (const [cid, c] of Object.entries(conceptsFile?.concepts ?? {})) {
				savedConceptsMap[cid] = { title: c.title, unit: c.unit };
				knownConceptsMap.set(cid, { title: c.title, unit: c.unit });
				for (const qCode of Object.keys(c.questions)) {
					savedByQuestion.set(qCode, { conceptId: cid, title: c.title, unit: c.unit });
				}
			}

			const missingUnitQuestionCodes = new Set<string>();
			if (scope === "missing_unit") {
				for (const c of Object.values(conceptsFile?.concepts ?? {})) {
					if (!c.unit || !mergedUnits[c.unit]) {
						for (const qCode of Object.keys(c.questions)) {
							missingUnitQuestionCodes.add(qCode);
						}
					}
				}
			}

			const targetQuestions: JobCheckpoint["targetQuestions"] = [];
			const seenCodes = new Set<string>();
			for (const paper of metadata.papers) {
				if (scope === "paper" && options.paperId && paper.id !== options.paperId) continue;
				for (const it of paper.items) {
					if (seenCodes.has(it.questionCode)) continue;
					if (scope === "unmapped" && savedByQuestion.has(it.questionCode)) continue;
					if (scope === "missing_unit" && !missingUnitQuestionCodes.has(it.questionCode)) continue;
					seenCodes.add(it.questionCode);
					targetQuestions.push({
						questionCode: it.questionCode,
						session: paper.session,
						qNum: it.qNum,
						questionText: fallbackI18n[it.questionCode]?.question ?? it.questionCode
					});
				}
			}

			const batchSize = 40;
			cp = {
				scope,
				subjectTitleLine: metadata.subjectCode,
				targetQuestions,
				mergedBlocks,
				mergedUnits,
				savedByQuestion,
				savedConceptsMap,
				knownConceptsMap,
				batchGroups: new Map(),
				batchSize
			};
			this.checkpoints.set(this.keyFor(subjectCode), cp);

			const totalBatches = Math.ceil(targetQuestions.length / batchSize);
			job.totalQuestions = targetQuestions.length;
			job.totalBatches = totalBatches;
			job.batches = Array.from({ length: totalBatches }, (_, idx) => ({
				batchNum: idx + 1,
				count: Math.min(batchSize, targetQuestions.length - idx * batchSize),
				status: "pending"
			}));

			if (targetQuestions.length === 0) {
				this.pushLog(job, "warn", `No target questions found for scope "${scope}".`);
				return this.buildResultFromCheckpoint(cp, effectiveInstruction);
			}
			this.pushLog(
				job,
				"info",
				`Prepared ${targetQuestions.length} questions across ${totalBatches} batch(es) (${Object.keys(mergedUnits).length} units).`
			);
		}

		const unitListText = Object.entries(cp.mergedUnits)
			.map(([uid, u]) => `- ${uid}: ${cp.mergedBlocks[u.block] ?? u.block} / ${u.name}`)
			.join("\n");
		const systemInstruction = `${effectiveInstruction} Return ONLY valid JSON matching the requested schema.`;

		const batchIndicesToRun: number[] = [];
		for (let b = 1; b <= job.totalBatches; b++) {
			if (options.mode === "single_batch") {
				if (b === options.batchNumber) batchIndicesToRun.push(b);
			} else if (options.mode === "resume") {
				if (job.batches[b - 1]?.status !== "done") batchIndicesToRun.push(b);
			} else {
				batchIndicesToRun.push(b);
			}
		}

		for (const batchNum of batchIndicesToRun) {
			if (this.stopFlags.has(this.keyFor(subjectCode))) break;

			const start = (batchNum - 1) * cp.batchSize;
			const batch = cp.targetQuestions.slice(start, start + cp.batchSize);
			const batchState = job.batches[batchNum - 1]!;
			batchState.status = "running";
			batchState.error = undefined;
			job.currentBatch = batchNum;

			const existingConceptsText = Array.from(cp.knownConceptsMap.entries())
				.map(([cid, c]) => `- ${cid}: "${c.title}" (unit: ${c.unit ?? "null"})`)
				.join("\n");
			const questionsBlock = batch
				.map((q) => `[${q.questionCode}] (${q.session} Q.${q.qNum}): ${q.questionText.replace(/\s+/g, " ").slice(0, 320)}`)
				.join("\n");

			const prompt = [
				`Subject: ${cp.subjectTitleLine}`,
				"",
				"Available Units (pick an exact unitId from this list, or null if unsure):",
				unitListText || "(none)",
				"",
				"Known Concept Groups so far (reuse exact conceptId if a question belongs to one of these):",
				existingConceptsText || "(none yet)",
				"",
				`Questions to group (batch ${batchNum} of ${job.totalBatches}):`,
				questionsBlock,
				"",
				'Return JSON: {"groups":[{"conceptId":"UPPER_SNAKE_CASE","title":"Short Topic Title","unitId":"B1_U1"|null,"difficulty":"EASY"|"MEDIUM"|"HARD"|null,"tags":["tag1"],"questions":[{"questionCode":"EXACT_CODE_FROM_INPUT","matchType":"EXACT"|"SIMILAR"|"UNIQUE"}]}]}'
			].join("\n");

			job.lastPromptSent = prompt;
			this.pushLog(job, "info", `Batch ${batchNum}/${job.totalBatches}: sending ${batch.length} questions to Gemini...`);

			const maxJsonAttempts = autoRetry ? 3 : 1;
			let parsed: z.infer<typeof RawAiResponseSchema> | null = null;
			let lastErrMsg = "";
			const t0 = Date.now();

			for (let jAttempt = 1; jAttempt <= maxJsonAttempts; jAttempt++) {
				try {
					const rawReply = await geminiService.generateText(prompt, systemInstruction, {
						jsonMode: true,
						model: options.model,
						maxRetries: autoRetry ? 3 : 0,
						onRetry: (attempt, status, waitMs) => {
							this.pushLog(
								job,
								"warn",
								`Batch ${batchNum}/${job.totalBatches} HTTP ${status} — retrying in ${Math.round(waitMs / 1000)}s (attempt ${attempt}/3)...`
							);
						}
					});
					parsed = parseJsonFromGemini(rawReply);
					break;
				} catch (err) {
					lastErrMsg = err instanceof Error ? err.message : "Batch failed";
					const isHttpErr = lastErrMsg.startsWith("Gemini API error");
					if (!isHttpErr && jAttempt < maxJsonAttempts) {
						this.pushLog(
							job,
							"warn",
							`Batch ${batchNum}/${job.totalBatches} JSON/Zod failed (${lastErrMsg}) — retrying (${jAttempt}/${maxJsonAttempts - 1})...`
						);
						continue;
					}
					batchState.status = "error";
					batchState.error = lastErrMsg;
					job.result = this.buildResultFromCheckpoint(cp, effectiveInstruction);
					this.pushLog(job, "error", `Batch ${batchNum}/${job.totalBatches} failed: ${lastErrMsg}`);
					throw new AppError(502, ErrorCode.INTERNAL_ERROR, `Batch ${batchNum} failed: ${lastErrMsg}`);
				}
			}

			if (parsed) {
				cp.batchGroups.set(batchNum, parsed.groups);
				for (const g of parsed.groups) {
					const cleanCid = g.conceptId.trim().toUpperCase().replace(/[^A-Z0-9_]/g, "_");
					if (cleanCid && !cp.knownConceptsMap.has(cleanCid)) {
						cp.knownConceptsMap.set(cleanCid, {
							title: g.title.trim() || cleanCid,
							unit: g.unitId && cp.mergedUnits[g.unitId] ? g.unitId : null
						});
					}
				}
				batchState.status = "done";
				batchState.groupsCount = parsed.groups.length;
				job.processedQuestions = job.batches
					.filter((b) => b.status === "done")
					.reduce((sum, b) => sum + b.count, 0);
				job.result = this.buildResultFromCheckpoint(cp, effectiveInstruction);
				const sec = ((Date.now() - t0) / 1000).toFixed(1);
				this.pushLog(
					job,
					"info",
					`Batch ${batchNum}/${job.totalBatches} validated via Zod (${parsed.groups.length} groups, ${sec}s).`
				);
				this.saveCache(this.keyFor(subjectCode));
			}
		}

		return this.buildResultFromCheckpoint(cp, effectiveInstruction);
	}

	async suggestGrouping(
		subjectCode: string,
		options: { scope?: AiGroupingScope; paperId?: string; customPrompt?: string; model?: string; autoRetry?: boolean }
	): Promise<AiGroupingResult> {
		const key = this.keyFor(subjectCode);
		const job = this.getJobStatus(key);
		job.batches = [];
		return this.runWithCheckpoint(key, { ...options, mode: "restart" }, job);
	}
}

export const conceptsAiService = new ConceptsAiService();
