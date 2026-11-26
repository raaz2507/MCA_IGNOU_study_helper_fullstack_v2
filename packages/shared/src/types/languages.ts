export const LanguageCode = {
	EN: "en",
	HI: "hi",
	HINGLISH: "hinglish"
} as const;

export type LanguageCode = (typeof LanguageCode)[keyof typeof LanguageCode];
export const LANGUAGE_CODES = Object.values(LanguageCode) as [LanguageCode, ...LanguageCode[]];

export const AnswerMode = {
	EXAM: "exam",
	SIMPLE: "simple"
} as const;

export type AnswerMode = (typeof AnswerMode)[keyof typeof AnswerMode];
export const ANSWER_MODES = Object.values(AnswerMode) as [AnswerMode, ...AnswerMode[]];
