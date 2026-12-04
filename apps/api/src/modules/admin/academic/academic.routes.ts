import { Router } from "express";
import { UserRole } from "@gyanpath/shared";
import { requireRoles } from "../../auth/auth.middleware.js";
import {
	checkQBankSimilarity,
	deleteBanner,
	deleteLecture,
	deleteQBankEntry,
	deleteQuestion,
	fetchLectureMeta,
	listBanners,
	listLectures,
	listMaterials,
	listPapers,
	listPrograms,
	listSubjects,
	saveBanner,
	saveLecture,
	saveMaterial,
	savePaper,
	saveProgram,
	saveQBankEntry,
	saveQuestion,
	saveSubject,
	syncAllQBankSubjects,
	syncQBankSubject
} from "./academic.controller.js";

export const adminAcademicRouter = Router();
adminAcademicRouter.use(...requireRoles(UserRole.ADMIN, UserRole.EDITOR));

adminAcademicRouter.get("/programs", listPrograms);
adminAcademicRouter.post("/programs", saveProgram);
adminAcademicRouter.get("/subjects", listSubjects);
adminAcademicRouter.post("/subjects", saveSubject);
adminAcademicRouter.get("/materials", listMaterials);
adminAcademicRouter.post("/materials", saveStudyMaterialHandler);
adminAcademicRouter.get("/papers", listPapers);
adminAcademicRouter.post("/papers", savePaper);
adminAcademicRouter.post("/questions", saveQuestion);
adminAcademicRouter.delete("/questions/:id", deleteQuestion);
adminAcademicRouter.post("/qbank-sync-all", syncAllQBankSubjects);
adminAcademicRouter.post("/qbank-sync/:subjectCode", syncQBankSubject);
adminAcademicRouter.get("/qbank/:subjectCode/similarity", checkQBankSimilarity);
adminAcademicRouter.post("/qbank/:subjectCode/entry", saveQBankEntry);
adminAcademicRouter.delete("/qbank/:subjectCode/entry/:questionCode", deleteQBankEntry);
adminAcademicRouter.get("/lectures", listLectures);
adminAcademicRouter.get("/lectures/fetch-meta", fetchLectureMeta);
adminAcademicRouter.post("/lectures", saveLecture);
adminAcademicRouter.delete("/lectures/:id", deleteLecture);
adminAcademicRouter.get("/banners", listBanners);
adminAcademicRouter.post("/banners", saveBanner);
adminAcademicRouter.delete("/banners/:id", deleteBanner);

function saveStudyMaterialHandler(...args: Parameters<typeof saveMaterial>) {
	return saveMaterial(...args);
}
