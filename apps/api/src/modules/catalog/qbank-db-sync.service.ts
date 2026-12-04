import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { db } from "../../config/db.js";
import {
	answers,
	questionAppearances,
	questions,
	questionTags,
	subjects,
	tags
} from "../../infrastructure/database/schema.js";
import { qbankConceptService } from "./qbank-concept.service.js";
import { findQBankSubjectDir, loadConceptAnswerFile, resolveQBankRoot } from "./qbank-content.repository.js";

export class QBankDbSyncService {
	async syncSubject(subjectCode: string): Promise<{ subjectCode: string; syncedConcepts: number; syncedAnswers: number }> {
		const found = findQBankSubjectDir(subjectCode);
		if (!found) {
			return { subjectCode, syncedConcepts: 0, syncedAnswers: 0 };
		}

		const allSubjects = await db.select().from(subjects);
		const subjRow = allSubjects.find((s) => s.code.toUpperCase() === subjectCode.toUpperCase());
		if (!subjRow) {
			return { subjectCode, syncedConcepts: 0, syncedAnswers: 0 };
		}

		const dataset = qbankConceptService.getSubjectQBank(subjectCode, "en");
		const now = new Date().toISOString();
		let syncedAnswers = 0;

		for (const concept of dataset.concepts) {
			const primaryVariant = concept.variants[0];
			if (!primaryVariant) continue;

			const [existing] = await db
				.select()
				.from(questions)
				.where(eq(questions.canonicalKey, concept.id))
				.limit(1);

			const qId = existing?.id ?? concept.id;

			if (existing) {
				await db
					.update(questions)
					.set({
						subjectId: subjRow.id,
						title: concept.title,
						questionMd: primaryVariant.questionText,
						category: concept.blockId,
						difficulty: concept.difficulty,
						marks: primaryVariant.marks ?? null,
						media: primaryVariant.media,
						status: "PUBLISHED",
						updatedAt: now
					})
					.where(eq(questions.id, qId));

				await Promise.all([
					db.delete(questionAppearances).where(eq(questionAppearances.questionId, qId)),
					db.delete(questionTags).where(eq(questionTags.questionId, qId)),
					db.delete(answers).where(eq(answers.questionId, qId))
				]);
			} else {
				await db.insert(questions).values({
					id: qId,
					subjectId: subjRow.id,
					canonicalKey: concept.id,
					title: concept.title,
					questionMd: primaryVariant.questionText,
					category: concept.blockId,
					difficulty: concept.difficulty,
					marks: primaryVariant.marks ?? null,
					media: primaryVariant.media,
					status: "PUBLISHED",
					createdAt: now,
					updatedAt: now
				});
			}

			for (const v of concept.variants) {
				await db.insert(questionAppearances).values({
					id: crypto.randomUUID(),
					questionId: qId,
					session: `${v.session} (${v.qNum})`,
					paperCode: v.questionCode,
					marks: v.marks ?? null
				});
			}

			for (const rawTag of concept.tags) {
				const slug = rawTag.trim().toLowerCase();
				if (!slug) continue;
				let [tagRow] = await db.select().from(tags).where(eq(tags.slug, slug)).limit(1);
				if (!tagRow) {
					const tagId = crypto.randomUUID();
					await db.insert(tags).values({ id: tagId, slug, label: rawTag.trim() });
					tagRow = { id: tagId, slug, label: rawTag.trim() };
				}
				await db.insert(questionTags).values({ questionId: qId, tagId: tagRow.id });
			}

			for (const lang of ["en", "hi"] as const) {
				const ansFile = path.join(found.dir, "answers", lang, `${concept.id}.json`);
				if (!fs.existsSync(ansFile)) continue;
				const ansDoc = loadConceptAnswerFile(found.dir, concept.id, lang);
				const sections =
					ansDoc?.variants?.[primaryVariant.questionCode]?.exam ??
					ansDoc?.common?.exam ??
					null;
				if (sections && Array.isArray(sections) && sections.length > 0) {
					await db.insert(answers).values({
						id: crypto.randomUUID(),
						questionId: qId,
						language: lang,
						mode: "exam",
						content: JSON.stringify(sections)
					});
					syncedAnswers += 1;
				}
			}
		}

		return {
			subjectCode: dataset.subjectCode,
			syncedConcepts: dataset.concepts.length,
			syncedAnswers
		};
	}

	async syncAllAvailableSubjects() {
		const root = resolveQBankRoot();
		if (!root) return [];
		const results: Array<{ subjectCode: string; syncedConcepts: number; syncedAnswers: number }> = [];
		for (const progEntry of fs.readdirSync(root, { withFileTypes: true })) {
			if (!progEntry.isDirectory()) continue;
			const progDir = path.join(root, progEntry.name);
			for (const subjEntry of fs.readdirSync(progDir, { withFileTypes: true })) {
				if (!subjEntry.isDirectory()) continue;
				if (fs.existsSync(path.join(progDir, subjEntry.name, "concepts.json"))) {
					results.push(await this.syncSubject(subjEntry.name));
				}
			}
		}
		return results;
	}
}

export const qbankDbSyncService = new QBankDbSyncService();
