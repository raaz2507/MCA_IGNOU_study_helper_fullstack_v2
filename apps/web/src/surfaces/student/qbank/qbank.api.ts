import { api } from "../../../core/api.js";
import type { QBankDataset, QBankDiagramSpec } from "./qbank.types.js";

export interface AnswerSection {
	heading?: string;
	paragraphs?: string[];
	code?: string;
	diagram?: QBankDiagramSpec;
	highlight?: string;
}

const QB_CACHE_PREFIX = "gp_qbank_data_v1_";
const QB_ANS_CACHE_PREFIX = "gp_qbank_ans_v1_";

function readCache<T>(key: string): T | null {
	try {
		const raw = localStorage.getItem(key);
		return raw ? (JSON.parse(raw) as T) : null;
	} catch {
		return null;
	}
}

function writeCache(key: string, value: unknown) {
	try {
		localStorage.setItem(key, JSON.stringify(value));
	} catch {
		// ignore quota errors
	}
}

export async function fetchSubjectQBank(subjectCode: string, lang = "en"): Promise<QBankDataset> {
	const cacheKey = `${QB_CACHE_PREFIX}${subjectCode.toUpperCase()}_${lang}`;
	try {
		const fresh = await api.get<QBankDataset>(
			`/api/catalog/subjects/${encodeURIComponent(subjectCode)}/qbank?lang=${encodeURIComponent(lang)}`
		);
		writeCache(cacheKey, fresh);
		return fresh;
	} catch (err) {
		const cached = readCache<QBankDataset>(cacheKey);
		if (cached) return cached;
		throw err;
	}
}

export async function fetchConceptAnswer(
	subjectCode: string,
	conceptId: string,
	questionCode: string,
	lang = "en",
	mode: "exam" | "simple" = "exam"
): Promise<AnswerSection[] | null> {
	const cacheKey = `${QB_ANS_CACHE_PREFIX}${subjectCode.toUpperCase()}_${conceptId}_${questionCode}_${lang}_${mode}`;
	try {
		const res = await api.get<{ sections: AnswerSection[] | null }>(
			`/api/catalog/subjects/${encodeURIComponent(subjectCode)}/qbank/answers/${encodeURIComponent(conceptId)}?q=${encodeURIComponent(questionCode)}&lang=${encodeURIComponent(lang)}&mode=${mode}`
		);
		const secs = res.sections ?? null;
		writeCache(cacheKey, secs);
		return secs;
	} catch {
		return readCache<AnswerSection[] | null>(cacheKey);
	}
}
