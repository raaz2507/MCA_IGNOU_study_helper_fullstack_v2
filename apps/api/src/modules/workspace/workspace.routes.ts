import { Router } from "express";
import { studyWorkspaceOrchestrator } from "../../core/workspace-orchestrator.js";
import { asyncHandler } from "../../shared/middleware/async-handler.js";
import { optionalAuth } from "../auth/auth.middleware.js";

export const workspaceRouter = Router();

workspaceRouter.get(
	"/dashboard",
	optionalAuth,
	asyncHandler(async (req, res) => {
		const viewModel = await studyWorkspaceOrchestrator.getDashboardView(req.user?.id);
		res.json(viewModel);
	})
);

workspaceRouter.get(
	"/subjects/:subjectId",
	optionalAuth,
	asyncHandler(async (req, res) => {
		const viewModel = await studyWorkspaceOrchestrator.getSubjectWorkspace(String(req.params.subjectId), req.user?.id);
		res.json(viewModel);
	})
);
