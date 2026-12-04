import { api, getAccessToken } from "../../../core/api.js";

export interface ConceptProgressEntry {
	subjectCode: string;
	conceptId: string;
	revised: boolean;
	bookmarked: boolean;
	updatedAt: string;
}

export type ProgressMap = Record<string, ConceptProgressEntry>;

const STORAGE_KEY_PREFIX = "gp_qbank_progress_v1_";

function readLocal(subjectCode: string): ProgressMap {
	try {
		const raw = localStorage.getItem(`${STORAGE_KEY_PREFIX}${subjectCode}`);
		if (!raw) return {};
		const parsed = JSON.parse(raw) as unknown;
		if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
			return parsed as ProgressMap;
		}
	} catch {
		// ignore malformed localStorage
	}
	return {};
}

function writeLocal(subjectCode: string, map: ProgressMap) {
	try {
		localStorage.setItem(`${STORAGE_KEY_PREFIX}${subjectCode}`, JSON.stringify(map));
	} catch {
		// ignore quota errors
	}
}

export async function loadSubjectProgress(subjectCode: string): Promise<ProgressMap> {
	const localMap = readLocal(subjectCode);
	if (!getAccessToken()) return localMap;

	try {
		const res = await api.get<{ items: ConceptProgressEntry[] }>(
			`/api/progress/concepts?subjectCode=${encodeURIComponent(subjectCode)}`
		);
		const merged: ProgressMap = { ...localMap };
		for (const item of res.items ?? []) {
			merged[item.conceptId] = item;
		}
		writeLocal(subjectCode, merged);
		return merged;
	} catch {
		return localMap;
	}
}

export async function updateConceptProgress(
	subjectCode: string,
	conceptId: string,
	patch: { revised?: boolean; bookmarked?: boolean },
	currentMap: ProgressMap
): Promise<ProgressMap> {
	const prev = currentMap[conceptId] ?? {
		subjectCode,
		conceptId,
		revised: false,
		bookmarked: false,
		updatedAt: new Date().toISOString()
	};
	const nextEntry: ConceptProgressEntry = {
		...prev,
		revised: patch.revised ?? prev.revised,
		bookmarked: patch.bookmarked ?? prev.bookmarked,
		updatedAt: new Date().toISOString()
	};
	const nextMap = { ...currentMap, [conceptId]: nextEntry };
	writeLocal(subjectCode, nextMap);

	if (getAccessToken()) {
		try {
			await api.put("/api/progress/concepts", {
				subjectCode,
				conceptId,
				revised: nextEntry.revised,
				bookmarked: nextEntry.bookmarked
			});
		} catch {
			// keep optimistic local state
		}
	}
	return nextMap;
}

export function downloadProgressBackup(subjectCode: string, map: ProgressMap) {
	const items = Object.values(map).filter((it) => it.revised || it.bookmarked);
	const payload = {
		version: 1,
		subjectCode,
		exportedAt: new Date().toISOString(),
		items
	};
	const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
	const url = URL.createObjectURL(blob);
	const a = document.createElement("a");
	a.href = url;
	a.download = `gyanpath-${subjectCode}-progress-${new Date().toISOString().slice(0, 10)}.json`;
	document.body.appendChild(a);
	a.click();
	document.body.removeChild(a);
	URL.revokeObjectURL(url);
}

export async function loadAllProgress(): Promise<ConceptProgressEntry[]> {
	const merged = new Map<string, ConceptProgressEntry>();
	try {
		for (let i = 0; i < localStorage.length; i++) {
			const k = localStorage.key(i);
			if (!k || !k.startsWith(STORAGE_KEY_PREFIX)) continue;
			const sc = k.slice(STORAGE_KEY_PREFIX.length);
			const localMap = readLocal(sc);
			for (const item of Object.values(localMap)) {
				if (item.revised || item.bookmarked) {
					merged.set(`${item.subjectCode}::${item.conceptId}`, item);
				}
			}
		}
	} catch {
		// ignore localStorage scan errors
	}

	if (getAccessToken()) {
		try {
			const res = await api.get<{ items: ConceptProgressEntry[] }>("/api/progress/concepts");
			for (const item of res.items ?? []) {
				if (item.revised || item.bookmarked) {
					merged.set(`${item.subjectCode}::${item.conceptId}`, item);
				}
			}
		} catch {
			// fallback to local items
		}
	}

	return Array.from(merged.values());
}

export function downloadAllProgressBackup(items: ConceptProgressEntry[]) {
	const payload = {
		version: 1,
		scope: "all",
		exportedAt: new Date().toISOString(),
		items: items.filter((it) => it.revised || it.bookmarked)
	};
	const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
	const url = URL.createObjectURL(blob);
	const a = document.createElement("a");
	a.href = url;
	a.download = `gyanpath-progress-backup-${new Date().toISOString().slice(0, 10)}.json`;
	document.body.appendChild(a);
	a.click();
	document.body.removeChild(a);
	URL.revokeObjectURL(url);
}

export async function restoreProgressFromFile(
	file: File,
	fallbackSubjectCode = "MCS-211",
	currentMap: ProgressMap = {}
): Promise<{ map: ProgressMap; restoredCount: number; subjectCount: number }> {
	const text = await file.text();
	const parsed = JSON.parse(text) as { items?: unknown[] } | unknown[];
	const rawList = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.items) ? parsed.items : null;
	if (!rawList) {
		throw new Error("Invalid backup file format");
	}

	const validItems: ConceptProgressEntry[] = [];
	const bySubject = new Map<string, ProgressMap>();

	for (const raw of rawList) {
		if (!raw || typeof raw !== "object") continue;
		const rec = raw as Record<string, unknown>;
		const cid = typeof rec.conceptId === "string" ? rec.conceptId.trim() : "";
		if (!cid) continue;
		const sc = typeof rec.subjectCode === "string" && rec.subjectCode.trim() ? rec.subjectCode.trim() : fallbackSubjectCode;
		const entry: ConceptProgressEntry = {
			subjectCode: sc,
			conceptId: cid,
			revised: Boolean(rec.revised),
			bookmarked: Boolean(rec.bookmarked),
			updatedAt: typeof rec.updatedAt === "string" ? rec.updatedAt : new Date().toISOString()
		};
		validItems.push(entry);
		const mapForSc = bySubject.get(sc) ?? readLocal(sc);
		mapForSc[cid] = entry;
		bySubject.set(sc, mapForSc);
	}

	for (const [sc, mapForSc] of bySubject.entries()) {
		writeLocal(sc, mapForSc);
	}

	if (getAccessToken() && validItems.length > 0) {
		try {
			await api.post("/api/progress/concepts/restore", { items: validItems });
		} catch {
			// local restore still succeeded
		}
	}

	return {
		map: bySubject.get(fallbackSubjectCode) ?? currentMap,
		restoredCount: validItems.length,
		subjectCount: bySubject.size
	};
}
