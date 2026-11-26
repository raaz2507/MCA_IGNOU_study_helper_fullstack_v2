import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "../../../config/db.js";
import {
	answers,
	questionAppearances,
	questions,
	questionTags,
	tags
} from "../../../infrastructure/database/schema.js";
import { recordAuditLog } from "../shared/audit.helper.js";

export interface SaveCanonicalQuestionInput {
	id?: string;
	subjectId: string;
	canonicalKey: string;
	title: string;
	questionMd: string;
	difficulty?: string;
	marks?: number;
	status: string;
	tags: string[];
	appearedIn: Array<{ session: string; paperCode?: string; marks?: number }>;
	answers: Array<{ language: string; mode: string; content: string }>;
}

export class QuestionEditorService {
	async saveCanonicalQuestion(actorId: string, input: SaveCanonicalQuestionInput) {
		const id = input.id || crypto.randomUUID();
		const now = new Date().toISOString();
		const [existing] = await db.select().from(questions).where(eq(questions.id, id)).limit(1);

		if (existing) {
			await db
				.update(questions)
				.set({
					subjectId: input.subjectId,
					canonicalKey: input.canonicalKey,
					title: input.title,
					questionMd: input.questionMd,
					difficulty: input.difficulty ?? null,
					marks: input.marks ?? null,
					status: input.status,
					updatedAt: now
				})
				.where(eq(questions.id, id));
			await Promise.all([
				db.delete(questionAppearances).where(eq(questionAppearances.questionId, id)),
				db.delete(questionTags).where(eq(questionTags.questionId, id)),
				db.delete(answers).where(eq(answers.questionId, id))
			]);
		} else {
			await db.insert(questions).values({
				id,
				subjectId: input.subjectId,
				canonicalKey: input.canonicalKey,
				title: input.title,
				questionMd: input.questionMd,
				difficulty: input.difficulty ?? null,
				marks: input.marks ?? null,
				status: input.status,
				createdAt: now,
				updatedAt: now
			});
		}

		for (const app of input.appearedIn) {
			await db.insert(questionAppearances).values({
				id: crypto.randomUUID(),
				questionId: id,
				session: app.session,
				paperCode: app.paperCode ?? null,
				marks: app.marks ?? null
			});
		}

		for (const rawSlug of input.tags) {
			const slug = rawSlug.trim().toLowerCase();
			if (!slug) continue;
			let [tagRow] = await db.select().from(tags).where(eq(tags.slug, slug)).limit(1);
			if (!tagRow) {
				const tagId = crypto.randomUUID();
				await db.insert(tags).values({ id: tagId, slug, label: rawSlug.trim() });
				tagRow = { id: tagId, slug, label: rawSlug.trim() };
			}
			await db.insert(questionTags).values({ questionId: id, tagId: tagRow.id });
		}

		for (const ans of input.answers) {
			await db.insert(answers).values({
				id: crypto.randomUUID(),
				questionId: id,
				language: ans.language,
				mode: ans.mode,
				content: ans.content
			});
		}

		await recordAuditLog(actorId, existing ? "QUESTION_UPDATED" : "QUESTION_CREATED", "Question", id);
		return { id, repeatCount: input.appearedIn.length };
	}

	async deleteQuestion(actorId: string, questionId: string) {
		await db.delete(questions).where(eq(questions.id, questionId));
		await recordAuditLog(actorId, "QUESTION_DELETED", "Question", questionId);
		return { ok: true };
	}
}

export const questionEditorService = new QuestionEditorService();
