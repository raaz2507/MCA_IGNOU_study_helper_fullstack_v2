import { LANGUAGE_CODES } from "@gyanpath/shared";
import { z } from "zod";
import { adminControlPlane } from "../../../core/admin-control-plane.js";
import { asyncHandler } from "../../../shared/middleware/async-handler.js";
import { adminSettingsService } from "./settings.service.js";

const featureFlagsSchema = z.object({
	questionBankEnabled: z.boolean(),
	videoLecturesEnabled: z.boolean(),
	emailVerificationRequired: z.boolean(),
	enabledLanguages: z.array(z.enum(LANGUAGE_CODES)).min(1)
});

const shareSettingsSchema = z.object({
	title: z.string().trim().min(1).max(80),
	description: z.string().trim().min(1).max(220),
	url: z
		.string()
		.trim()
		.refine((v) => v === "" || /^https?:\/\/.+/i.test(v), "Must be a valid http(s) URL or empty")
});

const supportSettingsSchema = z.object({
	enabled: z.boolean(),
	title: z.string().trim().min(1).max(80),
	description: z.string().trim().min(1).max(220),
	upiId: z.string().trim().max(100).nullable().optional(),
	buttonText: z.string().trim().max(60).default("Support")
});

export const getFeatureFlags = asyncHandler(async (_req, res) => {
	const flags = await adminControlPlane.getFeatureFlags();
	res.json({ flags });
});

export const saveFeatureFlags = asyncHandler(async (req, res) => {
	const input = featureFlagsSchema.parse(req.body);
	const flags = await adminSettingsService.saveSetting(req.user!.id, "feature-flags", input);
	res.json({ flags });
});

export const getShareSettings = asyncHandler(async (_req, res) => {
	const settings = await adminSettingsService.getSetting("share-settings", {
		title: "Share GyanPath",
		description: "Share GyanPath with fellow IGNOU MCA students.",
		url: "https://gyanpath.up.railway.app/"
	});
	res.json({ settings });
});

export const saveShareSettings = asyncHandler(async (req, res) => {
	const input = shareSettingsSchema.parse(req.body);
	const settings = await adminSettingsService.saveSetting(req.user!.id, "share-settings", input);
	res.json({ settings });
});

export const getSupportSettings = asyncHandler(async (_req, res) => {
	const settings = await adminSettingsService.getSetting("support-settings", {
		enabled: false,
		title: "Support GyanPath",
		description: "Support keeping IGNOU MCA resources free.",
		upiId: null,
		buttonText: "Support"
	});
	res.json({ settings });
});

export const saveSupportSettings = asyncHandler(async (req, res) => {
	const input = supportSettingsSchema.parse(req.body);
	const settings = await adminSettingsService.saveSetting(req.user!.id, "support-settings", input);
	res.json({ settings });
});
