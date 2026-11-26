import { count, desc } from "drizzle-orm";
import { db } from "../../../config/db.js";
import {
	analyticsVisits,
	appSettings,
	auditLogs,
	feedback,
	papers,
	programs,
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
		return db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(limit);
	}

	async listFeedback(limit = 50) {
		return db.select().from(feedback).orderBy(desc(feedback.createdAt)).limit(limit);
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
}

export const adminSystemService = new AdminSystemService();
