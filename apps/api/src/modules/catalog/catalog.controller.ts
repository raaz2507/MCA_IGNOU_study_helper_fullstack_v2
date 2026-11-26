import { LanguageCode } from "@gyanpath/shared";
import { asyncHandler } from "../../shared/middleware/async-handler.js";
import { catalogRepository } from "./catalog.repository.js";
import { catalogService } from "./catalog.service.js";
import { htmlPaperService } from "./html-paper.service.js";

export const listPrograms = asyncHandler(async (req, res) => {
	const items = await catalogService.getPrograms(req.user?.role);
	res.json({ programs: items });
});

export const listSemesters = asyncHandler(async (req, res) => {
	const programId = String(req.params.programId);
	const items = await catalogService.getSemesters(programId, req.user?.role);
	res.json({ semesters: items });
});

export const listSubjects = asyncHandler(async (req, res) => {
	const programId = typeof req.query.programId === "string" ? req.query.programId : undefined;
	const semester = req.query.semester ? Number(req.query.semester) : undefined;
	const items = await catalogService.getSubjects({ programId, semester }, req.user?.role);
	res.json({ subjects: items });
});

export const getSubjectResources = asyncHandler(async (req, res) => {
	const subjectId = String(req.params.subjectId);
	const lang = (typeof req.query.lang === "string" ? req.query.lang : LanguageCode.EN) as LanguageCode;
	const data = await catalogService.getSubjectResources(subjectId, lang, req.user?.role);
	res.json(data);
});

export const getSubjectHtmlPapers = asyncHandler(async (req, res) => {
	const subjectId = String(req.params.subjectId);
	const subject = await catalogRepository.findSubjectById(subjectId);
	if (!subject) {
		res.json({ papers: [] });
		return;
	}
	const papers = await htmlPaperService.listBySubject(subject.code, subject.semester);
	res.json({ papers });
});

export const streamHtmlPaper = asyncHandler(async (req, res) => {
	const src = typeof req.query.src === "string" ? req.query.src : "";
	const html = await htmlPaperService.loadHtmlContent(src);
	res.setHeader("Content-Type", "text/html; charset=utf-8");
	res.send(html);
});
