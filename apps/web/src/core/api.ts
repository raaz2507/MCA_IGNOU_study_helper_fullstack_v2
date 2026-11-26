import { ApiClient } from "@gyanpath/shared";

let inMemoryToken: string | null = null;

export function setAccessToken(token: string | null) {
	inMemoryToken = token;
}

export function getAccessToken() {
	return inMemoryToken;
}

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || "";

export const api = new ApiClient({
	baseUrl: apiBaseUrl,
	getAccessToken: () => inMemoryToken,
	onUnauthorized: () => {
		inMemoryToken = null;
	}
});
