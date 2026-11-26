import { Router } from "express";
import { UserRole } from "@gyanpath/shared";
import { requireRoles } from "../../auth/auth.middleware.js";
import {
	getFeatureFlags,
	getShareSettings,
	getSupportSettings,
	saveFeatureFlags,
	saveShareSettings,
	saveSupportSettings
} from "./settings.controller.js";

export const adminSettingsRouter = Router();
adminSettingsRouter.use(...requireRoles(UserRole.ADMIN));

adminSettingsRouter.get("/feature-flags", getFeatureFlags);
adminSettingsRouter.put("/feature-flags", saveFeatureFlags);
adminSettingsRouter.get("/share", getShareSettings);
adminSettingsRouter.put("/share", saveShareSettings);
adminSettingsRouter.get("/support", getSupportSettings);
adminSettingsRouter.put("/support", saveSupportSettings);
