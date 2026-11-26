import { eq, or } from "drizzle-orm";
import { db } from "../../config/db.js";
import { sessions, users } from "../../infrastructure/database/schema.js";

export class AuthRepository {
	async findUserByIdentifier(identifier: string) {
		const [user] = await db
			.select()
			.from(users)
			.where(or(eq(users.username, identifier), eq(users.email, identifier)))
			.limit(1);
		return user ?? null;
	}

	async findUserById(id: string) {
		const [user] = await db.select().from(users).where(eq(users.id, id)).limit(1);
		return user ?? null;
	}

	async createUser(data: typeof users.$inferInsert) {
		await db.insert(users).values(data);
		return this.findUserById(data.id);
	}

	async createSession(data: typeof sessions.$inferInsert) {
		await db.insert(sessions).values(data);
	}

	async findSessionByTokenHash(tokenHash: string) {
		const [session] = await db.select().from(sessions).where(eq(sessions.tokenHash, tokenHash)).limit(1);
		return session ?? null;
	}

	async deleteSessionByTokenHash(tokenHash: string) {
		await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
	}

	async updatePassword(userId: string, passwordHash: string) {
		await db.update(users).set({ passwordHash, updatedAt: new Date().toISOString() }).where(eq(users.id, userId));
	}
}

export const authRepository = new AuthRepository();
