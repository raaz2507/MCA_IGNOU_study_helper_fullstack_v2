import type { ApiErrorPayload } from "../types/errors.js";

export class ApiRequestError extends Error {
	public readonly status: number;
	public readonly payload?: ApiErrorPayload;

	constructor(status: number, message: string, payload?: ApiErrorPayload) {
		super(message);
		this.name = "ApiRequestError";
		this.status = status;
		this.payload = payload;
	}
}

export interface ApiClientConfig {
	baseUrl: string;
	getAccessToken?: () => string | null;
	onUnauthorized?: () => void;
}

export class ApiClient {
	private readonly baseUrl: string;
	private readonly getAccessToken?: () => string | null;
	private readonly onUnauthorized?: () => void;
	private refreshPromise: Promise<boolean> | null = null;

	constructor(config: ApiClientConfig) {
		this.baseUrl = config.baseUrl.replace(/\/+$/, "");
		this.getAccessToken = config.getAccessToken;
		this.onUnauthorized = config.onUnauthorized;
	}

	async request<T>(path: string, init: RequestInit = {}, retryOn401 = true): Promise<T> {
		const headers = new Headers(init.headers);
		if (!headers.has("Content-Type") && !(init.body instanceof FormData)) {
			headers.set("Content-Type", "application/json");
		}
		const token = this.getAccessToken?.();
		if (token && !headers.has("Authorization")) {
			headers.set("Authorization", `Bearer ${token}`);
		}

		const response = await fetch(`${this.baseUrl}${path}`, {
			...init,
			headers,
			credentials: "include"
		});

		if (response.status === 401 && retryOn401 && !path.startsWith("/api/auth/")) {
			const refreshed = await this.tryRefresh();
			if (refreshed) {
				return this.request<T>(path, init, false);
			}
			this.onUnauthorized?.();
		}

		const isJson = response.headers.get("content-type")?.includes("application/json");
		const data = isJson ? await response.json() : null;

		if (!response.ok) {
			const errPayload = data?.error as ApiErrorPayload | undefined;
			throw new ApiRequestError(response.status, errPayload?.message || response.statusText, errPayload);
		}

		return data as T;
	}

	private async tryRefresh(): Promise<boolean> {
		if (!this.refreshPromise) {
			this.refreshPromise = fetch(`${this.baseUrl}/api/auth/refresh`, {
				method: "POST",
				credentials: "include"
			})
				.then((res) => res.ok)
				.catch(() => false)
				.finally(() => {
					this.refreshPromise = null;
				});
		}
		return this.refreshPromise;
	}

	get<T>(path: string) {
		return this.request<T>(path, { method: "GET" });
	}

	post<T>(path: string, body?: unknown) {
		return this.request<T>(path, { method: "POST", body: body !== undefined ? JSON.stringify(body) : undefined });
	}

	put<T>(path: string, body?: unknown) {
		return this.request<T>(path, { method: "PUT", body: body !== undefined ? JSON.stringify(body) : undefined });
	}

	patch<T>(path: string, body?: unknown) {
		return this.request<T>(path, { method: "PATCH", body: body !== undefined ? JSON.stringify(body) : undefined });
	}

	delete<T>(path: string) {
		return this.request<T>(path, { method: "DELETE" });
	}
}
