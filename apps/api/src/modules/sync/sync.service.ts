import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "../../config/db.js";
import {
	appSettings,
	lectures,
	programs,
	questions,
	semesters,
	subjects
} from "../../infrastructure/database/schema.js";
import { questionBankEngine } from "../questions/questions.service.js";

interface SyncState {
	version: number;
	contentHash: string;
}

const SYNC_STATE_KEY = "sync-state";

export class SyncService {
	private async resolveVersion(contentHash: string): Promise<number> {
		const [row] = await db.select().from(appSettings).where(eq(appSettings.key, SYNC_STATE_KEY)).limit(1);
		const saved = row?.value as SyncState | undefined;
		if (saved && saved.contentHash === contentHash) {
			return saved.version;
		}
		const nextVersion = (saved?.version ?? 0) + 1;
		const now = new Date().toISOString();
		const nextState: SyncState = { version: nextVersion, contentHash };
		if (row) {
			await db.update(appSettings).set({ value: nextState, updatedAt: now }).where(eq(appSettings.key, SYNC_STATE_KEY));
		} else {
			await db.insert(appSettings).values({ key: SYNC_STATE_KEY, value: nextState, updatedAt: now });
		}
		return nextVersion;
	}

	async getManifest() {
		const [programRows, subjectRows, questionRows, lectureRows] = await Promise.all([
			db.select({ id: programs.id, updatedAt: programs.updatedAt }).from(programs).where(eq(programs.active, true)),
			db.select({ id: subjects.id, updatedAt: subjects.updatedAt }).from(subjects).where(eq(subjects.status, "PUBLISHED")),
			db.select({ id: questions.id, updatedAt: questions.updatedAt }).from(questions).where(eq(questions.status, "PUBLISHED")),
			db.select({ id: lectures.id, updatedAt: lectures.updatedAt }).from(lectures).where(eq(lectures.active, true))
		]);

		const fingerprint = JSON.stringify({
			p: programRows.map((r) => `${r.id}:${r.updatedAt}`),
			s: subjectRows.map((r) => `${r.id}:${r.updatedAt}`),
			q: questionRows.map((r) => `${r.id}:${r.updatedAt}`),
			l: lectureRows.map((r) => `${r.id}:${r.updatedAt}`)
		});

		const contentHash = crypto.createHash("sha256").update(fingerprint).digest("hex").slice(0, 16);
		const version = await this.resolveVersion(contentHash);
		return {
			version,
			generatedAt: new Date().toISOString(),
			counts: {
				programs: programRows.length,
				subjects: subjectRows.length,
				questions: questionRows.length,
				lectures: lectureRows.length
			}
		};
	}

	async getBundle() {
		const [manifest, programRows, semesterRows, subjectRows, lectureRows] = await Promise.all([
			this.getManifest(),
			db.select().from(programs).where(eq(programs.active, true)),
			db.select().from(semesters).where(eq(semesters.status, "PUBLISHED")),
			db.select().from(subjects).where(eq(subjects.status, "PUBLISHED")),
			db.select().from(lectures).where(eq(lectures.active, true))
		]);

		const questionBundles = await Promise.all(
			subjectRows.map(async (subject) => ({
				subjectId: subject.id,
				questions: await questionBankEngine.getSubjectQuestions({ subjectId: subject.id })
			}))
		);

		return {
			version: manifest.version,
			generatedAt: manifest.generatedAt,
			programs: programRows,
			semesters: semesterRows,
			subjects: subjectRows,
			lectures: lectureRows,
			questionBank: Object.fromEntries(questionBundles.map((b) => [b.subjectId, b.questions]))
		};
	}
}

export const syncService = new SyncService();
