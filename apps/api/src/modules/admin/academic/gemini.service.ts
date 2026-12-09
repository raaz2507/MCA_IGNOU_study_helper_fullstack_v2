import { ErrorCode } from "@gyanpath/shared";
import { env } from "../../../config/env.js";
import { AppError } from "../../../shared/errors/app-error.js";

export interface GeminiStatus {
	configured: boolean;
	model: string;
	rpmLimit: number;
}

class GeminiService {
	private lastCallAt = 0;

	getStatus(): GeminiStatus {
		return {
			configured: Boolean(env.geminiApiKey.trim()),
			model: env.geminiModel,
			rpmLimit: Math.max(1, env.geminiRpmLimit || 10)
		};
	}

	private async enforceRateLimit() {
		const minIntervalMs = Math.ceil(60_000 / Math.max(1, env.geminiRpmLimit || 10));
		const elapsed = Date.now() - this.lastCallAt;
		if (elapsed < minIntervalMs) {
			await new Promise((resolve) => setTimeout(resolve, minIntervalMs - elapsed));
		}
		this.lastCallAt = Date.now();
	}

	async generateText(
		prompt: string,
		systemInstruction?: string,
		options?: {
			jsonMode?: boolean;
			model?: string;
			maxRetries?: number;
			onRetry?: (attempt: number, status: number, waitMs: number) => void;
		}
	): Promise<string> {
		if (!env.geminiApiKey.trim()) {
			throw new AppError(400, ErrorCode.VALIDATION_ERROR, "GEMINI_API_KEY is not configured in root .env");
		}

		const targetModel = options?.model?.trim() || env.geminiModel;
		const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(env.geminiApiKey.trim())}`;
		const generationConfig: Record<string, unknown> = {
			temperature: 0.3
		};
		if (options?.jsonMode) {
			generationConfig.responseMimeType = "application/json";
		}
		const body: Record<string, unknown> = {
			contents: [{ role: "user", parts: [{ text: prompt }] }],
			generationConfig
		};
		if (systemInstruction) {
			body.systemInstruction = { parts: [{ text: systemInstruction }] };
		}

		const maxRetries = options?.maxRetries ?? 3;
		let res: Response | null = null;
		for (let attempt = 0; attempt <= maxRetries; attempt++) {
			await this.enforceRateLimit();
			res = await fetch(url, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(body)
			});

			if (res.ok) break;
			if ((res.status === 503 || res.status === 429) && attempt < maxRetries) {
				const waitMs = 3000 * 2 ** attempt;
				options?.onRetry?.(attempt + 1, res.status, waitMs);
				await new Promise((resolve) => setTimeout(resolve, waitMs));
				continue;
			}
			const errText = await res.text().catch(() => "");
			throw new AppError(502, ErrorCode.INTERNAL_ERROR, `Gemini API error (${res.status}): ${errText.slice(0, 240)}`);
		}

		if (!res || !res.ok) {
			throw new AppError(502, ErrorCode.INTERNAL_ERROR, "Gemini API request failed after retries");
		}

		const data = (await res.json()) as {
			candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
		};
		const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim() ?? "";
		if (!text) {
			throw new AppError(502, ErrorCode.INTERNAL_ERROR, "Gemini API returned an empty response");
		}
		return text;
	}

	async testConnection(): Promise<{ ok: true; model: string; reply: string }> {
		const reply = await this.generateText("Reply with exactly: OK");
		return { ok: true, model: env.geminiModel, reply };
	}
}

export const geminiService = new GeminiService();
