export type MatchType = "EXACT" | "SIMILAR" | "UNIQUE";
export type DifficultyLevel = "EASY" | "MEDIUM" | "HARD";
export type ReadingStyle = "handwritten" | "clean";

export interface QBankGraphNode {
	id: string;
	label?: string;
	x?: number;
	y?: number;
}

export interface QBankGraphEdge {
	from: string;
	to: string;
	weight?: string | number;
	label?: string;
	curve?: number;
}

export interface QBankTreeNode {
	label: string;
	edgeLabel?: string;
	children?: QBankTreeNode[];
}

export interface QBankDiagramSpec {
	id?: string;
	kind: "table" | "graph" | "tree" | "matrix" | "math" | string;
	headers?: string[];
	rows?: Array<Array<string | number>>;
	directed?: boolean;
	weighted?: boolean;
	nodes?: QBankGraphNode[];
	edges?: QBankGraphEdge[];
	root?: QBankTreeNode;
	label?: string;
	text?: string;
	lhs?: string;
	cases?: Array<{ expr: string; cond: string }>;
}

export interface QBankVariant {
	questionCode: string;
	paperId: string;
	year: number;
	session: string;
	qNum: string;
	matchType: MatchType;
	marks?: number;
	marksLabel?: string;
	questionText: string;
	media: Array<{ id: string; spec: QBankDiagramSpec }>;
}

export interface QBankConceptItem {
	id: string;
	title: string;
	blockId: string;
	blockName: string;
	unitId: string;
	unitName: string;
	tags: string[];
	difficulty: DifficultyLevel;
	repeatCount: number;
	dominantMatchType: MatchType;
	variants: QBankVariant[];
}

export interface QBankPaperQuestionItem {
	qNum: string;
	variant: QBankVariant;
	conceptId: string;
	conceptTitle: string;
	blockId: string;
	unitId: string;
	unitName: string;
	repeatCount: number;
	dominantMatchType: MatchType;
	otherAppearances: Array<{
		questionCode: string;
		session: string;
		year: number;
		qNum: string;
		matchType: MatchType;
	}>;
}

export interface QBankPaperSummary {
	id: string;
	year: number;
	session: string;
	note?: string;
	items: QBankPaperQuestionItem[];
}

export interface QBankDataset {
	subjectCode: string;
	paperDefaults: {
		programTitle: string;
		subjectLine: string;
		time: string;
		maxMarks: number;
		weightage?: string;
		note?: string;
	};
	blocks: Array<{ id: string; name: string }>;
	units: Array<{ id: string; blockId: string; name: string }>;
	papers: QBankPaperSummary[];
	concepts: QBankConceptItem[];
	totalQuestions: number;
}
