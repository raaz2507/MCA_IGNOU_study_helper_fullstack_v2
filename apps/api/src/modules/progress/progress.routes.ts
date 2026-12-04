import { and, eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { db } from "../../config/db.js";
import { conceptProgress, progress } from "../../infrastructure/database/schema.js";
import { asyncHandler } from "../../shared/middleware/async-handler.js";
import { requireAuth } from "../auth/auth.middleware.js";

const updateProgressSchema = z.object({
	questionId: z.string().min(1),
	completed: z.boolean().optional(),
	revision: z.boolean().optional(),
	bookmarked: z.boolean().optional()
});

const conceptProgressItemSchema = z.object({
	subjectCode: z.string().min(1).max(32),
	conceptId: z.string().min(1).max(80),
	revised: z.boolean().optional(),
	bookmarked: z.boolean().optional(),
	updatedAt: z.string().optional()
});

const restoreConceptProgressSchema = z.object({
	items: z.array(conceptProgressItemSchema).max(2000)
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

progressRouter.get(
	"/concepts",
	asyncHandler(async (req, res) => {
		const subjectCode = typeof req.query.subjectCode === "string" ? req.query.subjectCode.trim() : "";
		const whereClause = subjectCode
			? and(eq(conceptProgress.userId, req.user!.id), eq(conceptProgress.subjectCode, subjectCode))
			: eq(conceptProgress.userId, req.user!.id);
		const rows = await db.select().from(conceptProgress).where(whereClause);
		res.json({ items: rows });
	})
);

progressRouter.put(
	"/concepts",
	asyncHandler(async (req, res) => {
		const input = conceptProgressItemSchema.parse(req.body);
		const [existing] = await db
			.select()
			.from(conceptProgress)
			.where(
				and(
					eq(conceptProgress.userId, req.user!.id),
					eq(conceptProgress.subjectCode, input.subjectCode),
					eq(conceptProgress.conceptId, input.conceptId)
				)
			)
			.limit(1);

		const now = new Date().toISOString();
		if (existing) {
			await db
				.update(conceptProgress)
				.set({
					revised: input.revised ?? existing.revised,
					bookmarked: input.bookmarked ?? existing.bookmarked,
					updatedAt: now
				})
				.where(
					and(
						eq(conceptProgress.userId, req.user!.id),
						eq(conceptProgress.subjectCode, input.subjectCode),
						eq(conceptProgress.conceptId, input.conceptId)
					)
				);
		} else {
			await db.insert(conceptProgress).values({
				userId: req.user!.id,
				subjectCode: input.subjectCode,
				conceptId: input.conceptId,
				revised: input.revised ?? false,
				bookmarked: input.bookmarked ?? false,
				updatedAt: now
			});
		}

		const [updated] = await db
			.select()
			.from(conceptProgress)
			.where(
				and(
					eq(conceptProgress.userId, req.user!.id),
					eq(conceptProgress.subjectCode, input.subjectCode),
					eq(conceptProgress.conceptId, input.conceptId)
				)
			)
			.limit(1);
		res.json({ item: updated });
	})
);

progressRouter.post(
	"/concepts/restore",
	asyncHandler(async (req, res) => {
		const { items } = restoreConceptProgressSchema.parse(req.body);
		const now = new Date().toISOString();

		for (const item of items) {
			const [existing] = await db
				.select()
				.from(conceptProgress)
				.where(
					and(
						eq(conceptProgress.userId, req.user!.id),
						eq(conceptProgress.subjectCode, item.subjectCode),
						eq(conceptProgress.conceptId, item.conceptId)
					)
				)
				.limit(1);

			if (existing) {
				await db
					.update(conceptProgress)
					.set({
						revised: item.revised ?? existing.revised,
						bookmarked: item.bookmarked ?? existing.bookmarked,
						updatedAt: item.updatedAt ?? now
					})
					.where(
						and(
							eq(conceptProgress.userId, req.user!.id),
							eq(conceptProgress.subjectCode, item.subjectCode),
							eq(conceptProgress.conceptId, item.conceptId)
						)
					);
			} else {
				await db.insert(conceptProgress).values({
					userId: req.user!.id,
					subjectCode: item.subjectCode,
					conceptId: item.conceptId,
					revised: item.revised ?? false,
					bookmarked: item.bookmarked ?? false,
					updatedAt: item.updatedAt ?? now
				});
			}
		}

		const rows = await db.select().from(conceptProgress).where(eq(conceptProgress.userId, req.user!.id));
		res.json({ restoredCount: items.length, items: rows });
	})
);
