import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "../../../config/db.js";
import {
	banners,
	contributors,
	lectures,
	materialVariants,
	papers,
	paperVariants,
	programs,
	studyMaterials,
	subjects
} from "../../../infrastructure/database/schema.js";
import { recordAuditLog } from "../shared/audit.helper.js";

export class AdminAcademicService {
	async saveProgram(actorId: string, data: { id?: string; code: string; title: string; totalSemesters: number; folderName: string; active: boolean }) {
		const id = data.id || crypto.randomUUID();
		const now = new Date().toISOString();
		const [existing] = await db.select().from(programs).where(eq(programs.id, id)).limit(1);
		if (existing) {
			await db.update(programs).set({ ...data, updatedAt: now }).where(eq(programs.id, id));
		} else {
			await db.insert(programs).values({ ...data, id, createdAt: now, updatedAt: now });
		}
		await recordAuditLog(actorId, existing ? "PROGRAM_UPDATED" : "PROGRAM_CREATED", "Program", id);
		return { id };
	}

	async saveSubject(actorId: string, data: { id?: string; programId: string; code: string; title: string; semester: number; type: string; folderPath: string; questionBankEnabled: boolean; status: string }) {
		const id = data.id || crypto.randomUUID();
		const now = new Date().toISOString();
		const [existing] = await db.select().from(subjects).where(eq(subjects.id, id)).limit(1);
		if (existing) {
			await db.update(subjects).set({ ...data, updatedAt: now }).where(eq(subjects.id, id));
		} else {
			await db.insert(subjects).values({ ...data, id, createdAt: now, updatedAt: now });
		}
		await recordAuditLog(actorId, existing ? "SUBJECT_UPDATED" : "SUBJECT_CREATED", "Subject", id);
		return { id };
	}

	async saveStudyMaterial(
		actorId: string,
		data: { id?: string; subjectId: string; groupName: string; title: string; status: string; variants: Array<{ language: string; filePath: string; checksum?: string }> }
	) {
		const id = data.id || crypto.randomUUID();
		const now = new Date().toISOString();
		const [existing] = await db.select().from(studyMaterials).where(eq(studyMaterials.id, id)).limit(1);
		if (existing) {
			await db.update(studyMaterials).set({ subjectId: data.subjectId, groupName: data.groupName, title: data.title, status: data.status, updatedAt: now }).where(eq(studyMaterials.id, id));
			await db.delete(materialVariants).where(eq(materialVariants.materialId, id));
		} else {
			await db.insert(studyMaterials).values({ id, subjectId: data.subjectId, groupName: data.groupName, title: data.title, status: data.status, createdAt: now, updatedAt: now });
		}
		for (const v of data.variants) {
			await db.insert(materialVariants).values({
				id: crypto.randomUUID(),
				materialId: id,
				language: v.language,
				filePath: v.filePath,
				checksum: v.checksum ?? null
			});
		}
		await recordAuditLog(actorId, existing ? "MATERIAL_UPDATED" : "MATERIAL_CREATED", "StudyMaterial", id);
		return { id };
	}

	async savePaper(
		actorId: string,
		data: { id?: string; subjectId: string; title: string; session: string; status: string; variants: Array<{ language: string; filePath: string }> }
	) {
		const id = data.id || crypto.randomUUID();
		const now = new Date().toISOString();
		const [existing] = await db.select().from(papers).where(eq(papers.id, id)).limit(1);
		if (existing) {
			await db.update(papers).set({ subjectId: data.subjectId, title: data.title, session: data.session, status: data.status, updatedAt: now }).where(eq(papers.id, id));
			await db.delete(paperVariants).where(eq(paperVariants.paperId, id));
		} else {
			await db.insert(papers).values({ id, subjectId: data.subjectId, title: data.title, session: data.session, status: data.status, createdAt: now, updatedAt: now });
		}
		for (const v of data.variants) {
			await db.insert(paperVariants).values({ id: crypto.randomUUID(), paperId: id, language: v.language, filePath: v.filePath });
		}
		await recordAuditLog(actorId, existing ? "PAPER_UPDATED" : "PAPER_CREATED", "Paper", id);
		return { id };
	}

	async saveLecture(actorId: string, data: { id?: string; subjectId: string; title: string; unit?: string; url: string; teacher?: string; language: string; sortOrder: number; active: boolean }) {
		const id = data.id || crypto.randomUUID();
		const now = new Date().toISOString();
		const [existing] = await db.select().from(lectures).where(eq(lectures.id, id)).limit(1);
		if (existing) {
			await db.update(lectures).set({ ...data, updatedAt: now }).where(eq(lectures.id, id));
		} else {
			await db.insert(lectures).values({ ...data, id, createdAt: now, updatedAt: now });
		}
		await recordAuditLog(actorId, existing ? "LECTURE_UPDATED" : "LECTURE_CREATED", "Lecture", id);
		return { id };
	}

	async saveBanner(actorId: string, data: { id?: string; title: string; description: string; category: string; priority: number; active: boolean }) {
		const id = data.id || crypto.randomUUID();
		const now = new Date().toISOString();
		const [existing] = await db.select().from(banners).where(eq(banners.id, id)).limit(1);
		if (existing) {
			await db.update(banners).set({ ...data, updatedAt: now }).where(eq(banners.id, id));
		} else {
			await db.insert(banners).values({ ...data, id, createdAt: now, updatedAt: now });
		}
		await recordAuditLog(actorId, existing ? "BANNER_UPDATED" : "BANNER_CREATED", "Banner", id);
		return { id };
	}

	async saveContributor(actorId: string, data: { id?: string; name: string; info?: string; profileUrl?: string; sortOrder: number; active: boolean }) {
		const id = data.id || crypto.randomUUID();
		const now = new Date().toISOString();
		const [existing] = await db.select().from(contributors).where(eq(contributors.id, id)).limit(1);
		if (existing) {
			await db.update(contributors).set({ ...data, updatedAt: now }).where(eq(contributors.id, id));
		} else {
			await db.insert(contributors).values({ ...data, id, createdAt: now, updatedAt: now });
		}
		await recordAuditLog(actorId, existing ? "CONTRIBUTOR_UPDATED" : "CONTRIBUTOR_CREATED", "Contributor", id);
		return { id };
	}
}

export const adminAcademicService = new AdminAcademicService();
