import { Router } from "express";
import rateLimit from "express-rate-limit";
import { forgotPassword, login, logout, me, refresh, register, resetPassword } from "./auth.controller.js";
import { requireAuth } from "./auth.middleware.js";

export const authRouter = Router();

authRouter.post("/register", rateLimit({ windowMs: 60 * 60 * 1000, limit: 20 }), register);
authRouter.post("/login", rateLimit({ windowMs: 15 * 60 * 1000, limit: 30 }), login);
authRouter.post("/forgot-password", rateLimit({ windowMs: 15 * 60 * 1000, limit: 15 }), forgotPassword);
authRouter.post("/reset-password", rateLimit({ windowMs: 15 * 60 * 1000, limit: 15 }), resetPassword);
authRouter.post("/refresh", rateLimit({ windowMs: 15 * 60 * 1000, limit: 60 }), refresh);
authRouter.post("/logout", logout);
authRouter.get("/me", requireAuth, me);
