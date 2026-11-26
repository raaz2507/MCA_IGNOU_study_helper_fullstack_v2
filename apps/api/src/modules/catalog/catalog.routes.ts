import { Router } from "express";
import { optionalAuth } from "../auth/auth.middleware.js";
import {
	getSubjectHtmlPapers,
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
catalogRouter.get("/html-paper", optionalAuth, streamHtmlPaper);
