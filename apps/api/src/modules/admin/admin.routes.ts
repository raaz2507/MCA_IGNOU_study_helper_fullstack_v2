import { Router } from "express";
import { adminAcademicRouter } from "./academic/academic.routes.js";
import { adminSettingsRouter } from "./settings/settings.routes.js";
import { adminSystemRouter } from "./system/system.routes.js";
import { adminUsersRouter } from "./users/users.routes.js";

export const adminRouter = Router();

adminRouter.use("/users", adminUsersRouter);
adminRouter.use("/settings", adminSettingsRouter);
adminRouter.use("/academic", adminAcademicRouter);
adminRouter.use("/system", adminSystemRouter);
