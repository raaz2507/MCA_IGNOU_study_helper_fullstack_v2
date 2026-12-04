import crypto from "node:crypto";
import { asc, desc, eq } from "drizzle-orm";
import { db } from "../../../config/db.js";
import { resourceLoader } from "../../../core/resource-loader.js";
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
import { catalogRepository } from "../../catalog/catalog.repository.js";
import { recordAuditLog } from "../shared/audit.helper.js";

export class AdminAcademicService {
	async listPrograms() {
		return catalogRepository.listPrograms(false);
	}

	async listSubjects(programId?: string) {
		return catalogRepository.listSubjects({ programId, onlyPublished: false });
	}

	async saveProgram(
		actorId: string,
		data: {
			id?: string;
			code: string;
			title: string;
			totalSemesters: number;
			folderName: string;
			visibility?: "ACTIVE" | "COMING_SOON" | "HIDDEN";
			active?: boolean;
		}
	) {
		const id = data.id || crypto.randomUUID();
		const now = new Date().toISOString();
		const visibility = data.visibility ?? (data.active === false ? "HIDDEN" : "ACTIVE");
		const payload = {
			code: data.code,
			title: data.title,
			totalSemesters: data.totalSemesters,
			folderName: data.folderName,
			visibility,
			active: visibility === "ACTIVE"
		};
		const [existing] = await db.select().from(programs).where(eq(programs.id, id)).limit(1);
		if (existing) {
			await db.update(programs).set({ ...payload, updatedAt: now }).where(eq(programs.id, id));
		} else {
			await db.insert(programs).values({ ...payload, id, createdAt: now, updatedAt: now });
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

	async listMaterials(subjectId?: string) {
		const targetSubjects = subjectId
			? [{ id: subjectId }]
			: await catalogRepository.listSubjects({ onlyPublished: false });

		const results: Array<{
			id: string;
			subjectId: string;
			groupName: string;
			title: string;
			status: string;
			variants: Array<{ language: string; filePath: string }>;
		}> = [];

		for (const subj of targetSubjects) {
			const items = await resourceLoader.loadStudyMaterialsBySubject(subj.id, false);
			for (const m of items) {
				results.push({
					id: m.id,
					subjectId: subj.id,
					groupName: m.groupName ?? "Study Material",
					title: m.title,
					status: "PUBLISHED",
					variants: Object.values(m.variants)
						.filter((v): v is NonNullable<typeof v> => Boolean(v))
						.map((v) => ({ language: v.language, filePath: v.path }))
				});
			}
		}
		return results;
	}

	async listPapers(subjectId?: string) {
		const targetSubjects = subjectId
			? [{ id: subjectId }]
			: await catalogRepository.listSubjects({ onlyPublished: false });

		const results: Array<{
			id: string;
			subjectId: string;
			title: string;
			session: string;
			status: string;
			variants: Array<{ language: string; filePath: string }>;
		}> = [];

		for (const subj of targetSubjects) {
			const items = await resourceLoader.loadPapersBySubject(subj.id, false);
			for (const p of items) {
				results.push({
					id: p.id,
					subjectId: subj.id,
					title: p.title,
					session: p.session,
					status: "PUBLISHED",
					variants: Object.values(p.resource.variants)
						.filter((v): v is NonNullable<typeof v> => Boolean(v))
						.map((v) => ({ language: v.language, filePath: v.path }))
				});
			}
		}
		return results;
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

	async listLectures(subjectId?: string) {
		if (subjectId) {
			return db
				.select()
				.from(lectures)
				.where(eq(lectures.subjectId, subjectId))
				.orderBy(asc(lectures.sortOrder), asc(lectures.title));
		}
		return db.select().from(lectures).orderBy(asc(lectures.sortOrder), asc(lectures.title));
	}

	async fetchYoutubeMeta(rawUrl: string) {
		let parsed: URL;
		try {
			parsed = new URL(rawUrl.trim());
		} catch {
			throw new Error("Invalid video URL");
		}
		const host = parsed.hostname.toLowerCase();
		const isYoutube =
			host === "youtu.be" ||
			host === "youtube.com" ||
			host.endsWith(".youtube.com") ||
			host.endsWith(".youtube-nocookie.com");
		if (!isYoutube) {
			throw new Error("Please enter a valid YouTube video URL");
		}

		let title = "";
		let teacher = "";
		let description = "";

		try {
			const oembedRes = await fetch(
				`https://www.youtube.com/oembed?url=${encodeURIComponent(parsed.toString())}&format=json`,
				{ signal: AbortSignal.timeout(5000) }
			);
			if (oembedRes.ok) {
				const data = (await oembedRes.json()) as { title?: string; author_name?: string };
				title = data.title?.trim() || "";
				teacher = data.author_name?.trim() || "";
			}
		} catch {
			// Continue to page meta fallback
		}

		try {
			const pageRes = await fetch(parsed.toString(), {
				headers: { "User-Agent": "Mozilla/5.0", "Accept-Language": "en-US,en;q=0.9" },
				signal: AbortSignal.timeout(5000)
			});
			if (pageRes.ok) {
				const html = await pageRes.text();
				const shortMatch = html.match(/"shortDescription":"((?:\\.|[^"\\])*)"/);
				if (shortMatch?.[1]) {
					description = JSON.parse(`"${shortMatch[1]}"`) as string;
				} else {
					const metaMatch = html.match(/<meta\s+name="description"\s+content="([^"]*)"/i);
					if (metaMatch?.[1]) {
						description = metaMatch[1]
							.replace(/&amp;/g, "&")
							.replace(/&quot;/g, '"')
							.replace(/&#39;/g, "'")
							.replace(/&lt;/g, "<")
							.replace(/&gt;/g, ">");
					}
				}
				if (!title) {
					const titleMatch = html.match(/<meta\s+name="title"\s+content="([^"]*)"/i);
					if (titleMatch?.[1]) title = titleMatch[1];
				}
			}
		} catch {
			// Description is best-effort
		}

		if (!title && !teacher && !description) {
			throw new Error("Could not fetch metadata from this YouTube URL");
		}
		return { title, teacher, description };
	}

	async saveLecture(
		actorId: string,
		data: {
			id?: string;
			subjectId: string;
			title: string;
			description?: string | null;
			unit?: string;
			url: string;
			teacher?: string;
			language: string;
			sortOrder: number;
			active: boolean;
		}
	) {
		const id = data.id || crypto.randomUUID();
		const now = new Date().toISOString();
		const payload = {
			subjectId: data.subjectId,
			title: data.title,
			description: data.description?.trim() || null,
			unit: data.unit?.trim() || null,
			url: data.url,
			teacher: data.teacher?.trim() || null,
			language: data.language,
			sortOrder: data.sortOrder,
			active: data.active
		};
		const [existing] = await db.select().from(lectures).where(eq(lectures.id, id)).limit(1);
		if (existing) {
			await db.update(lectures).set({ ...payload, updatedAt: now }).where(eq(lectures.id, id));
		} else {
			await db.insert(lectures).values({ ...payload, id, createdAt: now, updatedAt: now });
		}
		await recordAuditLog(actorId, existing ? "LECTURE_UPDATED" : "LECTURE_CREATED", "Lecture", id);
		return { id };
	}

	async deleteLecture(actorId: string, id: string) {
		await db.delete(lectures).where(eq(lectures.id, id));
		await recordAuditLog(actorId, "LECTURE_DELETED", "Lecture", id);
		return { ok: true };
	}

	async listBanners() {
		return db.select().from(banners).orderBy(desc(banners.priority), desc(banners.updatedAt));
	}

	async saveBanner(
		actorId: string,
		data: {
			id?: string;
			title: string;
			description: string;
			category: string;
			image?: string | null;
			detailContent?: string | null;
			detailImage?: string | null;
			buttonText?: string | null;
			buttonUrl?: string | null;
			startDate?: string | null;
			endDate?: string | null;
			priority: number;
			active: boolean;
		}
	) {
		const id = data.id || crypto.randomUUID();
		const now = new Date().toISOString();
		const payload = {
			title: data.title,
			description: data.description,
			category: data.category,
			image: data.image?.trim() || null,
			detailContent: data.detailContent?.trim() || null,
			detailImage: data.detailImage?.trim() || null,
			buttonText: data.buttonText?.trim() || null,
			buttonUrl: data.buttonUrl?.trim() || null,
			startDate: data.startDate?.trim() || null,
			endDate: data.endDate?.trim() || null,
			priority: data.priority,
			active: data.active
		};
		const [existing] = await db.select().from(banners).where(eq(banners.id, id)).limit(1);
		if (existing) {
			await db.update(banners).set({ ...payload, updatedAt: now }).where(eq(banners.id, id));
		} else {
			await db.insert(banners).values({ ...payload, id, createdAt: now, updatedAt: now });
		}
		await recordAuditLog(actorId, existing ? "BANNER_UPDATED" : "BANNER_CREATED", "Banner", id);
		return { id };
	}

	async deleteBanner(actorId: string, id: string) {
		await db.delete(banners).where(eq(banners.id, id));
		await recordAuditLog(actorId, "BANNER_DELETED", "Banner", id);
		return { ok: true };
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
