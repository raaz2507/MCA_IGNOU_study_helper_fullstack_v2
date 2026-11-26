import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { db } from "../../config/db.js";
import { feedback } from "../../infrastructure/database/schema.js";
import { asyncHandler } from "../../shared/middleware/async-handler.js";
import { optionalAuth } from "../auth/auth.middleware.js";

const feedbackSchema = z.object({
	mood: z.string().min(1).max(40),
	message: z.string().trim().min(3).max(1000),
	pagePath: z.string().min(1).max(200)
});

export const feedbackRouter = Router();

feedbackRouter.post(
	"/",
	optionalAuth,
	asyncHandler(async (req, res) => {
		const input = feedbackSchema.parse(req.body);
		const id = crypto.randomUUID();
		await db.insert(feedback).values({
			id,
			userId: req.user?.id ?? null,
			mood: input.mood,
			message: input.message,
			pagePath: input.pagePath
		});
		res.status(201).json({ id, ok: true });
	})
);
