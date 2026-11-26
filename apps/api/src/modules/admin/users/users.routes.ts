import { Router } from "express";
import { UserRole } from "@gyanpath/shared";
import { requireRoles } from "../../auth/auth.middleware.js";
import { deleteUser, listUsers, resetUserPassword, updateUserRole, updateUserStatus } from "./users.controller.js";

export const adminUsersRouter = Router();
adminUsersRouter.use(...requireRoles(UserRole.ADMIN));

adminUsersRouter.get("/", listUsers);
adminUsersRouter.patch("/:id/role", updateUserRole);
adminUsersRouter.patch("/:id/status", updateUserStatus);
adminUsersRouter.post("/:id/reset-password", resetUserPassword);
adminUsersRouter.delete("/:id", deleteUser);
