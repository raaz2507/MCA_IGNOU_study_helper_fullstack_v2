import { formatQNum, parseQuestionPromptParts, renderInlineMathHtml } from "./qbank-format.js";
import { RoughDiagram } from "./RoughDiagram.js";
import { RoughPencilFrame } from "./RoughSketch.js";
import type { QBankConceptItem, QBankVariant } from "./qbank.types.js";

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
				<button
					type="button"
					className="gp-circle-back-btn"
					onClick={onClose}
					aria-label="Back to Question Paper"
					title="Back to Question Paper"
				>
					<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
						<path d="M15 18l-6-6 6-6" />
					</svg>
				</button>
				<div style={{ flex: "1 1 200px" }}>
					<div style={{ fontFamily: '"Kalam", Georgia, serif', fontSize: "12.5px", color: "#475569", marginBottom: "2px" }}>
						{concept.repeatCount}x Repeated · {concept.dominantMatchType.toLowerCase()} · {concept.blockId}
					</div>
					<h3 style={{ margin: "0 0 2px 0", fontSize: "16.5px", color: "#0f172a" }}>{concept.title}</h3>
					<div style={{ fontSize: "12px", color: "#64748b" }}>{concept.unitName}</div>
				</div>
			</div>

			<div style={{ fontFamily: '"Kalam", Georgia, serif', fontSize: "12.5px", color: "#64748b", marginBottom: "4px" }}>
				Other Years ({variants.length}):
			</div>

			{variants.map((ov) => {
				const { textLines, mediaSpecs } = parseQuestionPromptParts(ov.questionText, ov.media);
				const marksDisplay = ov.marksLabel ?? (ov.marks !== undefined ? String(ov.marks) : "");
				const isFocused = focusedQuestionCode === ov.questionCode;

				const cardInner = (
					<div
						style={{ cursor: "pointer" }}
						onClick={() =>
							onOpenAnswer({
								variant: ov,
								qNumLabel: ov.qNum,
								conceptId: concept.id,
								conceptTitle: concept.title
							})
						}
						title="Click to open Handwritten Answer Sheet"
					>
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
