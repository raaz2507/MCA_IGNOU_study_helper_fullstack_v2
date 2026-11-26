import { and, eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { db } from "../../config/db.js";
import { progress } from "../../infrastructure/database/schema.js";
import { asyncHandler } from "../../shared/middleware/async-handler.js";
import { requireAuth } from "../auth/auth.middleware.js";

const updateProgressSchema = z.object({
	questionId: z.string().min(1),
	completed: z.boolean().optional(),
	revision: z.boolean().optional(),
	bookmarked: z.boolean().optional()
});

export const progressRouter = Router();
progressRouter.use(requireAuth);

progressRouter.get(
	"/",
	asyncHandler(async (req, res) => {
		const rows = await db.select().from(progress).where(eq(progress.userId, req.user!.id));
		res.json({ progress: rows });
	})
);

progressRouter.put(
	"/",
	asyncHandler(async (req, res) => {
		const input = updateProgressSchema.parse(req.body);
		const [existing] = await db
			.select()
			.from(progress)
			.where(and(eq(progress.userId, req.user!.id), eq(progress.questionId, input.questionId)))
			.limit(1);

		const now = new Date().toISOString();
		if (existing) {
			await db
				.update(progress)
				.set({
					completed: input.completed ?? existing.completed,
					revision: input.revision ?? existing.revision,
					bookmarked: input.bookmarked ?? existing.bookmarked,
					updatedAt: now
				})
				.where(and(eq(progress.userId, req.user!.id), eq(progress.questionId, input.questionId)));
		} else {
			await db.insert(progress).values({
				userId: req.user!.id,
				questionId: input.questionId,
				completed: input.completed ?? false,
				revision: input.revision ?? false,
				bookmarked: input.bookmarked ?? false,
				updatedAt: now
			});
		}

		const [updated] = await db
			.select()
			.from(progress)
			.where(and(eq(progress.userId, req.user!.id), eq(progress.questionId, input.questionId)))
			.limit(1);
		res.json({ progress: updated });
	})
);
