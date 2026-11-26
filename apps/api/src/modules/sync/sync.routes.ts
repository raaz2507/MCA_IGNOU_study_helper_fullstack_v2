import { Router } from "express";
import { asyncHandler } from "../../shared/middleware/async-handler.js";
import { syncService } from "./sync.service.js";

export const syncRouter = Router();

syncRouter.get(
	"/manifest",
	asyncHandler(async (_req, res) => {
		const manifest = await syncService.getManifest();
		res.json(manifest);
	})
);

syncRouter.get(
	"/bundle",
	asyncHandler(async (_req, res) => {
		const bundle = await syncService.getBundle();
		res.json(bundle);
	})
);
