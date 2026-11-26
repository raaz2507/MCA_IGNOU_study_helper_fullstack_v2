import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { ErrorCode } from "@gyanpath/shared";
import { env } from "../../config/env.js";
import { AppError } from "../../shared/errors/app-error.js";

function isRemoteBaseUrl(baseUrl: string): boolean {
	return /^https?:\/\//i.test(baseUrl);
}

export class PdfStreamService {
	resolveAllowedUrl(rawPathOrUrl: string): string {
		const baseUrl = env.pdfResourceBaseUrl;
		if (!baseUrl) {
			throw new AppError(503, ErrorCode.INTERNAL_ERROR, "PDF_RESOURCE_BASE_URL is not configured");
		}
		const trimmed = rawPathOrUrl.trim();
		if (!trimmed.toLowerCase().includes(".pdf")) {
			throw new AppError(400, ErrorCode.VALIDATION_ERROR, "Only PDF resources are allowed");
		}

		if (isRemoteBaseUrl(baseUrl)) {
			const cleanBase = baseUrl.replace(/\/+$/, "");
			const targetUrl = /^https?:\/\//i.test(trimmed)
				? trimmed
				: `${cleanBase}/${trimmed.replace(/^\/+/, "")}`;

			if (!targetUrl.startsWith(`${cleanBase}/`)) {
				throw new AppError(403, ErrorCode.FORBIDDEN, "PDF origin is not allowed");
			}
			return targetUrl;
		}

		if (/^https?:\/\//i.test(trimmed)) {
			throw new AppError(403, ErrorCode.FORBIDDEN, "PDF origin is not allowed");
		}

		const rootDir = path.resolve(baseUrl);
		const relativePath = decodeURIComponent(trimmed).replace(/^\/+/, "");
		const resolvedPath = path.resolve(rootDir, relativePath);
		if (!resolvedPath.startsWith(`${rootDir}${path.sep}`)) {
			throw new AppError(403, ErrorCode.FORBIDDEN, "PDF path is not allowed");
		}
		return resolvedPath;
	}

	async fetchPdfStream(rawPathOrUrl: string) {
		const target = this.resolveAllowedUrl(rawPathOrUrl);
		const baseUrl = env.pdfResourceBaseUrl!;

		if (isRemoteBaseUrl(baseUrl)) {
			const upstream = await fetch(target);
			if (!upstream.ok || !upstream.body) {
				throw new AppError(upstream.status === 404 ? 404 : 502, ErrorCode.NOT_FOUND, "PDF file could not be loaded");
			}

			const fileName = decodeURIComponent(target.split("/").pop() || "document.pdf").replace(/[^\w .()-]+/g, "_");
			const stream = Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]);
			const contentLength = upstream.headers.get("content-length");
			return { stream, fileName, contentLength };
		}

		if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
			throw new AppError(404, ErrorCode.NOT_FOUND, "PDF file could not be loaded");
		}

		const stat = fs.statSync(target);
		const fileName = path.basename(target).replace(/[^\w .()-]+/g, "_");
		const stream = fs.createReadStream(target);
		return { stream, fileName, contentLength: String(stat.size) };
	}
}

export const pdfStreamService = new PdfStreamService();
