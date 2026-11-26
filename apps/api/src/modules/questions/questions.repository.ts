import { and, eq, inArray } from "drizzle-orm";
import { db } from "../../config/db.js";
import {
	answers,
	questionAppearances,
	questions,
	questionTags,
	tags
} from "../../infrastructure/database/schema.js";

export class QuestionsRepository {
	async findQuestionsBySubject(subjectId: string, onlyPublished = true) {
		const conditions = [eq(questions.subjectId, subjectId)];
		if (onlyPublished) conditions.push(eq(questions.status, "PUBLISHED"));
		return db.select().from(questions).where(and(...conditions));
	}

	async findQuestionById(questionId: string) {
		const [row] = await db.select().from(questions).where(eq(questions.id, questionId)).limit(1);
		return row ?? null;
	}

	async findDetailsForQuestionIds(questionIds: string[]) {
		if (questionIds.length === 0) {
			return { appearances: [], answers: [], tagLinks: [] };
		}
		const [appearanceRows, answerRows, tagRows] = await Promise.all([
			db.select().from(questionAppearances).where(inArray(questionAppearances.questionId, questionIds)),
			db.select().from(answers).where(inArray(answers.questionId, questionIds)),
			db
				.select({
					questionId: questionTags.questionId,
					slug: tags.slug,
					label: tags.label
				})
				.from(questionTags)
				.innerJoin(tags, eq(questionTags.tagId, tags.id))
				.where(inArray(questionTags.questionId, questionIds))
		]);
		return { appearances: appearanceRows, answers: answerRows, tagLinks: tagRows };
	}
}

export const questionsRepository = new QuestionsRepository();
