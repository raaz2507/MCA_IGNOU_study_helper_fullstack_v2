import { ErrorCode } from "@gyanpath/shared";
import { AppError } from "../../shared/errors/app-error.js";
import { asyncHandler } from "../../shared/middleware/async-handler.js";
import { questionBankEngine } from "./questions.service.js";

export const listSubjectQuestions = asyncHandler(async (req, res) => {
	const subjectId = typeof req.query.subjectId === "string" ? req.query.subjectId : "";
	if (!subjectId) {
		throw new AppError(400, ErrorCode.VALIDATION_ERROR, "subjectId query parameter is required");
	}
	const questions = await questionBankEngine.getSubjectQuestions(
		{
			subjectId,
			tag: typeof req.query.tag === "string" ? req.query.tag : undefined,
			session: typeof req.query.session === "string" ? req.query.session : undefined,
			difficulty: typeof req.query.difficulty === "string" ? req.query.difficulty : undefined,
			minRepeats: req.query.minRepeats ? Number(req.query.minRepeats) : undefined
		},
		req.user?.id,
		req.user?.role
	);
	res.json({ questions });
});

export const getQuestionDetail = asyncHandler(async (req, res) => {
	const question = await questionBankEngine.getQuestionById(String(req.params.questionId));
	res.json({ question });
});
