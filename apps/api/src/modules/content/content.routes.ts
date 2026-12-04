import { and, asc, desc, eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { db } from "../../config/db.js";
import { appSettings, banners, contributors, lectureRatings, lectures } from "../../infrastructure/database/schema.js";
import { asyncHandler } from "../../shared/middleware/async-handler.js";
import { optionalAuth, requireAuth } from "../auth/auth.middleware.js";

export const contentRouter = Router();

function parseBoundaryDate(raw: string, isEnd: boolean): number | null {
	const value = raw.trim();
	if (!value) return null;
	if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
		return new Date(`${value}T${isEnd ? "23:59:59.999" : "00:00:00"}`).getTime();
	}
	const ms = new Date(value).getTime();
	return Number.isNaN(ms) ? null : ms;
}

function isBannerVisibleNow(startDate?: string | null, endDate?: string | null): boolean {
	const now = Date.now();
	if (startDate) {
		const startMs = parseBoundaryDate(startDate, false);
		if (startMs !== null && startMs > now) return false;
	}
	if (endDate) {
		const endMs = parseBoundaryDate(endDate, true);
		if (endMs !== null && endMs < now) return false;
	}
	return true;
}

contentRouter.get(
	"/site-config",
	asyncHandler(async (_req, res) => {
		const [row] = await db.select().from(appSettings).where(eq(appSettings.key, "share-settings")).limit(1);
		const value = row?.value && typeof row.value === "object" ? (row.value as { url?: string | null }) : null;
		const publicBaseUrl = typeof value?.url === "string" && value.url.trim() ? value.url.trim().replace(/\/+$/, "") : null;
		res.json({ publicBaseUrl });
	})
);

contentRouter.get(
	"/banners",
	asyncHandler(async (_req, res) => {
		const items = await db
			.select()
			.from(banners)
			.where(eq(banners.active, true))
			.orderBy(desc(banners.priority));
		res.json({ banners: items.filter((b) => isBannerVisibleNow(b.startDate, b.endDate)) });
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
	optionalAuth,
	asyncHandler(async (req, res) => {
		const subjectId = typeof req.query.subjectId === "string" ? req.query.subjectId : undefined;
		const [rows, ratingRows] = await Promise.all([
			db.select().from(lectures).where(eq(lectures.active, true)).orderBy(asc(lectures.sortOrder)),
			db.select().from(lectureRatings)
		]);
		const items = subjectId ? rows.filter((l) => l.subjectId === subjectId) : rows;
		const stats = new Map<string, { sum: number; count: number; userRating: number | null }>();
		for (const r of ratingRows) {
			const entry = stats.get(r.lectureId) ?? { sum: 0, count: 0, userRating: null };
			entry.sum += r.rating;
			entry.count += 1;
			if (req.user && r.userId === req.user.id) {
				entry.userRating = r.rating;
			}
			stats.set(r.lectureId, entry);
		}
		res.json({
			lectures: items.map((l) => {
				const st = stats.get(l.id);
				return {
					...l,
					averageRating: st && st.count > 0 ? Number((st.sum / st.count).toFixed(1)) : null,
					ratingCount: st?.count ?? 0,
					userRating: st?.userRating ?? null
				};
			})
		});
	})
);

const rateLectureSchema = z.object({
	rating: z.number().int().min(1).max(10)
});

contentRouter.post(
	"/lectures/:id/rate",
	requireAuth,
	asyncHandler(async (req, res) => {
		const lectureId = String(req.params.id);
		const { rating } = rateLectureSchema.parse(req.body);
		const userId = req.user!.id;
		const now = new Date().toISOString();

		const [existing] = await db
			.select()
			.from(lectureRatings)
			.where(and(eq(lectureRatings.userId, userId), eq(lectureRatings.lectureId, lectureId)))
			.limit(1);

		if (existing) {
			await db
				.update(lectureRatings)
				.set({ rating, updatedAt: now })
				.where(and(eq(lectureRatings.userId, userId), eq(lectureRatings.lectureId, lectureId)));
		} else {
			await db.insert(lectureRatings).values({ userId, lectureId, rating, updatedAt: now });
		}

		const allForLecture = await db
			.select()
			.from(lectureRatings)
			.where(eq(lectureRatings.lectureId, lectureId));
		const ratingCount = allForLecture.length;
		const sum = allForLecture.reduce((acc, r) => acc + r.rating, 0);
		const averageRating = ratingCount > 0 ? Number((sum / ratingCount).toFixed(1)) : null;

		res.json({ averageRating, ratingCount, userRating: rating });
	})
);
