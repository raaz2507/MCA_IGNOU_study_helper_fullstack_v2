import { and, asc, count, eq } from "drizzle-orm";
import { db } from "../../config/db.js";
import { lectures, papers, programs, semesters, studyMaterials, subjects } from "../../infrastructure/database/schema.js";

export class CatalogRepository {
	async listPrograms(onlyActive = true) {
		if (onlyActive) {
			return db.select().from(programs).where(eq(programs.active, true)).orderBy(asc(programs.code));
		}
		return db.select().from(programs).orderBy(asc(programs.code));
	}

	async listSemesters(programId: string, onlyPublished = true) {
		const conditions = [eq(semesters.programId, programId)];
		if (onlyPublished) conditions.push(eq(semesters.status, "PUBLISHED"));
		return db.select().from(semesters).where(and(...conditions)).orderBy(asc(semesters.number));
	}

	async listSubjects(filters: { programId?: string; semester?: number; onlyPublished?: boolean }) {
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
		return subject ?? null;
	}

	async getSubjectResourceCounts() {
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
