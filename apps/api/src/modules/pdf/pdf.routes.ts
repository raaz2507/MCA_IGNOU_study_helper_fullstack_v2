import { Router } from "express";
import { streamPdf } from "./pdf.controller.js";

export const pdfRouter = Router();
pdfRouter.get("/stream", streamPdf);
