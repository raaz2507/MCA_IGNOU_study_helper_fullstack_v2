import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import { env } from "./config/env.js";
import { adminRouter } from "./modules/admin/admin.routes.js";
import { analyticsRouter } from "./modules/analytics/analytics.routes.js";
import { authRouter } from "./modules/auth/auth.routes.js";
import { catalogRouter } from "./modules/catalog/catalog.routes.js";
import { contentRouter } from "./modules/content/content.routes.js";
import { feedbackRouter } from "./modules/feedback/feedback.routes.js";
import { pdfRouter } from "./modules/pdf/pdf.routes.js";
import { progressRouter } from "./modules/progress/progress.routes.js";
import { questionsRouter } from "./modules/questions/questions.routes.js";
import { syncRouter } from "./modules/sync/sync.routes.js";
import { workspaceRouter } from "./modules/workspace/workspace.routes.js";
import { errorHandler } from "./shared/middleware/error-handler.js";

export function createApp() {
	const app = express();

	app.use(helmet());
	const allowedOrigins = env.corsOrigin.split(",").map((s) => s.trim()).filter(Boolean);
	app.use(cors({ origin: allowedOrigins, credentials: true }));
	app.use(cookieParser());
	app.use(express.json({ limit: "2mb" }));
	app.use("/api", rateLimit({ windowMs: 60_000, limit: 300 }));

	app.get("/api/health", (_req, res) => {
		res.json({ status: "ok", version: "2.0.0" });
	});

	app.use("/api/auth", authRouter);
	app.use("/api/workspace", workspaceRouter);
	app.use("/api/catalog", catalogRouter);
	app.use("/api/pdf", pdfRouter);
	app.use("/api/questions", questionsRouter);
	app.use("/api/sync", syncRouter);
	app.use("/api/progress", progressRouter);
	app.use("/api/content", contentRouter);
	app.use("/api/analytics", analyticsRouter);
	app.use("/api/feedback", feedbackRouter);
	app.use("/api/admin", adminRouter);

	app.use((_req, res) => {
		res.status(404).json({ error: { code: "NOT_FOUND", message: "Route not found" } });
	});

	app.use(errorHandler);
	return app;
}
