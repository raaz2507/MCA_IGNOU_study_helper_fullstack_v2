import type { CanonicalQuestion, LanguageCode, ResourceVariant } from "@gyanpath/shared";
import { api } from "./api.js";
import { getCachedBundle } from "./offline-sync.js";

export interface ProgramItem {
	id: string;
	code: string;
	title: string;
	totalSemesters: number;
	programGuidePath?: string | null;
	visibility?: "ACTIVE" | "COMING_SOON" | "HIDDEN";
	active?: boolean;
}

export interface SubjectItem {
	id: string;
	code: string;
	title: string;
	semester: number;
	type: string;
	questionBankEnabled: boolean;
	materialCount?: number;
	blockCount?: number;
	paperCount?: number;
	paperSessions?: string[];
	lectureCount?: number;
}

export interface SubjectResourcesData {
	subject: { id: string; code: string; title: string };
	materials: Array<{
		id: string;
		title: string;
		groupName?: string;
		isBlockBundle?: boolean;
		preferredVariant: ResourceVariant | null;
		variants?: Partial<Record<LanguageCode, ResourceVariant>>;
		availableLanguages: LanguageCode[];
	}>;
	papers: Array<{
		id: string;
		title: string;
		session: string;
		preferredVariant: ResourceVariant | null;
		variants?: Partial<Record<LanguageCode, ResourceVariant>>;
		availableLanguages: LanguageCode[];
	}>;
}

export interface HtmlPaperItem {
	id: string;
	title: string;
	path: string;
	sections: Array<{ id: string; label: string }>;
}

export interface BannerItem {
	id: string;
	category: string;
	title: string;
	description: string;
	image?: string | null;
	detailContent?: string | null;
	detailImage?: string | null;
	buttonText?: string | null;
	buttonUrl?: string | null;
	startDate?: string | null;
	endDate?: string | null;
}

export interface LectureItem {
	id: string;
	subjectId: string;
	title: string;
	description?: string | null;
	unit?: string | null;
	teacher?: string | null;
	language: string;
	url: string;
	averageRating?: number | null;
	ratingCount?: number;
	userRating?: number | null;
}

export type QuestionWithProgress = CanonicalQuestion & {
	progress?: { completed: boolean; revision: boolean; bookmarked: boolean };
};

export class StudyDataService {
	async getPrograms(): Promise<ProgramItem[]> {
		try {
			const res = await api.get<{ programs: ProgramItem[] }>("/api/catalog/programs");
			return res.programs;
		} catch {
			return (getCachedBundle()?.programs ?? []).map((p) => ({ ...p, totalSemesters: 4 }));
		}
	}

	async getSubjects(programId?: string): Promise<SubjectItem[]> {
		try {
			const qs = programId ? `?programId=${encodeURIComponent(programId)}` : "";
			const res = await api.get<{ subjects: SubjectItem[] }>(`/api/catalog/subjects${qs}`);
			return res.subjects;
		} catch {
			return getCachedBundle()?.subjects ?? [];
		}
	}

	async getSubjectResources(subjectId: string, lang: LanguageCode): Promise<SubjectResourcesData> {
		const key = `gp_subj_res_v1_${subjectId}_${lang}`;
		try {
			const fresh = await api.get<SubjectResourcesData>(
				`/api/catalog/subjects/${encodeURIComponent(subjectId)}/resources?lang=${lang}`
			);
			try {
				localStorage.setItem(key, JSON.stringify(fresh));
			} catch {
				// ignore quota
			}
			return fresh;
		} catch (err) {
			try {
				const raw = localStorage.getItem(key);
				if (raw) return JSON.parse(raw) as SubjectResourcesData;
			} catch {
				// ignore
			}
			throw err;
		}
	}

	async getSubjectHtmlPapers(subjectId: string): Promise<HtmlPaperItem[]> {
		const key = `gp_subj_html_v1_${subjectId}`;
		try {
			const res = await api.get<{ papers: HtmlPaperItem[] }>(
				`/api/catalog/subjects/${encodeURIComponent(subjectId)}/html-papers`
			);
			try {
				localStorage.setItem(key, JSON.stringify(res.papers));
			} catch {
				// ignore
			}
			return res.papers;
		} catch {
			try {
				const raw = localStorage.getItem(key);
				if (raw) return JSON.parse(raw) as HtmlPaperItem[];
			} catch {
				// ignore
			}
			return [];
		}
	}

	async getQuestions(subjectId: string, minRepeats = 1): Promise<QuestionWithProgress[]> {
		try {
			const res = await api.get<{ questions: QuestionWithProgress[] }>(
				`/api/questions?subjectId=${encodeURIComponent(subjectId)}&minRepeats=${minRepeats}`
			);
			return res.questions;
		} catch {
			const cached = getCachedBundle()?.questionBank[subjectId] ?? [];
			return cached.filter((q) => q.repeatCount >= minRepeats);
		}
	}

	async updateProgress(questionId: string, patch: Partial<{ completed: boolean; revision: boolean; bookmarked: boolean }>) {
		return api.put("/api/progress", { questionId, ...patch });
	}

	async getLectures(subjectId?: string): Promise<LectureItem[]> {
		try {
			const qs = subjectId ? `?subjectId=${encodeURIComponent(subjectId)}` : "";
			const res = await api.get<{ lectures: LectureItem[] }>(`/api/content/lectures${qs}`);
			return res.lectures;
		} catch {
			const cached = getCachedBundle()?.lectures ?? [];
			return subjectId ? cached.filter((l) => l.subjectId === subjectId) : cached;
		}
	}

	async rateLecture(lectureId: string, rating: number) {
		return api.post<{ averageRating: number | null; ratingCount: number; userRating: number }>(
			`/api/content/lectures/${encodeURIComponent(lectureId)}/rate`,
			{ rating }
		);
	}

	async getBanners(): Promise<BannerItem[]> {
		try {
			const res = await api.get<{ banners: BannerItem[] }>("/api/content/banners");
			return res.banners;
		} catch {
			return [];
		}
	}

	async getPublicBaseUrl(): Promise<string> {
		try {
			const res = await api.get<{ publicBaseUrl?: string | null }>("/api/content/site-config");
			if (res.publicBaseUrl?.trim()) {
				return res.publicBaseUrl.trim().replace(/\/+$/, "");
			}
		} catch {
			// Fallback to current host
		}
		return typeof window !== "undefined" ? window.location.origin : "";
	}
}

export const studyDataService = new StudyDataService();
