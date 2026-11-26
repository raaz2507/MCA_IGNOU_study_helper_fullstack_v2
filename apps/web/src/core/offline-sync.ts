import type { CanonicalQuestion } from "@gyanpath/shared";
import { api } from "./api.js";

const CACHE_KEY = "gyanpath_v2_offline_bundle";

export interface OfflineBundle {
	version: number;
	generatedAt: string;
	programs: Array<{ id: string; code: string; title: string }>;
	subjects: Array<{ id: string; code: string; title: string; semester: number; type: string; questionBankEnabled: boolean }>;
	lectures: Array<{ id: string; subjectId: string; title: string; unit?: string | null; teacher?: string | null; language: string; url: string }>;
	questionBank: Record<string, CanonicalQuestion[]>;
}

export function getCachedBundle(): OfflineBundle | null {
	try {
		const raw = localStorage.getItem(CACHE_KEY);
		return raw ? (JSON.parse(raw) as OfflineBundle) : null;
	} catch {
		return null;
	}
}

export async function syncOfflineBundle(): Promise<{ bundle: OfflineBundle | null; status: "synced" | "up-to-date" | "offline" }> {
	const cached = getCachedBundle();
	try {
		const manifest = await api.get<{ version: number }>("/api/sync/manifest");
		if (cached && cached.version === manifest.version) {
			return { bundle: cached, status: "up-to-date" };
		}
		const fresh = await api.get<OfflineBundle>("/api/sync/bundle");
		localStorage.setItem(CACHE_KEY, JSON.stringify(fresh));
		return { bundle: fresh, status: "synced" };
	} catch {
		return { bundle: cached, status: "offline" };
	}
}
