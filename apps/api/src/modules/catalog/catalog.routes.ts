import { Router } from "express";
import { optionalAuth } from "../auth/auth.middleware.js";
import {
	getSubjectHtmlPapers,
	getSubjectQBank,
	getSubjectQBankAnswer,
	getSubjectResources,
	listPrograms,
	listSemesters,
	listSubjects,
	streamHtmlPaper
} from "./catalog.controller.js";

export const catalogRouter = Router();

catalogRouter.get("/programs", optionalAuth, listPrograms);
catalogRouter.get("/programs/:programId/semesters", optionalAuth, listSemesters);
catalogRouter.get("/subjects", optionalAuth, listSubjects);
catalogRouter.get("/subjects/:subjectId/resources", optionalAuth, getSubjectResources);
catalogRouter.get("/subjects/:subjectId/html-papers", optionalAuth, getSubjectHtmlPapers);
catalogRouter.get("/subjects/:subjectCode/qbank", optionalAuth, getSubjectQBank);
catalogRouter.get("/subjects/:subjectCode/qbank/answers/:conceptId", optionalAuth, getSubjectQBankAnswer);
catalogRouter.get("/html-paper", optionalAuth, streamHtmlPaper);
