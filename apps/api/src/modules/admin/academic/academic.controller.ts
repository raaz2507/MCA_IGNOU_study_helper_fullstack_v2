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
	description: z.string().min(2).max(400),
	category: z.string().min(1).max(60),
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

export const saveProgram = asyncHandler(async (req, res) => res.json(await adminAcademicService.saveProgram(req.user!.id, programSchema.parse(req.body))));
export const saveSubject = asyncHandler(async (req, res) => res.json(await adminAcademicService.saveSubject(req.user!.id, subjectSchema.parse(req.body))));
export const saveMaterial = asyncHandler(async (req, res) => res.json(await adminAcademicService.saveStudyMaterial(req.user!.id, materialSchema.parse(req.body))));
export const savePaper = asyncHandler(async (req, res) => res.json(await adminAcademicService.savePaper(req.user!.id, paperSchema.parse(req.body))));
export const saveQuestion = asyncHandler(async (req, res) => res.json(await questionEditorService.saveCanonicalQuestion(req.user!.id, questionSchema.parse(req.body))));
export const deleteQuestion = asyncHandler(async (req, res) => res.json(await questionEditorService.deleteQuestion(req.user!.id, String(req.params.id))));
export const saveLecture = asyncHandler(async (req, res) => res.json(await adminAcademicService.saveLecture(req.user!.id, lectureSchema.parse(req.body))));
export const saveBanner = asyncHandler(async (req, res) => res.json(await adminAcademicService.saveBanner(req.user!.id, bannerSchema.parse(req.body))));
export const saveContributor = asyncHandler(async (req, res) => res.json(await adminAcademicService.saveContributor(req.user!.id, contributorSchema.parse(req.body))));
