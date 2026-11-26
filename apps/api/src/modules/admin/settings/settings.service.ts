import { eq } from "drizzle-orm";
import { db } from "../../../config/db.js";
import { appSettings } from "../../../infrastructure/database/schema.js";
import { recordAuditLog } from "../shared/audit.helper.js";

export class AdminSettingsService {
	async getSetting<T>(key: string, fallback: T): Promise<T> {
		const [row] = await db.select().from(appSettings).where(eq(appSettings.key, key)).limit(1);
		if (!row || !row.value || typeof row.value !== "object") {
			return fallback;
		}
		return { ...fallback, ...(row.value as Partial<T>) };
	}

	async saveSetting<T extends Record<string, unknown>>(actorId: string, key: string, value: T): Promise<T> {
		const now = new Date().toISOString();
		const [existing] = await db.select().from(appSettings).where(eq(appSettings.key, key)).limit(1);
		if (existing) {
			await db.update(appSettings).set({ value, updatedAt: now }).where(eq(appSettings.key, key));
		} else {
			await db.insert(appSettings).values({ key, value, updatedAt: now });
		}
		await recordAuditLog(actorId, "SETTING_UPDATED", "AppSetting", key);
		return value;
	}
}

export const adminSettingsService = new AdminSettingsService();
