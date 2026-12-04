import { count, desc, eq } from "drizzle-orm";
import { db } from "../../../config/db.js";
import {
	analyticsVisits,
	appSettings,
	auditLogs,
	feedback,
	lectures,
	papers,
	programs,
	questionAppearances,
	questions,
	studyMaterials,
	subjects,
	users
} from "../../../infrastructure/database/schema.js";
import { recordAuditLog } from "../shared/audit.helper.js";

export class AdminSystemService {
	async getOverview() {
		const [
			[userCount],
			[programCount],
			[subjectCount],
			[materialCount],
			[paperCount],
			[questionCount],
			[visitCount],
			[feedbackCount]
		] = await Promise.all([
			db.select({ total: count() }).from(users),
			db.select({ total: count() }).from(programs),
			db.select({ total: count() }).from(subjects),
			db.select({ total: count() }).from(studyMaterials),
			db.select({ total: count() }).from(papers),
			db.select({ total: count() }).from(questions),
			db.select({ total: count() }).from(analyticsVisits),
			db.select({ total: count() }).from(feedback)
		]);

		return {
			counts: {
				users: userCount?.total ?? 0,
				programs: programCount?.total ?? 0,
				subjects: subjectCount?.total ?? 0,
				studyMaterials: materialCount?.total ?? 0,
				papers: paperCount?.total ?? 0,
				questions: questionCount?.total ?? 0,
				visits: visitCount?.total ?? 0,
				feedback: feedbackCount?.total ?? 0
			}
		};
	}

	async listAuditLogs(limit = 50) {
		const rows = await db
			.select({
				id: auditLogs.id,
				actorId: auditLogs.actorId,
				actorUsername: users.username,
				actorName: users.displayName,
				action: auditLogs.action,
				entityType: auditLogs.entityType,
				entityId: auditLogs.entityId,
				details: auditLogs.details,
				createdAt: auditLogs.createdAt
			})
			.from(auditLogs)
			.leftJoin(users, eq(auditLogs.actorId, users.id))
			.orderBy(desc(auditLogs.createdAt))
			.limit(limit);
		return rows;
	}

	async listFeedback(limit = 50) {
		return db.select().from(feedback).orderBy(desc(feedback.createdAt)).limit(limit);
	}

	async getPageTraffic() {
		const rows = await db
			.select({
				pagePath: analyticsVisits.pagePath,
				visitorHash: analyticsVisits.visitorHash,
				loggedIn: analyticsVisits.loggedIn,
				createdAt: analyticsVisits.createdAt
			})
			.from(analyticsVisits);

		const globalVisitors = new Set<string>();
		const byPage = new Map<
			string,
			{
				pagePath: string;
				totalVisits: number;
				visitors: Set<string>;
				guestVisits: number;
				loggedInVisits: number;
				lastVisitedAt: string;
			}
		>();

		for (const r of rows) {
			globalVisitors.add(r.visitorHash);
			const cur = byPage.get(r.pagePath) ?? {
				pagePath: r.pagePath,
				totalVisits: 0,
				visitors: new Set<string>(),
				guestVisits: 0,
				loggedInVisits: 0,
				lastVisitedAt: r.createdAt
			};
			cur.totalVisits += 1;
			cur.visitors.add(r.visitorHash);
			if (r.loggedIn) cur.loggedInVisits += 1;
			else cur.guestVisits += 1;
			if (r.createdAt > cur.lastVisitedAt) cur.lastVisitedAt = r.createdAt;
			byPage.set(r.pagePath, cur);
		}

		const pages = Array.from(byPage.values())
			.map((p) => ({
				pagePath: p.pagePath,
				totalVisits: p.totalVisits,
				uniqueVisitors: p.visitors.size,
				guestVisits: p.guestVisits,
				loggedInVisits: p.loggedInVisits,
				lastVisitedAt: p.lastVisitedAt
			}))
			.sort((a, b) => b.totalVisits - a.totalVisits);

		return {
			uniqueVisitors: globalVisitors.size,
			totalVisits: rows.length,
			pages
		};
	}

	async exportJsonBackup(actorId: string) {
		const [programRows, subjectRows, materialRows, paperRows, questionRows, settingRows] = await Promise.all([
			db.select().from(programs),
			db.select().from(subjects),
			db.select().from(studyMaterials),
			db.select().from(papers),
			db.select().from(questions),
			db.select().from(appSettings)
		]);

		await recordAuditLog(actorId, "DATABASE_BACKUP_EXPORTED", "System");
		return {
			exportedAt: new Date().toISOString(),
			version: "2.0.0",
			tables: {
				programs: programRows,
				subjects: subjectRows,
				studyMaterials: materialRows,
				papers: paperRows,
				questions: questionRows,
				appSettings: settingRows
			}
		};
	}

	async getAcademicSummaryReport(actorId: string) {
		const [overview, subjectRows, materialRows, paperRows, lectureRows, questionRows, appearanceRows] =
			await Promise.all([
				this.getOverview(),
				db.select().from(subjects),
				db.select({ subjectId: studyMaterials.subjectId }).from(studyMaterials),
				db.select({ subjectId: papers.subjectId }).from(papers),
				db.select({ subjectId: lectures.subjectId }).from(lectures),
				db.select({ id: questions.id, subjectId: questions.subjectId, title: questions.title, marks: questions.marks }).from(questions),
				db.select({ questionId: questionAppearances.questionId, session: questionAppearances.session }).from(questionAppearances)
			]);

		const countBySubject = (rows: Array<{ subjectId: string }>) => {
			const map = new Map<string, number>();
			for (const r of rows) map.set(r.subjectId, (map.get(r.subjectId) ?? 0) + 1);
			return map;
		};

		const matMap = countBySubject(materialRows);
		const papMap = countBySubject(paperRows);
		const lecMap = countBySubject(lectureRows);
		const qMap = countBySubject(questionRows);
		const subjectById = new Map(subjectRows.map((s) => [s.id, s]));

		const subjectCoverage = subjectRows
			.map((s) => ({
				code: s.code,
				title: s.title,
				semester: s.semester,
				type: s.type,
				status: s.status,
				questionBankEnabled: s.questionBankEnabled,
				materialsCount: matMap.get(s.id) ?? 0,
				papersCount: papMap.get(s.id) ?? 0,
				lecturesCount: lecMap.get(s.id) ?? 0,
				questionsCount: qMap.get(s.id) ?? 0
			}))
			.sort((a, b) => a.semester - b.semester || a.code.localeCompare(b.code));

		const appMap = new Map<string, string[]>();
		for (const ap of appearanceRows) {
			const list = appMap.get(ap.questionId) ?? [];
			list.push(ap.session);
			appMap.set(ap.questionId, list);
		}

		const repeatedQuestions = questionRows
			.map((q) => {
				const sessions = appMap.get(q.id) ?? [];
				const subj = subjectById.get(q.subjectId);
				return {
					subjectCode: subj?.code ?? q.subjectId,
					title: q.title,
					marks: q.marks,
					appearanceCount: sessions.length,
					sessions
				};
			})
			.sort((a, b) => b.appearanceCount - a.appearanceCount)
			.slice(0, 20);

		await recordAuditLog(actorId, "SYSTEM_REPORT_GENERATED", "System");

		return {
			generatedAt: new Date().toISOString(),
			overview: overview.counts,
			subjectCoverage,
			repeatedQuestions
		};
	}
}

export const adminSystemService = new AdminSystemService();
