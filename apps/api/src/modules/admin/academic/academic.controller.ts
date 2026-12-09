import { ANSWER_MODES, LANGUAGE_CODES } from "@gyanpath/shared";
import { z } from "zod";
import { asyncHandler } from "../../../shared/middleware/async-handler.js";
import { adminAcademicService } from "./academic.service.js";
import { questionEditorService } from "./question-editor.service.js";

const programSchema = z.object({
	id: z.string().optional(),
	code: z.string().min(2).max(30),
	title: z.string().min(2).max(120),
	totalSemesters: z.number().int().min(1).max(12).default(4),
	folderName: z.string().min(1).max(80),
	visibility: z.enum(["ACTIVE", "COMING_SOON", "HIDDEN"]).optional(),
	active: z.boolean().default(true)
});

const subjectSchema = z.object({
	id: z.string().optional(),
	programId: z.string().min(1),
	code: z.string().min(2).max(30),
	title: z.string().min(2).max(140),
	semester: z.number().int().min(1).max(12),
	type: z.string().default("THEORY"),
	folderPath: z.string().min(1).max(200),
	questionBankEnabled: z.boolean().default(false),
	status: z.enum(["PUBLISHED", "DRAFT", "ARCHIVED"]).default("PUBLISHED")
});

const materialSchema = z.object({
	id: z.string().optional(),
	subjectId: z.string().min(1),
	groupName: z.string().min(1).max(160),
	title: z.string().min(1).max(220),
	status: z.enum(["PUBLISHED", "DRAFT", "ARCHIVED"]).default("PUBLISHED"),
	variants: z.array(z.object({ language: z.enum(LANGUAGE_CODES), filePath: z.string().min(1), checksum: z.string().optional() })).min(1)
});

const paperSchema = z.object({
	id: z.string().optional(),
	subjectId: z.string().min(1),
	title: z.string().min(1).max(220),
	session: z.string().min(1).max(80),
	status: z.enum(["PUBLISHED", "DRAFT", "ARCHIVED"]).default("PUBLISHED"),
	variants: z.array(z.object({ language: z.enum(LANGUAGE_CODES), filePath: z.string().min(1) })).min(1)
});

const questionSchema = z.object({
	id: z.string().optional(),
	subjectId: z.string().min(1),
	canonicalKey: z.string().min(2).max(120),
	title: z.string().min(2).max(250),
	questionMd: z.string().min(2),
	difficulty: z.string().optional(),
	marks: z.number().int().positive().optional(),
	status: z.enum(["PUBLISHED", "DRAFT", "ARCHIVED"]).default("PUBLISHED"),
	tags: z.array(z.string()).default([]),
	appearedIn: z.array(z.object({ session: z.string().min(1), paperCode: z.string().optional(), marks: z.number().int().optional() })).default([]),
	answers: z.array(z.object({ language: z.enum(LANGUAGE_CODES), mode: z.enum(ANSWER_MODES), content: z.string().min(1) })).default([])
});

const lectureSchema = z.object({
	id: z.string().optional(),
	subjectId: z.string().min(1),
	title: z.string().min(2).max(160),
	description: z.string().max(4000).nullable().optional(),
	unit: z.string().optional(),
	url: z.string().url(),
	teacher: z.string().optional(),
	language: z.enum(LANGUAGE_CODES).default("hi"),
	sortOrder: z.number().int().default(0),
	active: z.boolean().default(true)
});

const bannerSchema = z.object({
	id: z.string().optional(),
	title: z.string().min(2).max(140),
	description: z.string().min(2).max(500),
	category: z.string().min(1).max(60),
	image: z.string().max(400).nullable().optional(),
	detailContent: z.string().max(4000).nullable().optional(),
	detailImage: z.string().max(400).nullable().optional(),
	buttonText: z.string().max(80).nullable().optional(),
	buttonUrl: z.string().max(400).nullable().optional(),
	startDate: z.string().max(40).nullable().optional(),
	endDate: z.string().max(40).nullable().optional(),
	priority: z.number().int().default(0),
	active: z.boolean().default(true)
});

const contributorSchema = z.object({
	id: z.string().optional(),
	name: z.string().min(2).max(100),
	info: z.string().optional(),
	profileUrl: z.string().url().optional(),
	sortOrder: z.number().int().default(0),
	active: z.boolean().default(true)
});

export const listPrograms = asyncHandler(async (_req, res) => res.json({ programs: await adminAcademicService.listPrograms() }));
export const saveProgram = asyncHandler(async (req, res) => res.json(await adminAcademicService.saveProgram(req.user!.id, programSchema.parse(req.body))));
export const listSubjects = asyncHandler(async (req, res) => {
	const programId = typeof req.query.programId === "string" ? req.query.programId : undefined;
	res.json({ subjects: await adminAcademicService.listSubjects(programId) });
});
export const saveSubject = asyncHandler(async (req, res) => res.json(await adminAcademicService.saveSubject(req.user!.id, subjectSchema.parse(req.body))));
export const listMaterials = asyncHandler(async (req, res) => {
	const subjectId = typeof req.query.subjectId === "string" ? req.query.subjectId : undefined;
	res.json({ materials: await adminAcademicService.listMaterials(subjectId) });
});
export const saveMaterial = asyncHandler(async (req, res) => res.json(await adminAcademicService.saveStudyMaterial(req.user!.id, materialSchema.parse(req.body))));
export const listPapers = asyncHandler(async (req, res) => {
	const subjectId = typeof req.query.subjectId === "string" ? req.query.subjectId : undefined;
	res.json({ papers: await adminAcademicService.listPapers(subjectId) });
});
export const savePaper = asyncHandler(async (req, res) => res.json(await adminAcademicService.savePaper(req.user!.id, paperSchema.parse(req.body))));
export const saveQuestion = asyncHandler(async (req, res) => res.json(await questionEditorService.saveCanonicalQuestion(req.user!.id, questionSchema.parse(req.body))));
export const deleteQuestion = asyncHandler(async (req, res) => res.json(await questionEditorService.deleteQuestion(req.user!.id, String(req.params.id))));
export const listLectures = asyncHandler(async (req, res) => {
	const subjectId = typeof req.query.subjectId === "string" ? req.query.subjectId : undefined;
	res.json({ lectures: await adminAcademicService.listLectures(subjectId) });
});
export const fetchLectureMeta = asyncHandler(async (req, res) => {
	const url = typeof req.query.url === "string" ? req.query.url : "";
	res.json(await adminAcademicService.fetchYoutubeMeta(url));
});
export const saveLecture = asyncHandler(async (req, res) => res.json(await adminAcademicService.saveLecture(req.user!.id, lectureSchema.parse(req.body))));
export const deleteLecture = asyncHandler(async (req, res) => res.json(await adminAcademicService.deleteLecture(req.user!.id, String(req.params.id))));
export const listBanners = asyncHandler(async (_req, res) => res.json({ banners: await adminAcademicService.listBanners() }));
export const saveBanner = asyncHandler(async (req, res) => res.json(await adminAcademicService.saveBanner(req.user!.id, bannerSchema.parse(req.body))));
export const deleteBanner = asyncHandler(async (req, res) => res.json(await adminAcademicService.deleteBanner(req.user!.id, String(req.params.id))));
export const syncQBankSubject = asyncHandler(async (req, res) => {
	const { qbankDbSyncService } = await import("../../catalog/qbank-db-sync.service.js");
	const subjectCode = String(req.params.subjectCode);
	res.json(await qbankDbSyncService.syncSubject(subjectCode));
});

export const syncAllQBankSubjects = asyncHandler(async (_req, res) => {
	const { qbankDbSyncService } = await import("../../catalog/qbank-db-sync.service.js");
	const results = await qbankDbSyncService.syncAllAvailableSubjects();
	res.json({ results });
});

export const checkQBankSimilarity = asyncHandler(async (req, res) => {
	const { qbankEditorService } = await import("../../catalog/qbank-editor.service.js");
	const subjectCode = String(req.params.subjectCode);
	const q = typeof req.query.q === "string" ? req.query.q : "";
	res.json({ matches: qbankEditorService.checkSimilarity(subjectCode, q) });
});

export const saveQBankEntry = asyncHandler(async (req, res) => {
	const { qbankEditorService } = await import("../../catalog/qbank-editor.service.js");
	const subjectCode = String(req.params.subjectCode);
	res.json(await qbankEditorService.saveEntry(subjectCode, req.body));
});

export const deleteQBankEntry = asyncHandler(async (req, res) => {
	const { qbankEditorService } = await import("../../catalog/qbank-editor.service.js");
	const subjectCode = String(req.params.subjectCode);
	const questionCode = String(req.params.questionCode);
	res.json(await qbankEditorService.deleteEntry(subjectCode, questionCode));
});

export const getQBankAiStatus = asyncHandler(async (_req, res) => {
	const { geminiService } = await import("./gemini.service.js");
	res.json(geminiService.getStatus());
});

export const testQBankAi = asyncHandler(async (_req, res) => {
	const { geminiService } = await import("./gemini.service.js");
	res.json(await geminiService.testConnection());
});

export const getQBankOverview = asyncHandler(async (_req, res) => {
	const fs = await import("node:fs");
	const path = await import("node:path");
	const { resolveQBankRoot, loadQBankCached } = await import("../../catalog/qbank-content.repository.js");
	const root = resolveQBankRoot();
	if (!root) {
		return res.json({ subjects: [] });
	}

	const countJson = (dir: string) => {
		if (!fs.existsSync(dir)) return 0;
		return fs.readdirSync(dir).filter((f) => f.endsWith(".json")).length;
	};

	const subjects: Array<{
		programCode: string;
		subjectCode: string;
		hasConcepts: boolean;
		papersCount: number;
		conceptsCount: number;
		questionsCount: number;
		hiAnswersCount: number;
		enAnswersCount: number;
	}> = [];

	for (const prog of fs.readdirSync(root, { withFileTypes: true })) {
		if (!prog.isDirectory()) continue;
		const progDir = path.join(root, prog.name);
		for (const subj of fs.readdirSync(progDir, { withFileTypes: true })) {
			if (!subj.isDirectory()) continue;
			const subjDir = path.join(progDir, subj.name);
			if (!fs.existsSync(path.join(subjDir, "metadata.json"))) {
				continue;
			}
			const hasConcepts = fs.existsSync(path.join(subjDir, "concepts.json"));
			const { metadata, concepts } = loadQBankCached(subjDir, "en");
			subjects.push({
				programCode: prog.name,
				subjectCode: subj.name,
				hasConcepts,
				papersCount: metadata.papers.length,
				conceptsCount: concepts ? Object.keys(concepts.concepts).length : 0,
				questionsCount: Object.keys(metadata.questions).length,
				hiAnswersCount: countJson(path.join(subjDir, "answers", "hi")),
				enAnswersCount: countJson(path.join(subjDir, "answers", "en"))
			});
		}
	}

	subjects.sort((a, b) => a.subjectCode.localeCompare(b.subjectCode));
	res.json({ subjects });
});

export const getStudioSubjectState = asyncHandler(async (req, res) => {
	const subjectCode = String(req.params.subjectCode);
	const [{ answerStudioService }, { conceptsManagerService }] = await Promise.all([
		import("./answer-studio.service.js"),
		import("./concepts-manager.service.js")
	]);
	const state = answerStudioService.getSubjectStudioState(subjectCode);
	const derived = await conceptsManagerService.deriveStructureFromResources(subjectCode);
	res.json({
		...state,
		blocks: { ...(state.blocks ?? {}), ...derived.blocks },
		units: { ...(state.units ?? {}), ...derived.units }
	});
});

export const getStudioConceptDetail = asyncHandler(async (req, res) => {
	const { answerStudioService } = await import("./answer-studio.service.js");
	res.json(answerStudioService.getConceptDetail(String(req.params.subjectCode), String(req.params.conceptId)));
});

export const generateStudioHinglish = asyncHandler(async (req, res) => {
	const { answerStudioService } = await import("./answer-studio.service.js");
	const targetKey = typeof req.body?.targetKey === "string" ? req.body.targetKey : "common";
	res.json(await answerStudioService.generateConceptHinglish(String(req.params.subjectCode), String(req.params.conceptId), targetKey));
});

export const saveStudioDraft = asyncHandler(async (req, res) => {
	const { answerStudioService } = await import("./answer-studio.service.js");
	res.json(answerStudioService.saveConceptDraft(String(req.params.subjectCode), String(req.params.conceptId), req.body));
});

export const approveStudioConcept = asyncHandler(async (req, res) => {
	const { answerStudioService } = await import("./answer-studio.service.js");
	res.json(answerStudioService.approveConcept(String(req.params.subjectCode), String(req.params.conceptId)));
});

export const translateStudioEnglish = asyncHandler(async (req, res) => {
	const { answerStudioService } = await import("./answer-studio.service.js");
	res.json(await answerStudioService.translateConceptToEnglish(String(req.params.subjectCode), String(req.params.conceptId)));
});

export const saveStudioEnglish = asyncHandler(async (req, res) => {
	const { answerStudioService } = await import("./answer-studio.service.js");
	res.json(answerStudioService.saveEnglishTexts(String(req.params.subjectCode), String(req.params.conceptId), req.body?.texts ?? {}));
});

export const deleteStudioConceptAnswer = asyncHandler(async (req, res) => {
	const { answerStudioService } = await import("./answer-studio.service.js");
	res.json(answerStudioService.deleteConceptAnswer(String(req.params.subjectCode), String(req.params.conceptId)));
});

export const getStudioPreview = asyncHandler(async (req, res) => {
	const { answerStudioService } = await import("./answer-studio.service.js");
	const qCode = typeof req.query.q === "string" ? req.query.q : "";
	const lang = req.query.lang === "hi" ? "hi" : "en";
	res.json({
		sections: answerStudioService.getPreviewSections(String(req.params.subjectCode), String(req.params.conceptId), qCode, lang)
	});
});

export const startStudioBatch = asyncHandler(async (req, res) => {
	const { answerStudioService } = await import("./answer-studio.service.js");
	const kind = req.body?.kind === "translate" ? "translate" : "hinglish";
	const subjectCode = String(req.params.subjectCode);
	const job = kind === "translate" ? answerStudioService.startBatchTranslate(subjectCode) : answerStudioService.startBatchHinglish(subjectCode);
	res.json(job);
});

export const getStudioBatchStatus = asyncHandler(async (req, res) => {
	const { answerStudioService } = await import("./answer-studio.service.js");
	res.json(answerStudioService.getBatchStatus(String(req.params.subjectCode)));
});

export const stopStudioBatch = asyncHandler(async (req, res) => {
	const { answerStudioService } = await import("./answer-studio.service.js");
	res.json(answerStudioService.stopBatch(String(req.params.subjectCode)));
});

export const getConceptsWorkspace = asyncHandler(async (req, res) => {
	const { conceptsManagerService } = await import("./concepts-manager.service.js");
	res.json(conceptsManagerService.getWorkspace(String(req.params.subjectCode)));
});

export const initSubjectConcepts = asyncHandler(async (req, res) => {
	const { conceptsManagerService } = await import("./concepts-manager.service.js");
	res.json(await conceptsManagerService.initConcepts(String(req.params.subjectCode)));
});

export const linkSubjectConceptQuestion = asyncHandler(async (req, res) => {
	const { conceptsManagerService } = await import("./concepts-manager.service.js");
	res.json(conceptsManagerService.linkQuestion(String(req.params.subjectCode), req.body));
});

export const unlinkSubjectConceptQuestion = asyncHandler(async (req, res) => {
	const { conceptsManagerService } = await import("./concepts-manager.service.js");
	res.json(
		conceptsManagerService.unlinkQuestion(
			String(req.params.subjectCode),
			String(req.body?.conceptId ?? ""),
			String(req.body?.questionCode ?? "")
		)
	);
});

export const applySubjectConceptBasket = asyncHandler(async (req, res) => {
	const { conceptsManagerService } = await import("./concepts-manager.service.js");
	res.json(await conceptsManagerService.applyBasket(String(req.params.subjectCode), req.body));
});

export const updateSubjectConceptStructure = asyncHandler(async (req, res) => {
	const { conceptsManagerService } = await import("./concepts-manager.service.js");
	res.json(conceptsManagerService.updateStructure(String(req.params.subjectCode), req.body));
});

export const aiSuggestSubjectConcepts = asyncHandler(async (req, res) => {
	const { conceptsAiService } = await import("./concepts-ai.service.js");
	res.json(await conceptsAiService.suggestGrouping(String(req.params.subjectCode), req.body ?? {}));
});

export const startAiSuggestConceptsJob = asyncHandler(async (req, res) => {
	const { conceptsAiService } = await import("./concepts-ai.service.js");
	res.json(conceptsAiService.startGroupingJob(String(req.params.subjectCode), req.body ?? {}));
});

export const getAiSuggestConceptsStatus = asyncHandler(async (req, res) => {
	const { conceptsAiService } = await import("./concepts-ai.service.js");
	res.json(conceptsAiService.getJobStatus(String(req.params.subjectCode)));
});

export const stopAiSuggestConceptsJob = asyncHandler(async (req, res) => {
	const { conceptsAiService } = await import("./concepts-ai.service.js");
	res.json(conceptsAiService.stopJob(String(req.params.subjectCode)));
});

export const clearAiSuggestConceptsCache = asyncHandler(async (req, res) => {
	const { conceptsAiService } = await import("./concepts-ai.service.js");
	res.json(conceptsAiService.clearCache(String(req.params.subjectCode)));
});
