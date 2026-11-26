import { Router } from "express";
import { optionalAuth } from "../auth/auth.middleware.js";
import { getQuestionDetail, listSubjectQuestions } from "./questions.controller.js";

export const questionsRouter = Router();

questionsRouter.get("/", optionalAuth, listSubjectQuestions);
questionsRouter.get("/:questionId", optionalAuth, getQuestionDetail);
