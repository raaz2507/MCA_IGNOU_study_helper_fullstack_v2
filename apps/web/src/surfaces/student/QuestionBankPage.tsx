import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { fetchSubjectQBank } from "./qbank/qbank.api.js";
import { loadSubjectProgress, updateConceptProgress, type ProgressMap } from "./qbank/qbank-progress.js";
import { NotebookAnswerView } from "./qbank/NotebookAnswerView.js";
import { QBankAnalyticsView } from "./qbank/QBankAnalyticsView.js";
import { QBankComparisonPanel } from "./qbank/QBankComparisonPanel.js";
import { QBankPaperView } from "./qbank/QBankPaperView.js";
import { QBankToolbar, type QBankViewMode } from "./qbank/QBankToolbar.js";
import type { RepeatFilter } from "./qbank/qbank-format.js";
import type { QBankDataset, QBankPaperQuestionItem, QBankVariant } from "./qbank/qbank.types.js";
import "./qbank/qbank.css";

function resolveSubjectCodeParam(params: URLSearchParams): string {
	const direct = params.get("subjectCode")?.trim();
	if (direct) return direct.toUpperCase();
	const id = params.get("subjectId")?.trim();
	if (id) return id.replace(/^subj-/i, "").toUpperCase();
	return "MCS-211";
}

export function QuestionBankPage() {
	const [searchParams] = useSearchParams();
	const requestedSubjectCode = resolveSubjectCodeParam(searchParams);
	const [dataset, setDataset] = useState<QBankDataset | null>(null);
	const [loadError, setLoadError] = useState<string | null>(null);
	const [progressMap, setProgressMap] = useState<ProgressMap>({});
	const [activeView, setActiveView] = useState<QBankViewMode>("paper");
	const [selectedPaperId, setSelectedPaperId] = useState<string>("CONSOLIDATED");
	const [blockId, setBlockId] = useState(() => searchParams.get("block") ?? "ALL");
	const [unitId, setUnitId] = useState(() => searchParams.get("unit") ?? "ALL");
	const [repeatFilter, setRepeatFilter] = useState<RepeatFilter>("ALL");
	const [search, setSearch] = useState("");
	const [dualView, setDualView] = useState<{ conceptId: string; currentQuestionCode: string; focusedQuestionCode?: string } | null>(
		null
	);
	const [answerTarget, setAnswerTarget] = useState<{
		variant: QBankVariant;
		qNumLabel: string;
		conceptId: string;
		conceptTitle: string;
	} | null>(null);

	useEffect(() => {
		let cancelled = false;
		setLoadError(null);
		const urlBlock = searchParams.get("block");
		const urlUnit = searchParams.get("unit");
		const urlConcept = searchParams.get("concept");

		void fetchSubjectQBank(requestedSubjectCode, "en")
			.then((data) => {
				if (cancelled) return;
				setDataset(data);
				if (urlBlock || urlUnit || urlConcept) {
					setSelectedPaperId("CONSOLIDATED");
					if (urlBlock) setBlockId(urlBlock);
					if (urlUnit) setUnitId(urlUnit);
					if (urlConcept) {
						const c = data.concepts.find((x) => x.id === urlConcept);
						const firstCode = c?.variants[0]?.questionCode;
						if (c && firstCode) {
							setDualView({ conceptId: c.id, currentQuestionCode: firstCode, focusedQuestionCode: firstCode });
						}
					}
				} else {
					setSelectedPaperId(data.papers[0]?.id ?? "CONSOLIDATED");
				}
				void loadSubjectProgress(data.subjectCode).then((pm) => {
					if (!cancelled) setProgressMap(pm);
				});
			})
			.catch((err) => {
				if (cancelled) return;
				setLoadError(err instanceof Error ? err.message : "Failed to load Question Bank");
			});
		return () => {
			cancelled = true;
		};
	}, [requestedSubjectCode, searchParams]);

	const availableUnits = useMemo(
		() => (!dataset ? [] : blockId === "ALL" ? dataset.units : dataset.units.filter((u) => u.blockId === blockId)),
		[dataset, blockId]
	);

	const uniqueYears = useMemo(
		() => (!dataset ? [] : Array.from(new Set(dataset.papers.map((p) => p.year))).sort((a, b) => b - a)),
		[dataset]
	);

	const activePaperMeta = dataset?.papers.find((p) => p.id === selectedPaperId);
	const selectedYear = selectedPaperId === "CONSOLIDATED" ? null : activePaperMeta?.year ?? uniqueYears[0] ?? null;
	const junePaper = selectedYear ? dataset?.papers.find((p) => p.year === selectedYear && /june/i.test(p.session)) : undefined;
	const decPaper = selectedYear ? dataset?.papers.find((p) => p.year === selectedYear && /dec/i.test(p.session)) : undefined;

	function selectYear(year: number) {
		if (!dataset) return;
		const preferJune = activePaperMeta ? /june/i.test(activePaperMeta.session) : true;
		const juneMatch = dataset.papers.find((p) => p.year === year && /june/i.test(p.session));
		const decMatch = dataset.papers.find((p) => p.year === year && /dec/i.test(p.session));
		const target = preferJune ? juneMatch ?? decMatch : decMatch ?? juneMatch;
		if (target) {
			setSelectedPaperId(target.id);
			setDualView(null);
		}
	}

	const activePaper = useMemo(() => {
		if (!dataset) {
			return { id: "CONSOLIDATED", session: "", note: undefined, items: [] as QBankPaperQuestionItem[] };
		}
		if (selectedPaperId === "CONSOLIDATED") {
			const items: QBankPaperQuestionItem[] = dataset.concepts.map((c, idx) => {
				const latest = c.variants[0]!;
				return {
					qNum: `${idx + 1}`,
					variant: latest,
					conceptId: c.id,
					conceptTitle: c.title,
					blockId: c.blockId,
					unitId: c.unitId,
					unitName: c.unitName,
					repeatCount: c.repeatCount,
					dominantMatchType: c.dominantMatchType,
					otherAppearances: c.variants.slice(1).map((ov) => ({
						questionCode: ov.questionCode,
						session: ov.session,
						year: ov.year,
						qNum: ov.qNum,
						matchType: ov.matchType
					}))
				};
			});
			return {
				id: "CONSOLIDATED",
				session: "Consolidated High-Yield Paper (All Topics 2021–2026)",
				note: "Showing one canonical question per topic sorted by repeat frequency. Use filters above to focus by Block or Unit.",
				items
			};
		}
		return dataset.papers.find((p) => p.id === selectedPaperId) ?? dataset.papers[0]!;
	}, [dataset, selectedPaperId]);

	const filteredItems = useMemo(() => {
		const q = search.trim().toLowerCase();
		return activePaper.items.filter((item) => {
			if (blockId !== "ALL" && item.blockId !== blockId) return false;
			if (unitId !== "ALL" && item.unitId !== unitId) return false;
			if (repeatFilter === "HIGH_YIELD" && item.repeatCount < 3) return false;
			if (repeatFilter === "EXACT" && item.dominantMatchType !== "EXACT") return false;
			if (repeatFilter === "SIMILAR" && item.dominantMatchType !== "SIMILAR") return false;
			if (repeatFilter === "UNIQUE" && item.dominantMatchType !== "UNIQUE") return false;
			if (repeatFilter === "BOOKMARKED" && !progressMap[item.conceptId]?.bookmarked) return false;
			if (repeatFilter === "UNREVISED" && progressMap[item.conceptId]?.revised) return false;
			if (q) {
				const hay = `${item.conceptTitle} ${item.unitName} ${item.variant.questionText}`.toLowerCase();
				if (!hay.includes(q)) return false;
			}
			return true;
		});
	}, [activePaper.items, blockId, unitId, repeatFilter, search]);

	const activeDualConcept = useMemo(
		() => (dualView && dataset ? dataset.concepts.find((c) => c.id === dualView.conceptId) ?? null : null),
		[dataset, dualView]
	);

	const otherYearVariants = useMemo(() => {
		if (!activeDualConcept || !dualView) return [];
		const others = activeDualConcept.variants.filter((v) => v.questionCode !== dualView.currentQuestionCode);
		return others.length > 0 ? others : activeDualConcept.variants;
	}, [activeDualConcept, dualView]);

	if (loadError) {
		return <div className="gp-qb-shell"><p className="gp-qb-error-msg">{loadError}</p></div>;
	}
	if (!dataset) {
		return <div className="gp-qb-shell"><p className="gp-qb-loading-msg">Loading Question Bank...</p></div>;
	}

	const activeAnswerIdx = answerTarget
		? filteredItems.findIndex((it) => it.variant.questionCode === answerTarget.variant.questionCode)
		: -1;
	const prevItem = activeAnswerIdx > 0 ? filteredItems[activeAnswerIdx - 1] : undefined;
	const nextItem = activeAnswerIdx >= 0 && activeAnswerIdx < filteredItems.length - 1 ? filteredItems[activeAnswerIdx + 1] : undefined;

	return (
		<div className="gp-qb-shell">
			<QBankToolbar
				activeView={activeView}
				subjectCode={dataset.subjectCode}
				uniqueYears={uniqueYears}
				selectedYear={selectedYear}
				selectedPaperId={selectedPaperId}
				junePaper={junePaper}
				decPaper={decPaper}
				totalConcepts={dataset.concepts.length}
				totalPaperItems={activePaper.items.length}
				search={search}
				blockId={blockId}
				unitId={unitId}
				repeatFilter={repeatFilter}
				blocks={dataset.blocks}
				availableUnits={availableUnits}
				onChangeView={setActiveView}
				onSelectYear={selectYear}
				onSelectPaper={(id) => {
					setSelectedPaperId(id);
					setDualView(null);
				}}
				onSearchChange={setSearch}
				onBlockChange={setBlockId}
				onUnitChange={setUnitId}
				onRepeatFilterChange={setRepeatFilter}
			/>

			{activeView === "analytics" ? (
				<QBankAnalyticsView
					dataset={dataset}
					onJumpToBlock={(bId) => {
						setSelectedPaperId("CONSOLIDATED");
						setBlockId(bId);
						setUnitId("ALL");
						setDualView(null);
						setActiveView("paper");
					}}
					onJumpToUnit={(bId, uId) => {
						setSelectedPaperId("CONSOLIDATED");
						setBlockId(bId);
						setUnitId(uId);
						setDualView(null);
						setActiveView("paper");
					}}
					onJumpToConcept={(conceptId, firstQCode) => {
						setSelectedPaperId("CONSOLIDATED");
						setBlockId("ALL");
						setUnitId("ALL");
						setRepeatFilter("ALL");
						setSearch("");
						setDualView({ conceptId, currentQuestionCode: firstQCode, focusedQuestionCode: firstQCode });
						setActiveView("paper");
					}}
				/>
			) : (
				<div className={`gp-paper-stage ${activeDualConcept ? "dual-open" : ""}`}>
					<QBankPaperView
						paperDefaults={dataset.paperDefaults}
						sessionLabel={activePaper.session}
						note={activePaper.note ?? dataset.paperDefaults.note}
						items={filteredItems}
						dualView={dualView}
						progressMap={progressMap}
						onToggleProgress={(conceptId, patch) => {
							void updateConceptProgress(dataset.subjectCode, conceptId, patch, progressMap).then(setProgressMap);
						}}
						onOpenAnswer={setAnswerTarget}
						onOpenDualComparison={(conceptId, currentQuestionCode, focusedQuestionCode) =>
							setDualView({ conceptId, currentQuestionCode, focusedQuestionCode })
						}
					/>

					{activeDualConcept && dualView && (
						<QBankComparisonPanel
							concept={activeDualConcept}
							variants={otherYearVariants}
							focusedQuestionCode={dualView.focusedQuestionCode}
							onClose={() => setDualView(null)}
							onOpenAnswer={setAnswerTarget}
						/>
					)}
				</div>
			)}

			{answerTarget && (
				<NotebookAnswerView
					subjectCode={dataset.subjectCode}
					conceptId={answerTarget.conceptId}
					conceptTitle={answerTarget.conceptTitle}
					concept={dataset.concepts.find((c) => c.id === answerTarget.conceptId)}
					variant={answerTarget.variant}
					qNumLabel={answerTarget.qNumLabel}
					onClose={() => setAnswerTarget(null)}
					onPrev={
						prevItem
							? () =>
									setAnswerTarget({
										variant: prevItem.variant,
										qNumLabel: prevItem.qNum,
										conceptId: prevItem.conceptId,
										conceptTitle: prevItem.conceptTitle
									})
							: undefined
					}
					onNext={
						nextItem
							? () =>
									setAnswerTarget({
										variant: nextItem.variant,
										qNumLabel: nextItem.qNum,
										conceptId: nextItem.conceptId,
										conceptTitle: nextItem.conceptTitle
									})
							: undefined
					}
				/>
			)}
		</div>
	);
}
