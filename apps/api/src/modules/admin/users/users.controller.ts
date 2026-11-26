import { USER_ROLES, USER_STATUSES } from "@gyanpath/shared";
import { z } from "zod";
import { asyncHandler } from "../../../shared/middleware/async-handler.js";
import { adminUsersService } from "./users.service.js";

const roleSchema = z.object({ role: z.enum(USER_ROLES) });
const statusSchema = z.object({ status: z.enum(USER_STATUSES) });
const resetPasswordSchema = z.object({ password: z.string().min(8).max(128) });

export const listUsers = asyncHandler(async (req, res) => {
	const users = await adminUsersService.listUsers({
		search: typeof req.query.search === "string" ? req.query.search : undefined,
		role: typeof req.query.role === "string" ? req.query.role : undefined,
		status: typeof req.query.status === "string" ? req.query.status : undefined
	});
	res.json({ users });
});

export const updateUserRole = asyncHandler(async (req, res) => {
	const { role } = roleSchema.parse(req.body);
	const result = await adminUsersService.updateRole(req.user!.id, String(req.params.id), role);
	res.json(result);
});

export const updateUserStatus = asyncHandler(async (req, res) => {
	const { status } = statusSchema.parse(req.body);
	const result = await adminUsersService.updateStatus(req.user!.id, String(req.params.id), status);
	res.json(result);
});

export const resetUserPassword = asyncHandler(async (req, res) => {
	const { password } = resetPasswordSchema.parse(req.body);
	const result = await adminUsersService.resetPassword(req.user!.id, String(req.params.id), password);
	res.json(result);
});

export const deleteUser = asyncHandler(async (req, res) => {
	const result = await adminUsersService.deleteUser(req.user!.id, String(req.params.id));
	res.json(result);
});
