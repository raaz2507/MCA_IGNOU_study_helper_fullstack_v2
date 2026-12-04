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
