import bcrypt from "bcryptjs";
import { desc, eq } from "drizzle-orm";
import { ErrorCode, type UserRole, type UserStatus } from "@gyanpath/shared";
import { db } from "../../../config/db.js";
import { users } from "../../../infrastructure/database/schema.js";
import { AppError } from "../../../shared/errors/app-error.js";
import { recordAuditLog } from "../shared/audit.helper.js";

export class AdminUsersService {
	async listUsers(filters: { search?: string; role?: string; status?: string }) {
		const rows = await db
			.select({
				id: users.id,
				username: users.username,
				email: users.email,
				displayName: users.displayName,
				role: users.role,
				status: users.status,
				preferredLanguage: users.preferredLanguage,
				selectedProgramId: users.selectedProgramId,
				createdAt: users.createdAt
			})
			.from(users)
			.orderBy(desc(users.createdAt));

		const q = filters.search?.trim().toLowerCase();
		return rows.filter((u) => {
			if (filters.role && u.role !== filters.role) return false;
			if (filters.status && u.status !== filters.status) return false;
			if (q) {
				const hay = `${u.username} ${u.displayName} ${u.email ?? ""}`.toLowerCase();
				if (!hay.includes(q)) return false;
			}
			return true;
		});
	}

	async updateRole(actorId: string, targetUserId: string, role: UserRole) {
		const [existing] = await db.select().from(users).where(eq(users.id, targetUserId)).limit(1);
		if (!existing) throw new AppError(404, ErrorCode.NOT_FOUND, "User not found");

		await db.update(users).set({ role, updatedAt: new Date().toISOString() }).where(eq(users.id, targetUserId));
		await recordAuditLog(actorId, "USER_ROLE_UPDATED", "User", targetUserId, { role });
		return { id: targetUserId, role };
	}

	async updateStatus(actorId: string, targetUserId: string, status: UserStatus) {
		const [existing] = await db.select().from(users).where(eq(users.id, targetUserId)).limit(1);
		if (!existing) throw new AppError(404, ErrorCode.NOT_FOUND, "User not found");

		await db.update(users).set({ status, updatedAt: new Date().toISOString() }).where(eq(users.id, targetUserId));
		await recordAuditLog(actorId, "USER_STATUS_UPDATED", "User", targetUserId, { status });
		return { id: targetUserId, status };
	}

	async resetPassword(actorId: string, targetUserId: string, newPassword: string) {
		const [existing] = await db.select().from(users).where(eq(users.id, targetUserId)).limit(1);
		if (!existing) throw new AppError(404, ErrorCode.NOT_FOUND, "User not found");

		const passwordHash = await bcrypt.hash(newPassword, 10);
		await db.update(users).set({ passwordHash, updatedAt: new Date().toISOString() }).where(eq(users.id, targetUserId));
		await recordAuditLog(actorId, "USER_PASSWORD_RESET", "User", targetUserId);
		return { ok: true };
	}

	async deleteUser(actorId: string, targetUserId: string) {
		if (actorId === targetUserId) {
			throw new AppError(400, ErrorCode.VALIDATION_ERROR, "Cannot delete your own account");
		}
		const [existing] = await db.select().from(users).where(eq(users.id, targetUserId)).limit(1);
		if (!existing) throw new AppError(404, ErrorCode.NOT_FOUND, "User not found");

		await db.delete(users).where(eq(users.id, targetUserId));
		await recordAuditLog(actorId, "USER_DELETED", "User", targetUserId, { username: existing.username });
		return { ok: true };
	}
}

export const adminUsersService = new AdminUsersService();
