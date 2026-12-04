import type { MatchType, QBankConceptItem, QBankDataset } from "./qbank.types.js";

export interface BlockAnalyticsRow {
	id: string;
	name: string;
	shortLabel: string;
	exactMarks: number;
	similarMarks: number;
	uniqueMarks: number;
	totalMarks: number;
	questionCount: number;
}

export interface UnitAnalyticsRow {
	id: string;
	blockId: string;
	name: string;
	shortLabel: string;
	totalMarks: number;
	questionCount: number;
}

export interface SessionTrendRow {
	paperId: string;
	label: string;
	highYieldMarks: number;
	twoXMarks: number;
	uniqueMarks: number;
	totalMarks: number;
}

export interface QBankAnalyticsSummary {
	totalPapers: number;
	totalQuestions: number;
	totalConcepts: number;
	highYieldConcepts: number;
	matchBreakdown: Record<MatchType, number>;
	blockRows: BlockAnalyticsRow[];
	unitRows: UnitAnalyticsRow[];
	sessionTrends: SessionTrendRow[];
	topConcepts: QBankConceptItem[];
}

export function computeQBankAnalytics(dataset: QBankDataset): QBankAnalyticsSummary {
	const matchBreakdown: Record<MatchType, number> = { EXACT: 0, SIMILAR: 0, UNIQUE: 0 };
	const blockMap = new Map<string, BlockAnalyticsRow>();
	const unitMap = new Map<string, UnitAnalyticsRow>();

	for (const b of dataset.blocks) {
		blockMap.set(b.id, {
			id: b.id,
			name: b.name,
			shortLabel: `${b.id}: ${b.name.replace(/^Block-\d+:\s*/i, "").slice(0, 26)}`,
			exactMarks: 0,
			similarMarks: 0,
			uniqueMarks: 0,
			totalMarks: 0,
			questionCount: 0
		});
	}

	for (const u of dataset.units) {
		unitMap.set(u.id, {
			id: u.id,
			blockId: u.blockId,
			name: u.name,
			shortLabel: `${u.blockId} · ${u.name.replace(/^Unit-\d+:\s*/i, "").slice(0, 28)}`,
			totalMarks: 0,
			questionCount: 0
		});
	}

	for (const c of dataset.concepts) {
		const bRow = blockMap.get(c.blockId);
		const uRow = unitMap.get(c.unitId);
		for (const v of c.variants) {
			const m = v.marks ?? 5;
			matchBreakdown[v.matchType] += 1;
			if (bRow) {
				bRow.questionCount += 1;
				bRow.totalMarks += m;
				if (v.matchType === "EXACT") bRow.exactMarks += m;
				else if (v.matchType === "SIMILAR") bRow.similarMarks += m;
				else bRow.uniqueMarks += m;
			}
			if (uRow) {
				uRow.questionCount += 1;
				uRow.totalMarks += m;
			}
		}
	}

	const sessionTrends: SessionTrendRow[] = [...dataset.papers]
		.sort((a, b) => a.year - b.year || a.session.localeCompare(b.session))
		.map((p) => {
			let highYieldMarks = 0;
			let twoXMarks = 0;
			let uniqueMarks = 0;
			for (const item of p.items) {
				const m = item.variant.marks ?? 5;
				if (item.repeatCount >= 3) highYieldMarks += m;
				else if (item.repeatCount === 2) twoXMarks += m;
				else uniqueMarks += m;
			}
			const shortSess = p.session.replace(/,\s*/g, " ").replace(/December/i, "Dec").replace(/June/i, "Jun");
			return {
				paperId: p.id,
				label: shortSess,
				highYieldMarks,
				twoXMarks,
				uniqueMarks,
				totalMarks: highYieldMarks + twoXMarks + uniqueMarks
			};
		});

	const highYieldConcepts = dataset.concepts.filter((c) => c.repeatCount >= 3).length;
	const topConcepts = [...dataset.concepts]
		.filter((c) => c.repeatCount >= 2)
		.sort((a, b) => b.repeatCount - a.repeatCount || b.variants.reduce((s, v) => s + (v.marks ?? 5), 0) - a.variants.reduce((s, v) => s + (v.marks ?? 5), 0))
		.slice(0, 15);

	return {
		totalPapers: dataset.papers.length,
		totalQuestions: dataset.totalQuestions,
		totalConcepts: dataset.concepts.length,
		highYieldConcepts,
		matchBreakdown,
		blockRows: Array.from(blockMap.values()),
		unitRows: Array.from(unitMap.values()).sort((a, b) => b.totalMarks - a.totalMarks),
		sessionTrends,
		topConcepts
	};
}
