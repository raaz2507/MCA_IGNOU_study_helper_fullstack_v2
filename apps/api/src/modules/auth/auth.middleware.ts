import type { Request, RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { ErrorCode, type UserRole } from "@gyanpath/shared";
import { env } from "../../config/env.js";
import { AppError } from "../../shared/errors/app-error.js";

function extractAccessToken(req: Request): string | null {
	const authHeader = req.headers.authorization;
	if (authHeader?.startsWith("Bearer ")) {
		return authHeader.slice(7).trim();
	}
	const cookieToken = req.cookies?.gp_access_token;
	return typeof cookieToken === "string" ? cookieToken : null;
}

export const optionalAuth: RequestHandler = (req, _res, next) => {
	const token = extractAccessToken(req);
	if (!token) return next();
	try {
		const decoded = jwt.verify(token, env.jwtAccessSecret) as { sub: string; username: string; role: UserRole };
		req.user = { id: decoded.sub, username: decoded.username, role: decoded.role };
	} catch {
		// Ignore invalid token on optional auth routes
	}
	next();
};

export const requireAuth: RequestHandler = (req, _res, next) => {
	const token = extractAccessToken(req);
	if (!token) {
		return next(new AppError(401, ErrorCode.UNAUTHORIZED, "Authentication required"));
	}
	try {
		const decoded = jwt.verify(token, env.jwtAccessSecret) as { sub: string; username: string; role: UserRole };
		req.user = { id: decoded.sub, username: decoded.username, role: decoded.role };
		next();
	} catch {
		next(new AppError(401, ErrorCode.UNAUTHORIZED, "Invalid or expired access token"));
	}
};

export function requireRoles(...roles: UserRole[]): RequestHandler[] {
	return [
		requireAuth,
		(req, _res, next) => {
			if (!req.user || !roles.includes(req.user.role)) {
				return next(new AppError(403, ErrorCode.FORBIDDEN, "Insufficient permissions"));
			}
			next();
		}
	];
}
