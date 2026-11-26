import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { ErrorCode, UserRole, UserStatus, type LoginInput, type RegisterInput, type ResetPasswordInput, type UserRole as RoleType } from "@gyanpath/shared";
import { env } from "../../config/env.js";
import { AppError } from "../../shared/errors/app-error.js";
import { authRepository } from "./auth.repository.js";

function hashToken(raw: string): string {
	return crypto.createHash("sha256").update(raw).digest("hex");
}

function signAccessToken(payload: { sub: string; username: string; role: RoleType }) {
	return jwt.sign(payload, env.jwtAccessSecret, { expiresIn: env.accessTokenTtl as jwt.SignOptions["expiresIn"] });
}

const resetTokens = new Map<string, { codeHash: string; expiresAt: number }>();

function signRefreshToken(payload: { sub: string }) {
	return jwt.sign(payload, env.jwtRefreshSecret, { expiresIn: env.refreshTokenTtl as jwt.SignOptions["expiresIn"] });
}

export class AuthService {
	async register(input: RegisterInput) {
		const existing = await authRepository.findUserByIdentifier(input.username);
		if (existing) {
			throw new AppError(409, ErrorCode.CONFLICT, "Username already exists");
		}
		if (input.email) {
			const existingEmail = await authRepository.findUserByIdentifier(input.email);
			if (existingEmail) throw new AppError(409, ErrorCode.CONFLICT, "Email already registered");
		}

		const passwordHash = await bcrypt.hash(input.password, 10);
		const user = await authRepository.createUser({
			id: crypto.randomUUID(),
			username: input.username,
			email: input.email ?? null,
			displayName: input.displayName,
			passwordHash,
			role: UserRole.USER,
			status: UserStatus.ACTIVE,
			selectedProgramId: input.selectedProgramId ?? null
		});

		return { id: user!.id, username: user!.username, displayName: user!.displayName, role: user!.role, status: user!.status };
	}

	async login(input: LoginInput) {
		const user = await authRepository.findUserByIdentifier(input.identifier);
		if (!user || !(await bcrypt.compare(input.password, user.passwordHash))) {
			throw new AppError(401, ErrorCode.UNAUTHORIZED, "Invalid credentials");
		}
		if (user.status === UserStatus.SUSPENDED) {
			throw new AppError(403, ErrorCode.FORBIDDEN, "Account is suspended");
		}

		const role = user.role as RoleType;
		const accessToken = signAccessToken({ sub: user.id, username: user.username, role });
		const refreshToken = signRefreshToken({ sub: user.id });

		await authRepository.createSession({
			id: crypto.randomUUID(),
			userId: user.id,
			tokenHash: hashToken(refreshToken),
			expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
		});

		return {
			accessToken,
			refreshToken,
			user: { id: user.id, username: user.username, displayName: user.displayName, role, status: user.status }
		};
	}

	async refresh(refreshToken: string) {
		const session = await authRepository.findSessionByTokenHash(hashToken(refreshToken));
		if (!session || new Date(session.expiresAt).getTime() <= Date.now()) {
			throw new AppError(401, ErrorCode.UNAUTHORIZED, "Invalid or expired refresh token");
		}
		const user = await authRepository.findUserById(session.userId);
		if (!user) throw new AppError(401, ErrorCode.UNAUTHORIZED, "User not found");

		const accessToken = signAccessToken({ sub: user.id, username: user.username, role: user.role as RoleType });
		return { accessToken };
	}

	async logout(refreshToken?: string) {
		if (refreshToken) {
			await authRepository.deleteSessionByTokenHash(hashToken(refreshToken));
		}
	}

	async requestPasswordReset(identifier: string) {
		const user = await authRepository.findUserByIdentifier(identifier);
		if (!user) {
			return { ok: true, message: "If an account exists, a reset code has been generated." };
		}
		const code = String(crypto.randomInt(100000, 999999));
		resetTokens.set(user.id, {
			codeHash: hashToken(code),
			expiresAt: Date.now() + 15 * 60 * 1000
		});
		return {
			ok: true,
			message: "If an account exists, a reset code has been generated.",
			...(env.nodeEnv !== "production" ? { devResetCode: code } : {})
		};
	}

	async resetPassword(input: ResetPasswordInput) {
		const user = await authRepository.findUserByIdentifier(input.identifier);
		if (!user) {
			throw new AppError(400, ErrorCode.VALIDATION_ERROR, "Invalid or expired reset code");
		}
		const entry = resetTokens.get(user.id);
		if (!entry || entry.expiresAt <= Date.now() || entry.codeHash !== hashToken(input.code)) {
			throw new AppError(400, ErrorCode.VALIDATION_ERROR, "Invalid or expired reset code");
		}
		const passwordHash = await bcrypt.hash(input.newPassword, 10);
		await authRepository.updatePassword(user.id, passwordHash);
		resetTokens.delete(user.id);
		return { ok: true };
	}
}

export const authService = new AuthService();
