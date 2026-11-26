import { ErrorCode, forgotPasswordSchema, loginSchema, registerSchema, resetPasswordSchema } from "@gyanpath/shared";
import { env } from "../../config/env.js";
import { AppError } from "../../shared/errors/app-error.js";
import { asyncHandler } from "../../shared/middleware/async-handler.js";
import { authRepository } from "./auth.repository.js";
import { authService } from "./auth.service.js";

const cookieOpts = {
	httpOnly: true,
	sameSite: "lax" as const,
	secure: env.nodeEnv === "production"
};

export const register = asyncHandler(async (req, res) => {
	const input = registerSchema.parse(req.body);
	const user = await authService.register(input);
	res.status(201).json({ user });
});

export const login = asyncHandler(async (req, res) => {
	const input = loginSchema.parse(req.body);
	const result = await authService.login(input);
	res.cookie("gp_access_token", result.accessToken, { ...cookieOpts, maxAge: 15 * 60 * 1000 });
	res.cookie("gp_refresh_token", result.refreshToken, { ...cookieOpts, maxAge: 30 * 24 * 60 * 60 * 1000 });
	res.json({ user: result.user, accessToken: result.accessToken });
});

export const refresh = asyncHandler(async (req, res) => {
	const token = req.cookies?.gp_refresh_token || req.body?.refreshToken;
	if (!token || typeof token !== "string") {
		throw new AppError(401, ErrorCode.UNAUTHORIZED, "Refresh token missing");
	}
	const result = await authService.refresh(token);
	res.cookie("gp_access_token", result.accessToken, { ...cookieOpts, maxAge: 15 * 60 * 1000 });
	res.json(result);
});

export const logout = asyncHandler(async (req, res) => {
	await authService.logout(req.cookies?.gp_refresh_token);
	res.clearCookie("gp_access_token", cookieOpts);
	res.clearCookie("gp_refresh_token", cookieOpts);
	res.json({ ok: true });
});

export const me = asyncHandler(async (req, res) => {
	const user = await authRepository.findUserById(req.user!.id);
	if (!user) throw new AppError(404, ErrorCode.NOT_FOUND, "User not found");
	res.json({
		user: {
			id: user.id,
			username: user.username,
			displayName: user.displayName,
			email: user.email,
			role: user.role,
			status: user.status,
			preferredLanguage: user.preferredLanguage,
			selectedProgramId: user.selectedProgramId
		}
	});
});

export const forgotPassword = asyncHandler(async (req, res) => {
	const input = forgotPasswordSchema.parse(req.body);
	const result = await authService.requestPasswordReset(input.identifier);
	res.json(result);
});

export const resetPassword = asyncHandler(async (req, res) => {
	const input = resetPasswordSchema.parse(req.body);
	const result = await authService.resetPassword(input);
	res.json(result);
});
