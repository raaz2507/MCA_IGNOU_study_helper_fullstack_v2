import { eq } from "drizzle-orm";
import { LanguageCode, UserRole, type LanguageCode as LangType } from "@gyanpath/shared";
import { db } from "../config/db.js";
import { appSettings } from "../infrastructure/database/schema.js";

export interface FeatureFlags {
	questionBankEnabled: boolean;
	videoLecturesEnabled: boolean;
	emailVerificationRequired: boolean;
	enabledLanguages: LangType[];
}

const DEFAULT_FEATURE_FLAGS: FeatureFlags = {
	questionBankEnabled: true,
	videoLecturesEnabled: true,
	emailVerificationRequired: false,
	enabledLanguages: [LanguageCode.EN, LanguageCode.HI, LanguageCode.HINGLISH]
};

export class AdminControlPlane {
	async getFeatureFlags(): Promise<FeatureFlags> {
		const [row] = await db.select().from(appSettings).where(eq(appSettings.key, "feature-flags")).limit(1);
		if (!row || !row.value || typeof row.value !== "object") {
			return DEFAULT_FEATURE_FLAGS;
		}
		return { ...DEFAULT_FEATURE_FLAGS, ...(row.value as Partial<FeatureFlags>) };
	}

	canViewDrafts(role: string): boolean {
		return role === UserRole.ADMIN || role === UserRole.EDITOR;
	}
}

export const adminControlPlane = new AdminControlPlane();
