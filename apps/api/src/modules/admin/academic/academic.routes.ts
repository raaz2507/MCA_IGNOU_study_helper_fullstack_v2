import { Router } from "express";
import { UserRole } from "@gyanpath/shared";
import { requireRoles } from "../../auth/auth.middleware.js";
import {
	approveStudioConcept,
	checkQBankSimilarity,
	deleteBanner,
	deleteLecture,
	deleteQBankEntry,
	deleteQuestion,
	deleteStudioConceptAnswer,
	fetchLectureMeta,
	generateStudioHinglish,
	getConceptsWorkspace,
	getQBankAiStatus,
	getQBankOverview,
	getStudioBatchStatus,
	getStudioConceptDetail,
	getStudioPreview,
	getStudioSubjectState,
	initSubjectConcepts,
	linkSubjectConceptQuestion,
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
	saveStudioDraft,
	saveStudioEnglish,
	saveSubject,
	startStudioBatch,
	stopStudioBatch,
	syncAllQBankSubjects,
	syncQBankSubject,
	testQBankAi,
	translateStudioEnglish,
	unlinkSubjectConceptQuestion,
	applySubjectConceptBasket,
	updateSubjectConceptStructure,
	aiSuggestSubjectConcepts,
	startAiSuggestConceptsJob,
	getAiSuggestConceptsStatus,
	stopAiSuggestConceptsJob,
	clearAiSuggestConceptsCache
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
adminAcademicRouter.get("/qbank/ai-status", getQBankAiStatus);
adminAcademicRouter.post("/qbank/ai-test", testQBankAi);
adminAcademicRouter.get("/qbank/overview", getQBankOverview);
adminAcademicRouter.get("/qbank/:subjectCode/studio", getStudioSubjectState);
adminAcademicRouter.get("/qbank/:subjectCode/studio/:conceptId", getStudioConceptDetail);
adminAcademicRouter.post("/qbank/:subjectCode/studio/:conceptId/generate-hi", generateStudioHinglish);
adminAcademicRouter.put("/qbank/:subjectCode/studio/:conceptId/draft", saveStudioDraft);
adminAcademicRouter.post("/qbank/:subjectCode/studio/:conceptId/approve", approveStudioConcept);
adminAcademicRouter.post("/qbank/:subjectCode/studio/:conceptId/translate-en", translateStudioEnglish);
adminAcademicRouter.put("/qbank/:subjectCode/studio/:conceptId/en", saveStudioEnglish);
adminAcademicRouter.delete("/qbank/:subjectCode/studio/:conceptId", deleteStudioConceptAnswer);
adminAcademicRouter.get("/qbank/:subjectCode/studio/:conceptId/preview", getStudioPreview);
adminAcademicRouter.post("/qbank/:subjectCode/studio-batch/start", startStudioBatch);
adminAcademicRouter.get("/qbank/:subjectCode/studio-batch/status", getStudioBatchStatus);
adminAcademicRouter.post("/qbank/:subjectCode/studio-batch/stop", stopStudioBatch);
adminAcademicRouter.get("/qbank/:subjectCode/concepts-workspace", getConceptsWorkspace);
adminAcademicRouter.post("/qbank/:subjectCode/concepts/init", initSubjectConcepts);
adminAcademicRouter.post("/qbank/:subjectCode/concepts/link", linkSubjectConceptQuestion);
adminAcademicRouter.post("/qbank/:subjectCode/concepts/unlink", unlinkSubjectConceptQuestion);
adminAcademicRouter.post("/qbank/:subjectCode/concepts/apply-basket", applySubjectConceptBasket);
adminAcademicRouter.put("/qbank/:subjectCode/concepts/structure", updateSubjectConceptStructure);
adminAcademicRouter.post("/qbank/:subjectCode/concepts/ai-suggest", aiSuggestSubjectConcepts);
adminAcademicRouter.post("/qbank/:subjectCode/concepts/ai-suggest/start", startAiSuggestConceptsJob);
adminAcademicRouter.get("/qbank/:subjectCode/concepts/ai-suggest/status", getAiSuggestConceptsStatus);
adminAcademicRouter.post("/qbank/:subjectCode/concepts/ai-suggest/stop", stopAiSuggestConceptsJob);
adminAcademicRouter.delete("/qbank/:subjectCode/concepts/ai-suggest/cache", clearAiSuggestConceptsCache);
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
