import { Router } from "express";
import { UserRole } from "@gyanpath/shared";
import { requireRoles } from "../../auth/auth.middleware.js";
import { exportBackup, getAcademicReport, getAuditLogs, getFeedbackList, getOverview, getPageTraffic } from "./system.controller.js";

export const adminSystemRouter = Router();
adminSystemRouter.use(...requireRoles(UserRole.ADMIN));

adminSystemRouter.get("/overview", getOverview);
adminSystemRouter.get("/traffic", getPageTraffic);
adminSystemRouter.get("/audit-logs", getAuditLogs);
adminSystemRouter.get("/feedback", getFeedbackList);
adminSystemRouter.get("/backup", exportBackup);
adminSystemRouter.get("/report", getAcademicReport);
