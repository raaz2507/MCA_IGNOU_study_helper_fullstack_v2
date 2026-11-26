import type { CanonicalQuestion, LanguageCode, ResourceVariant } from "@gyanpath/shared";
import { api } from "./api.js";
import { getCachedBundle } from "./offline-sync.js";

export interface ProgramItem {
	id: string;
	code: string;
	title: string;
	totalSemesters: number;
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
		preferredVariant: ResourceVariant | null;
		availableLanguages: LanguageCode[];
	}>;
	papers: Array<{
		id: string;
		title: string;
		session: string;
		preferredVariant: ResourceVariant | null;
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
	buttonText?: string | null;
	buttonUrl?: string | null;
}

export interface LectureItem {
	id: string;
	subjectId: string;
	title: string;
	unit?: string | null;
	teacher?: string | null;
	language: string;
	url: string;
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
		return api.get<SubjectResourcesData>(`/api/catalog/subjects/${encodeURIComponent(subjectId)}/resources?lang=${lang}`);
	}

	async getSubjectHtmlPapers(subjectId: string): Promise<HtmlPaperItem[]> {
		try {
			const res = await api.get<{ papers: HtmlPaperItem[] }>(
				`/api/catalog/subjects/${encodeURIComponent(subjectId)}/html-papers`
			);
			return res.papers;
		} catch {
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

	async getBanners(): Promise<BannerItem[]> {
		try {
			const res = await api.get<{ banners: BannerItem[] }>("/api/content/banners");
			return res.banners;
		} catch {
			return [];
		}
	}
}

export const studyDataService = new StudyDataService();
