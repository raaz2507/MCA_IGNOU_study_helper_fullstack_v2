import { formatQNum, parseQuestionPromptParts, renderInlineMathHtml } from "./qbank-format.js";
import { RoughDiagram } from "./RoughDiagram.js";
import { RoughCircleBackButton, RoughPencilFrame, RoughPencilPill } from "./RoughSketch.js";
import type { QBankConceptItem, QBankVariant } from "./qbank.types.js";

function hasDistinctNumericOrMedia(v: QBankVariant): boolean {
	if (v.media && v.media.length > 0) return true;
	return /\$[^$]+\$|\\begin\{|\\frac|\[\s*\d+(?:\s*,\s*\d+)+\s*\]|=\s*\d+/.test(v.questionText);
}

interface QBankComparisonPanelProps {
	concept: QBankConceptItem;
	variants: QBankVariant[];
	focusedQuestionCode?: string;
	onClose: () => void;
	onOpenAnswer: (target: { variant: QBankVariant; qNumLabel: string; conceptId: string; conceptTitle: string }) => void;
}

export function QBankComparisonPanel({
	concept,
	variants,
	focusedQuestionCode,
	onClose,
	onOpenAnswer
}: QBankComparisonPanelProps) {
	return (
		<aside className="gp-dual-right" aria-label="Other years appearances comparison">
			<div className="gp-dual-right-head">
				<RoughCircleBackButton
					onClick={onClose}
					ariaLabel="Back to Question Paper"
					title="Back to Question Paper"
				/>
				<div style={{ flex: "1 1 200px", fontFamily: '"Kalam", Georgia, serif' }}>
					<div style={{ fontSize: "13px", fontWeight: 600, color: "#15803d", letterSpacing: "0.01em", marginBottom: "1px" }}>
						{concept.repeatCount}x Repeated · {concept.dominantMatchType.toLowerCase()} · {concept.blockId}
					</div>
					<h3 style={{ margin: "0 0 2px 0", fontFamily: '"Kalam", Georgia, serif', fontSize: "19px", fontWeight: 700, lineHeight: 1.25, color: "#1d4ed8" }}>
						{concept.title}
					</h3>
					<div style={{ fontSize: "13.5px", lineHeight: 1.3 }}>
						{(() => {
							const match = concept.unitName.match(/^(Unit-\d+)(.*)$/i);
							if (!match) {
								return <span style={{ color: "#1e293b" }}>{concept.unitName}</span>;
							}
							return (
								<>
									<span style={{ color: "#0284c7", fontWeight: 700 }}>{match[1]}</span>
									<span style={{ color: "#1e293b" }}>{match[2]}</span>
								</>
							);
						})()}
					</div>
				</div>
			</div>

			<div style={{ fontFamily: '"Kalam", Georgia, serif', fontSize: "12.5px", color: "#64748b", marginBottom: "4px" }}>
				Other Years ({variants.length}):
			</div>

			{variants.map((ov) => {
				const { textLines, mediaSpecs } = parseQuestionPromptParts(ov.questionText, ov.media);
				const marksDisplay = ov.marksLabel ?? (ov.marks !== undefined ? String(ov.marks) : "");
				const isFocused = focusedQuestionCode === ov.questionCode;

				const showVariantAnswerBtn = hasDistinctNumericOrMedia(ov);

				const cardInner = (
					<div>
						<div className="gp-dual-variant-meta">
							<span>
								{ov.session} · {formatQNum(ov.qNum)}
							</span>
							<span style={{ fontStyle: "italic", fontWeight: 400, fontFamily: "Georgia, serif", color: "#0f172a" }}>
								{marksDisplay}
							</span>
						</div>
						<div className="gp-paper-qtext">
							{textLines.map((line, i) => (
								<p key={i} dangerouslySetInnerHTML={{ __html: renderInlineMathHtml(line) }} />
							))}
						</div>
						{mediaSpecs.map((ms) => (
							<RoughDiagram key={ms.key} spec={ms.spec} styleMode="clean" />
						))}
						{showVariantAnswerBtn && (
							<div style={{ marginTop: "8px" }}>
								<RoughPencilPill
									fill="rgba(147, 197, 253, 0.34)"
									stroke="rgba(30, 58, 138, 0.72)"
									onClick={() =>
										onOpenAnswer({
											variant: ov,
											qNumLabel: ov.qNum,
											conceptId: concept.id,
											conceptTitle: concept.title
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
							</div>
						)}
					</div>
				);

				return isFocused ? (
					<RoughPencilFrame
						key={ov.questionCode}
						className="gp-dual-variant-frame"
						stroke="rgba(30, 58, 138, 0.72)"
					>
						{cardInner}
					</RoughPencilFrame>
				) : (
					<div key={ov.questionCode} className="gp-dual-variant-card">
						{cardInner}
					</div>
				);
			})}
		</aside>
	);
}
