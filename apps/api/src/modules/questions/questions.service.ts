import type { CanonicalQuestion, LanguageCode } from "@gyanpath/shared";
import { ErrorCode } from "@gyanpath/shared";
import { adminControlPlane } from "../../core/admin-control-plane.js";
import { userContextManager } from "../../core/user-context.manager.js";
import { AppError } from "../../shared/errors/app-error.js";
import { questionsRepository } from "./questions.repository.js";

export interface QuestionFilters {
	subjectId: string;
	tag?: string;
	session?: string;
	difficulty?: string;
	minRepeats?: number;
}

export class QuestionBankEngine {
	async getSubjectQuestions(filters: QuestionFilters, userId?: string | null, role?: string) {
		const onlyPublished = !(role && adminControlPlane.canViewDrafts(role));
		const rows = await questionsRepository.findQuestionsBySubject(filters.subjectId, onlyPublished);
		const ids = rows.map((r) => r.id);

		const [{ appearances, answers, tagLinks }, progressMap] = await Promise.all([
			questionsRepository.findDetailsForQuestionIds(ids),
			userContextManager.getProgressMap(userId ?? null)
		]);

		const assembled: Array<CanonicalQuestion & { progress?: { completed: boolean; revision: boolean; bookmarked: boolean } }> = rows.map((q) => {
			const qApps = appearances
				.filter((a) => a.questionId === q.id)
				.map((a) => ({ session: a.session, paperCode: a.paperCode ?? undefined, marks: a.marks ?? undefined }));
			const qTags = tagLinks.filter((t) => t.questionId === q.id).map((t) => t.slug);
			const qAnswers = answers
				.filter((a) => a.questionId === q.id)
				.map((a) => ({ language: a.language as LanguageCode, mode: a.mode as "exam" | "simple", content: a.content }));

			return {
				id: q.id,
				subjectId: q.subjectId,
				title: q.title,
				questionMd: q.questionMd,
				difficulty: q.difficulty,
				marks: q.marks,
				tags: qTags,
				appearedIn: qApps,
				repeatCount: qApps.length,
				answers: qAnswers,
				progress: progressMap.get(q.id)
			};
		});

		return assembled.filter((item) => {
			if (filters.tag && !item.tags.includes(filters.tag)) return false;
			if (filters.session && !item.appearedIn.some((a) => a.session === filters.session)) return false;
			if (filters.difficulty && item.difficulty !== filters.difficulty) return false;
			if (filters.minRepeats && item.repeatCount < filters.minRepeats) return false;
			return true;
		});
	}

	async getQuestionById(questionId: string) {
		const q = await questionsRepository.findQuestionById(questionId);
		if (!q) throw new AppError(404, ErrorCode.NOT_FOUND, "Question not found");
		const { appearances, answers, tagLinks } = await questionsRepository.findDetailsForQuestionIds([q.id]);
		return {
			id: q.id,
			subjectId: q.subjectId,
			title: q.title,
			questionMd: q.questionMd,
			difficulty: q.difficulty,
			marks: q.marks,
			tags: tagLinks.map((t) => t.slug),
			appearedIn: appearances.map((a) => ({ session: a.session, paperCode: a.paperCode ?? undefined, marks: a.marks ?? undefined })),
			repeatCount: appearances.length,
			answers
		};
	}
}

export const questionBankEngine = new QuestionBankEngine();
