import type { ErrorRequestHandler } from "express";
import { ErrorCode } from "@gyanpath/shared";
import { ZodError } from "zod";
import { AppError } from "../errors/app-error.js";

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
	if (err instanceof AppError) {
		res.status(err.statusCode).json({
			error: {
				code: err.code,
				message: err.message,
				details: err.details
			}
		});
		return;
	}

	if (err instanceof ZodError) {
		res.status(400).json({
			error: {
				code: ErrorCode.VALIDATION_ERROR,
				message: "Validation failed",
				details: err.flatten()
			}
		});
		return;
	}

	console.error("[UnhandledError]", err);
	res.status(500).json({
		error: {
			code: ErrorCode.INTERNAL_ERROR,
			message: "Internal server error"
		}
	});
};
