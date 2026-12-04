import { ErrorCode } from "@gyanpath/shared";
import { AppError } from "../../shared/errors/app-error.js";
import { asyncHandler } from "../../shared/middleware/async-handler.js";
import { pdfStreamService } from "./pdf.service.js";

export const streamPdf = asyncHandler(async (req, res) => {
	const source = typeof req.query.src === "string" ? req.query.src : typeof req.query.url === "string" ? req.query.url : "";
	if (!source) {
		throw new AppError(400, ErrorCode.VALIDATION_ERROR, "Missing src query parameter");
	}

	const isViewer = req.query.viewer === "1";
	const { stream, fileName, contentLength } = await pdfStreamService.fetchPdfStream(source);
	res.setHeader("Content-Type", isViewer ? "application/octet-stream" : "application/pdf");
	if (!isViewer) {
		res.setHeader("Content-Disposition", `inline; filename="${fileName}"`);
	}
	res.setHeader("Cache-Control", "public, max-age=3600");
	if (contentLength) {
		res.setHeader("Content-Length", contentLength);
	}
	stream.pipe(res);
});
