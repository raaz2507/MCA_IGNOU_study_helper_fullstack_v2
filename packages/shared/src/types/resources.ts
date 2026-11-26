import type { AnswerMode, LanguageCode } from "./languages.js";

export interface ResourceVariant {
	language: LanguageCode;
	path: string;
	checksum?: string | null;
	mimeType?: string;
	sizeBytes?: number | null;
	pageCount?: number | null;
}

export interface MultiLangResource {
	id: string;
	title: string;
	groupName?: string;
	variants: Partial<Record<LanguageCode, ResourceVariant>>;
}

export interface QuestionAppearance {
	session: string;
	paperCode?: string;
	marks?: number;
}

export interface QuestionAnswerVariant {
	language: LanguageCode;
	mode: AnswerMode;
	content: string;
}

export interface CanonicalQuestion {
	id: string;
	subjectId: string;
	title: string;
	questionMd: string;
	difficulty?: string | null;
	marks?: number | null;
	tags: string[];
	appearedIn: QuestionAppearance[];
	repeatCount: number;
	answers: QuestionAnswerVariant[];
}
