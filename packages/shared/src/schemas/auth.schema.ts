import { z } from "zod";

export const loginSchema = z.object({
	identifier: z.string().trim().min(2).max(120),
	password: z.string().min(6).max(128)
});

export const registerSchema = z.object({
	username: z.string().trim().min(3).max(40).regex(/^[a-zA-Z0-9_.-]+$/),
	email: z.string().trim().email().max(160).optional(),
	displayName: z.string().trim().min(2).max(80),
	password: z.string().min(8).max(128),
	selectedProgramId: z.string().trim().min(1).optional()
});

export const forgotPasswordSchema = z.object({
	identifier: z.string().trim().min(2).max(160)
});

export const resetPasswordSchema = z.object({
	identifier: z.string().trim().min(2).max(160),
	code: z.string().trim().min(4).max(16),
	newPassword: z.string().min(8).max(128)
});

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
