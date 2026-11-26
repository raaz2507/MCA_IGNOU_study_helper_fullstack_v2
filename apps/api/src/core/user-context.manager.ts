import { eq } from "drizzle-orm";
import { LanguageCode, UserRole, type UserRole as UserRoleType } from "@gyanpath/shared";
import { db } from "../config/db.js";
import { progress, users } from "../infrastructure/database/schema.js";

export interface UserContext {
	userId: string | null;
	role: UserRoleType;
	selectedProgramId: string | null;
	preferredLanguage: LanguageCode;
	isAuthenticated: boolean;
}

export class UserContextManager {
	async getContext(userId?: string | null): Promise<UserContext> {
		if (!userId) {
			return {
				userId: null,
				role: UserRole.USER,
				selectedProgramId: null,
				preferredLanguage: LanguageCode.EN,
				isAuthenticated: false
			};
		}

		const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
		if (!user) {
			return {
				userId: null,
				role: UserRole.USER,
				selectedProgramId: null,
				preferredLanguage: LanguageCode.EN,
				isAuthenticated: false
			};
		}

		return {
			userId: user.id,
			role: user.role as UserRoleType,
			selectedProgramId: user.selectedProgramId,
			preferredLanguage: (user.preferredLanguage as LanguageCode) || LanguageCode.EN,
			isAuthenticated: true
		};
	}

	async getProgressMap(userId: string | null) {
		if (!userId) return new Map<string, { completed: boolean; revision: boolean; bookmarked: boolean }>();
		const rows = await db.select().from(progress).where(eq(progress.userId, userId));
		return new Map(
			rows.map((r) => [r.questionId, { completed: r.completed, revision: r.revision, bookmarked: r.bookmarked }])
		);
	}
}

export const userContextManager = new UserContextManager();
