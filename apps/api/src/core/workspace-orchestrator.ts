import { eq } from "drizzle-orm";
import { ErrorCode } from "@gyanpath/shared";
import { db } from "../config/db.js";
import { programs, subjects } from "../infrastructure/database/schema.js";
import { AppError } from "../shared/errors/app-error.js";
import { adminControlPlane } from "./admin-control-plane.js";
import { resourceLoader } from "./resource-loader.js";
import { userContextManager } from "./user-context.manager.js";

export class StudyWorkspaceOrchestrator {
	async getDashboardView(userId?: string | null) {
		const [userCtx, flags, activePrograms] = await Promise.all([
			userContextManager.getContext(userId),
			adminControlPlane.getFeatureFlags(),
			db.select().from(programs).where(eq(programs.active, true))
		]);

		const selectedProgram = activePrograms.find((p) => p.id === userCtx.selectedProgramId) ?? activePrograms[0] ?? null;
		const programSubjects = selectedProgram
			? await db.select().from(subjects).where(eq(subjects.programId, selectedProgram.id))
			: [];

		const showDrafts = adminControlPlane.canViewDrafts(userCtx.role);
		const visibleSubjects = showDrafts
			? programSubjects
			: programSubjects.filter((s) => s.status === "PUBLISHED");

		return {
			user: userCtx,
			flags,
			programs: activePrograms,
			selectedProgram,
			subjects: visibleSubjects
		};
	}

	async getSubjectWorkspace(subjectId: string, userId?: string | null) {
		const [userCtx, flags, [subject]] = await Promise.all([
			userContextManager.getContext(userId),
			adminControlPlane.getFeatureFlags(),
			db.select().from(subjects).where(eq(subjects.id, subjectId)).limit(1)
		]);

		if (!subject) {
			throw new AppError(404, ErrorCode.NOT_FOUND, "Subject not found");
		}

		const onlyPublished = !adminControlPlane.canViewDrafts(userCtx.role);
		if (onlyPublished && subject.status !== "PUBLISHED") {
			throw new AppError(403, ErrorCode.FORBIDDEN, "Subject is not published");
		}

		const [materials, subjectPapers] = await Promise.all([
			resourceLoader.loadStudyMaterialsBySubject(subject.id, onlyPublished),
			resourceLoader.loadPapersBySubject(subject.id, onlyPublished)
		]);

		return {
			user: userCtx,
			flags,
			subject,
			materials: materials.map((m) => ({
				id: m.id,
				title: m.title,
				groupName: m.groupName,
				preferredVariant: m.getVariant(userCtx.preferredLanguage),
				availableLanguages: m.listLanguages()
			})),
			papers: subjectPapers.map((p) => ({
				id: p.id,
				title: p.title,
				session: p.session,
				previewPath: p.previewPath,
				preferredVariant: p.resource.getVariant(userCtx.preferredLanguage),
				availableLanguages: p.resource.listLanguages()
			}))
		};
	}
}

export const studyWorkspaceOrchestrator = new StudyWorkspaceOrchestrator();
