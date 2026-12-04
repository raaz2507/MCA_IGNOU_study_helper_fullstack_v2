import { asyncHandler } from "../../../shared/middleware/async-handler.js";
import { adminSystemService } from "./system.service.js";

export const getOverview = asyncHandler(async (_req, res) => {
	res.json(await adminSystemService.getOverview());
});

export const getAuditLogs = asyncHandler(async (req, res) => {
	const limit = req.query.limit ? Math.min(200, Number(req.query.limit)) : 50;
	res.json({ logs: await adminSystemService.listAuditLogs(limit) });
});

export const getFeedbackList = asyncHandler(async (req, res) => {
	const limit = req.query.limit ? Math.min(200, Number(req.query.limit)) : 50;
	res.json({ feedback: await adminSystemService.listFeedback(limit) });
});

export const exportBackup = asyncHandler(async (req, res) => {
	const backup = await adminSystemService.exportJsonBackup(req.user!.id);
	res.json(backup);
});

export const getPageTraffic = asyncHandler(async (_req, res) => {
	res.json(await adminSystemService.getPageTraffic());
});

export const getAcademicReport = asyncHandler(async (req, res) => {
	const report = await adminSystemService.getAcademicSummaryReport(req.user!.id);
	res.json(report);
});
