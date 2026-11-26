import { Router } from "express";
import { UserRole } from "@gyanpath/shared";
import { requireRoles } from "../../auth/auth.middleware.js";
import {
	deleteQuestion,
	saveBanner,
	saveContributor,
	saveLecture,
	saveMaterial,
	savePaper,
	saveProgram,
	saveQuestion,
	saveSubject
} from "./academic.controller.js";

export const adminAcademicRouter = Router();
adminAcademicRouter.use(...requireRoles(UserRole.ADMIN, UserRole.EDITOR));

adminAcademicRouter.post("/programs", saveProgram);
adminAcademicRouter.post("/subjects", saveSubject);
adminAcademicRouter.post("/materials", saveStudyMaterialHandler);
adminAcademicRouter.post("/papers", savePaper);
adminAcademicRouter.post("/questions", saveQuestion);
adminAcademicRouter.delete("/questions/:id", deleteQuestion);
adminAcademicRouter.post("/lectures", saveLecture);
adminAcademicRouter.post("/banners", saveBanner);
adminAcademicRouter.post("/contributors", saveContributor);

function saveStudyMaterialHandler(...args: Parameters<typeof saveMaterial>) {
	return saveMaterial(...args);
}
