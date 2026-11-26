import { asc, desc, eq } from "drizzle-orm";
import { Router } from "express";
import { db } from "../../config/db.js";
import { banners, contributors, lectures } from "../../infrastructure/database/schema.js";
import { asyncHandler } from "../../shared/middleware/async-handler.js";

export const contentRouter = Router();

contentRouter.get(
	"/banners",
	asyncHandler(async (_req, res) => {
		const items = await db
			.select()
			.from(banners)
			.where(eq(banners.active, true))
			.orderBy(desc(banners.priority));
		res.json({ banners: items });
	})
);

contentRouter.get(
	"/contributors",
	asyncHandler(async (_req, res) => {
		const items = await db
			.select()
			.from(contributors)
			.where(eq(contributors.active, true))
			.orderBy(asc(contributors.sortOrder));
		res.json({ contributors: items });
	})
);

contentRouter.get(
	"/lectures",
	asyncHandler(async (req, res) => {
		const subjectId = typeof req.query.subjectId === "string" ? req.query.subjectId : undefined;
		const rows = await db
			.select()
			.from(lectures)
			.where(eq(lectures.active, true))
			.orderBy(asc(lectures.sortOrder));
		const items = subjectId ? rows.filter((l) => l.subjectId === subjectId) : rows;
		res.json({ lectures: items });
	})
);
