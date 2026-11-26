import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { db } from "../../config/db.js";
import { analyticsVisits } from "../../infrastructure/database/schema.js";
import { asyncHandler } from "../../shared/middleware/async-handler.js";
import { optionalAuth } from "../auth/auth.middleware.js";

const visitSchema = z.object({
	sessionId: z.string().min(1).max(120),
	pagePath: z.string().min(1).max(200),
	referrerSource: z.string().max(120).default("direct"),
	deviceType: z.string().max(40).default("desktop"),
	browser: z.string().max(60).default("unknown")
});

export const analyticsRouter = Router();

analyticsRouter.post(
	"/visit",
	optionalAuth,
	asyncHandler(async (req, res) => {
		const input = visitSchema.parse(req.body);
		const visitorHash = crypto
			.createHash("sha256")
			.update(`${req.ip || "anon"}:${req.headers["user-agent"] || ""}`)
			.digest("hex")
			.slice(0, 16);

		await db.insert(analyticsVisits).values({
			id: crypto.randomUUID(),
			userId: req.user?.id ?? null,
			visitorHash,
			sessionId: input.sessionId,
			pagePath: input.pagePath,
			referrerSource: input.referrerSource,
			deviceType: input.deviceType,
			browser: input.browser,
			loggedIn: Boolean(req.user?.id)
		});
		res.status(201).json({ ok: true });
	})
);
