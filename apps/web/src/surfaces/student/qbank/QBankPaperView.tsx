import { memo, type ReactNode } from "react";
import { formatQNum, parseQuestionPromptParts } from "./qbank-format.js";
import { QBankQuestionPrompt } from "./QBankQuestionPrompt.js";
import type { ProgressMap } from "./qbank-progress.js";
import { RoughDiagram } from "./RoughDiagram.js";
import { RoughCheckCircle, RoughPencilFrame, RoughPencilPill, RoughStar } from "./RoughSketch.js";
import type { QBankDataset, QBankPaperQuestionItem, QBankVariant } from "./qbank.types.js";

function PenCircleMark() {
	return (
		<svg className="gp-pen-circle-svg" viewBox="0 0 64 42" fill="none" aria-hidden="true">
			<path
				d="M33 4 C51 4, 60 12, 58 22 C56 33, 41 38, 25 37 C9 36, 3 27, 5 18 C7 9, 20 5, 36 6"
				stroke="#1e3a8a"
				strokeWidth="1.6"
				strokeLinecap="round"
				opacity="0.82"
			/>
			<path
				d="M30 6 C49 5, 57 14, 55 24 C53 33, 37 36, 22 35 C8 34, 4 24, 7 15 C10 7, 23 4, 38 7"
				stroke="#1e3a8a"
				strokeWidth="1.2"
				strokeLinecap="round"
				opacity="0.6"
			/>
		</svg>
	);
}

interface QBankPaperViewProps {
	paperDefaults: QBankDataset["paperDefaults"];
	sessionLabel: string;
	note?: string;
	items: QBankPaperQuestionItem[];
	dualView: { conceptId: string; currentQuestionCode: string; focusedQuestionCode?: string } | null;
	progressMap: ProgressMap;
	onToggleProgress: (conceptId: string, patch: { revised?: boolean; bookmarked?: boolean }) => void;
	onOpenAnswer: (target: { variant: QBankVariant; qNumLabel: string; conceptId: string; conceptTitle: string }) => void;
	onOpenDualComparison: (conceptId: string, currentQuestionCode: string, focusedQuestionCode?: string) => void;
	hideStudentProgress?: boolean;
	compactHeader?: boolean;
	renderInlineComparison?: (item: QBankPaperQuestionItem) => ReactNode;
	renderLeftControls?: (item: QBankPaperQuestionItem) => ReactNode;
	getQuestionStateClass?: (item: QBankPaperQuestionItem) => string;
}

export const QBankPaperView = memo(function QBankPaperView({
	paperDefaults: def,
	sessionLabel,
	note,
	items,
	dualView,
	progressMap,
	onToggleProgress,
	onOpenAnswer,
	onOpenDualComparison,
	hideStudentProgress = false,
	compactHeader = false,
	renderInlineComparison,
	renderLeftControls,
	getQuestionStateClass
}: QBankPaperViewProps) {
	return (
		<article className={`gp-paper-sheet ${compactHeader ? "gp-paper-sheet--compact" : ""}`.trim()}>
			{compactHeader ? (
				<div className="gp-paper-break" role="separator" aria-label={sessionLabel}>
					<span className="gp-paper-break__label">{sessionLabel}</span>
				</div>
			) : (
				<header className="gp-paper-header">
					<h2>{def.programTitle}</h2>
					<h3>Term-End Examination: {sessionLabel}</h3>
					<h4>{def.subjectLine}</h4>
					<p>
						<strong>Time:</strong> {def.time} | <strong>Maximum Marks:</strong> {def.maxMarks}
						{def.weightage ? ` (Weightage: ${def.weightage})` : ""}
					</p>
					{note && (
						<p>
							<em>Note: {note}</em>
						</p>
					)}
				</header>
			)}

			{items.length === 0 ? (
				<p className="gp-qb-empty-msg">
					No questions match the selected filters in this paper.
				</p>
			) : (
				items.map((item) => {
					const v = item.variant;
					const { mediaSpecs } = parseQuestionPromptParts(v.questionText, v.media);
					const rawMarks = v.marksLabel ?? (v.marks !== undefined ? String(v.marks) : "");
					const marksDisplay = rawMarks ? (rawMarks.startsWith("[") ? rawMarks : `[${rawMarks}]`) : "";
					const isActiveDual = dualView?.conceptId === item.conceptId;
					const cleanUnitName = item.unitName.replace(/^Unit-\d+:\s*/, "").trim();

					const extraClass = getQuestionStateClass?.(item) ?? "";

					return (
						<section key={v.questionCode} className={`gp-paper-qsection ${extraClass}`.trim()}>
							<div
								className="gp-paper-qbody clickable"
								onClick={() =>
									onOpenAnswer({
										variant: v,
										qNumLabel: item.qNum,
										conceptId: item.conceptId,
										conceptTitle: item.conceptTitle
									})
								}
								title="Click to open Handwritten Answer Sheet"
							>
								<div className={`gp-paper-qnum ${renderLeftControls ? "gp-paper-qnum--with-controls" : ""}`.trim()}>
									{isActiveDual && <PenCircleMark />}
									<span className="gp-paper-qnum-label">{formatQNum(item.qNum)}</span>
									{renderLeftControls && (
										<div className="gp-qnum-controls" onClick={(e) => e.stopPropagation()}>
											{renderLeftControls(item)}
										</div>
									)}
								</div>
								<QBankQuestionPrompt questionText={v.questionText} media={v.media} />
								<div className="gp-paper-qmarks">{marksDisplay}</div>
							</div>

							{mediaSpecs.length > 0 && (
								<div className="gp-paper-qmedia">
									{mediaSpecs.map((ms) => (
										<RoughDiagram key={ms.key} spec={ms.spec} styleMode="clean" />
									))}
								</div>
							)}

							<RoughPencilFrame className="gp-pencil-margin-box" lightweight={compactHeader}>
								<div className="gp-pencil-note-head">
									<RoughPencilPill
										lightweight={compactHeader}
										fill="rgba(147, 197, 253, 0.34)"
										stroke="rgba(30, 58, 138, 0.72)"
										onClick={() =>
											onOpenAnswer({
												variant: v,
												qNumLabel: item.qNum,
												conceptId: item.conceptId,
												conceptTitle: item.conceptTitle
											})
										}
										title="Open Handwritten Answer Sheet"
									>
										<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
											<path d="M12 20h9" />
											<path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
										</svg>
										Show Answer
									</RoughPencilPill>
									{!item.conceptId ? (
										<RoughPencilPill
											lightweight={compactHeader}
											fill="rgba(254, 215, 170, 0.35)"
											stroke="rgba(194, 65, 12, 0.65)"
											isButton={false}
										>
											Unmapped
										</RoughPencilPill>
									) : item.otherAppearances.length > 0 ? (
										<RoughPencilPill
											lightweight={compactHeader}
											fill="rgba(253, 224, 71, 0.38)"
											stroke="rgba(120, 113, 108, 0.75)"
											onClick={() => onOpenDualComparison(item.conceptId, v.questionCode)}
											title="Show other years' similar questions in side panel"
										>
											{item.otherAppearances.length} Similar
											<span className="gp-pencil-chevron-icon" aria-hidden="true" />
										</RoughPencilPill>
									) : (
										<RoughPencilPill
											lightweight={compactHeader}
											fill="rgba(203, 213, 225, 0.28)"
											stroke="rgba(148, 163, 184, 0.7)"
											isButton={false}
										>
											Appeared once · unique
										</RoughPencilPill>
									)}
									{cleanUnitName ? (
										<RoughPencilPill
											lightweight={compactHeader}
											fill="rgba(134, 239, 172, 0.28)"
											stroke="rgba(100, 116, 139, 0.65)"
											isButton={false}
										>
											{item.blockId ? `${item.blockId} · ${cleanUnitName}` : cleanUnitName}
										</RoughPencilPill>
									) : (
										item.conceptId && (
											<RoughPencilPill
												lightweight={compactHeader}
												fill="rgba(254, 215, 170, 0.45)"
												stroke="rgba(194, 65, 12, 0.72)"
												isButton={false}
											>
												⚠️ No Unit
											</RoughPencilPill>
										)
									)}
									{!hideStudentProgress && (
										<div className="gp-progress-actions">
											<button
												type="button"
												className={`gp-prog-btn ${progressMap[item.conceptId]?.revised ? "revised" : ""}`}
												onClick={() =>
													onToggleProgress(item.conceptId, {
														revised: !progressMap[item.conceptId]?.revised
													})
												}
												title="Mark topic as Revised"
											>
												<RoughCheckCircle checked={Boolean(progressMap[item.conceptId]?.revised)} />
												<span>{progressMap[item.conceptId]?.revised ? "Revised" : "Revise"}</span>
											</button>
											<button
												type="button"
												className={`gp-prog-btn ${progressMap[item.conceptId]?.bookmarked ? "bookmarked" : ""}`}
												onClick={() =>
													onToggleProgress(item.conceptId, {
														bookmarked: !progressMap[item.conceptId]?.bookmarked
													})
												}
												title="Bookmark topic for later"
											>
												<RoughStar filled={Boolean(progressMap[item.conceptId]?.bookmarked)} />
												<span>{progressMap[item.conceptId]?.bookmarked ? "Saved" : "Save"}</span>
											</button>
										</div>
									)}
								</div>

								{item.otherAppearances.length > 0 && (
									<div className="gp-pencil-years">
										<span className="gp-pencil-years-label">Also asked:</span>
										{item.otherAppearances.map((o) => (
											<RoughPencilPill
												key={o.questionCode}
												lightweight={compactHeader}
												fill="rgba(147, 197, 253, 0.22)"
												stroke="rgba(59, 130, 246, 0.68)"
												isButton={false}
											>
												{o.session} ({o.qNum})
											</RoughPencilPill>
										))}
									</div>
								)}
							</RoughPencilFrame>
							{renderInlineComparison?.(item)}
						</section>
					);
				})
			)}
		</article>
	);
});
