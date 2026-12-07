import { and, asc, count, eq, ne } from "drizzle-orm";
import { db } from "../../config/db.js";
import { liveResourceIndex } from "../../core/live-resource-index.js";
import { hasQBankConceptsForSubject } from "./qbank-content.repository.js";
import { lectures, papers, programs, semesters, studyMaterials, subjects } from "../../infrastructure/database/schema.js";

export class CatalogRepository {
	async listPrograms(onlyVisible = true) {
		const dbPrograms = await db.select().from(programs).orderBy(asc(programs.code));
		if (liveResourceIndex.isLocalMode()) {
			const livePrograms = await liveResourceIndex.listPrograms();
			const dbById = new Map(dbPrograms.map((p) => [p.id, p]));
			const dbByCode = new Map(dbPrograms.map((p) => [p.code.toLowerCase(), p]));
			const now = new Date().toISOString();

			const merged = livePrograms.map((lp) => {
				const existing = dbById.get(lp.id) ?? dbByCode.get(lp.code.toLowerCase());
				return {
					id: existing?.id ?? lp.id,
					code: existing?.code ?? lp.code,
					title: existing?.title ?? lp.title,
					totalSemesters: Math.max(existing?.totalSemesters ?? 0, lp.totalSemesters),
					folderName: lp.folderName,
					programGuidePath: lp.programGuidePath,
					active: existing?.active ?? true,
					visibility: existing?.visibility ?? ("ACTIVE" as const),
					createdAt: existing?.createdAt ?? now,
					updatedAt: existing?.updatedAt ?? now
				};
			});

			for (const p of dbPrograms) {
				if (!merged.some((m) => m.id === p.id)) {
					merged.push({ ...p, programGuidePath: null });
				}
			}

			const visible = onlyVisible ? merged.filter((p) => p.visibility !== "HIDDEN") : merged;
			return visible.sort((a, b) => a.code.localeCompare(b.code));
		}

		if (onlyVisible) {
			return db.select().from(programs).where(ne(programs.visibility, "HIDDEN")).orderBy(asc(programs.code));
		}
		return dbPrograms;
	}

	async listSemesters(programId: string, onlyPublished = true) {
		const conditions = [eq(semesters.programId, programId)];
		if (onlyPublished) conditions.push(eq(semesters.status, "PUBLISHED"));
		const dbSemesters = await db.select().from(semesters).where(and(...conditions)).orderBy(asc(semesters.number));

		if (liveResourceIndex.isLocalMode()) {
			const allDbSemesters = await db.select().from(semesters).where(eq(semesters.programId, programId));
			const dbByNum = new Map(allDbSemesters.map((s) => [s.number, s]));
			const liveNums = await liveResourceIndex.listSemesters(programId);
			const now = new Date().toISOString();
			const merged = liveNums
				.map((num) => {
					const existing = dbByNum.get(num);
					if (existing) {
						if (onlyPublished && existing.status !== "PUBLISHED") return null;
						return existing;
					}
					return {
						id: `sem-${programId}-${num}`,
						programId,
						number: num,
						title: `Semester ${num}`,
						active: true,
						status: "PUBLISHED" as const,
						createdAt: now,
						updatedAt: now
					};
				})
				.filter((s): s is NonNullable<typeof s> => s !== null);

			for (const s of dbSemesters) {
				if (!merged.some((m) => m.number === s.number)) {
					merged.push(s);
				}
			}
			return merged.sort((a, b) => a.number - b.number);
		}

		return dbSemesters;
	}

	async listSubjects(filters: { programId?: string; semester?: number; onlyPublished?: boolean }) {
		if (liveResourceIndex.isLocalMode()) {
			const [dbSubjects, dbPrograms, liveSubjects] = await Promise.all([
				db.select().from(subjects).orderBy(asc(subjects.semester), asc(subjects.code)),
				db.select().from(programs),
				liveResourceIndex.listSubjects({ programId: filters.programId, semester: filters.semester })
			]);
			const dbById = new Map(dbSubjects.map((s) => [s.id, s]));
			const dbProgByCode = new Map(dbPrograms.map((p) => [p.code.toLowerCase(), p]));
			const now = new Date().toISOString();

			const merged = liveSubjects
				.map((ls) => {
					const existing = dbById.get(ls.id);
					const dbProg = dbProgByCode.get(ls.programCode.toLowerCase());
					const resolvedProgramId = existing?.programId ?? dbProg?.id ?? ls.programId;
					if (filters.programId && resolvedProgramId !== filters.programId) return null;
					const status = existing?.status ?? ("PUBLISHED" as const);
					if (filters.onlyPublished && status !== "PUBLISHED") return null;
					return {
						id: existing?.id ?? ls.id,
						programId: resolvedProgramId,
						code: existing?.code ?? ls.code,
						title: existing?.title ?? ls.title,
						semester: existing?.semester ?? ls.semester,
						type: existing?.type ?? ls.type,
						folderPath: ls.folderPath,
						questionBankEnabled: hasQBankConceptsForSubject(existing?.code ?? ls.code),
						status,
						createdAt: existing?.createdAt ?? now,
						updatedAt: existing?.updatedAt ?? now
					};
				})
				.filter((s): s is NonNullable<typeof s> => s !== null);

			return merged.sort((a, b) => a.semester - b.semester || a.code.localeCompare(b.code));
		}

		const conditions = [];
		if (filters.programId) conditions.push(eq(subjects.programId, filters.programId));
		if (filters.semester !== undefined) conditions.push(eq(subjects.semester, filters.semester));
		if (filters.onlyPublished) conditions.push(eq(subjects.status, "PUBLISHED"));

		if (conditions.length === 0) {
			return db.select().from(subjects).orderBy(asc(subjects.semester), asc(subjects.code));
		}
		return db.select().from(subjects).where(and(...conditions)).orderBy(asc(subjects.semester), asc(subjects.code));
	}

	async findSubjectById(subjectId: string) {
		const [subject] = await db.select().from(subjects).where(eq(subjects.id, subjectId)).limit(1);
		if (subject) return subject;
		if (liveResourceIndex.isLocalMode()) {
			const ls = await liveResourceIndex.findSubjectById(subjectId);
			if (ls) {
				const now = new Date().toISOString();
				return {
					id: ls.id,
					programId: ls.programId,
					code: ls.code,
					title: ls.title,
					semester: ls.semester,
					type: ls.type,
					folderPath: ls.folderPath,
					questionBankEnabled: hasQBankConceptsForSubject(ls.code),
					status: "PUBLISHED" as const,
					createdAt: now,
					updatedAt: now
				};
			}
		}
		return null;
	}

	async getSubjectResourceCounts() {
		if (liveResourceIndex.isLocalMode()) {
			const [allSubjects, lecRows] = await Promise.all([
				this.listSubjects({ onlyPublished: false }),
				db.select({ subjectId: lectures.subjectId, total: count() }).from(lectures).groupBy(lectures.subjectId)
			]);
			const dbPrograms = await db.select({ id: programs.id, code: programs.code }).from(programs);
			const progCodeById = new Map(dbPrograms.map((p) => [p.id, p.code]));
			const livePrograms = await liveResourceIndex.listPrograms();
			for (const lp of livePrograms) {
				if (!progCodeById.has(lp.id)) progCodeById.set(lp.id, lp.code);
			}

			const materials = new Map<string, number>();
			const blocks = new Map<string, number>();
			const paperCounts = new Map<string, number>();
			const paperSessions = new Map<string, string[]>();

			for (const s of allSubjects) {
				const progCode = progCodeById.get(s.programId) ?? s.folderPath.split("/")[0] ?? "";
				if (!progCode) continue;
				const bucket = await liveResourceIndex.getSubjectResources(progCode, s.code);
				if (!bucket) continue;
				materials.set(s.id, bucket.materials.filter((m) => !m.isBlockBundle).length);
				blocks.set(s.id, bucket.blockNames.size);
				paperCounts.set(s.id, bucket.papers.length);
				paperSessions.set(s.id, Array.from(bucket.paperSessions).sort());
			}

			return {
				materials,
				blocks,
				papers: paperCounts,
				paperSessions,
				lectures: new Map(lecRows.map((r) => [r.subjectId, r.total]))
			};
		}

		const [matRows, paperRows, lecRows] = await Promise.all([
			db.select({ subjectId: studyMaterials.subjectId, groupName: studyMaterials.groupName }).from(studyMaterials),
			db.select({ subjectId: papers.subjectId, session: papers.session }).from(papers),
			db.select({ subjectId: lectures.subjectId, total: count() }).from(lectures).groupBy(lectures.subjectId)
		]);

		const materials = new Map<string, number>();
		const blocksMap = new Map<string, Set<string>>();
		for (const r of matRows) {
			materials.set(r.subjectId, (materials.get(r.subjectId) ?? 0) + 1);
			if (!blocksMap.has(r.subjectId)) blocksMap.set(r.subjectId, new Set());
			blocksMap.get(r.subjectId)!.add(r.groupName);
		}

		const paperCounts = new Map<string, number>();
		const paperSessions = new Map<string, Set<string>>();
		for (const r of paperRows) {
			paperCounts.set(r.subjectId, (paperCounts.get(r.subjectId) ?? 0) + 1);
			if (!paperSessions.has(r.subjectId)) paperSessions.set(r.subjectId, new Set());
			if (r.session && r.session !== "General") paperSessions.get(r.subjectId)!.add(r.session);
		}

		return {
			materials,
			blocks: new Map(Array.from(blocksMap.entries()).map(([k, v]) => [k, v.size])),
			papers: paperCounts,
			paperSessions: new Map(Array.from(paperSessions.entries()).map(([k, v]) => [k, Array.from(v).sort()])),
			lectures: new Map(lecRows.map((r) => [r.subjectId, r.total]))
		};
	}
}

export const catalogRepository = new CatalogRepository();
