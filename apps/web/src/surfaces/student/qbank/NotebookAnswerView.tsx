import { useEffect, useState } from "react";
import { HandwrittenSheet } from "@gyanpath/handwriting-engine";
import { fetchConceptAnswer, type AnswerSection } from "./qbank.api.js";
import type { QBankVariant, ReadingStyle } from "./qbank.types.js";

interface AnswerSheetModalProps {
	subjectCode: string;
	conceptId: string;
	conceptTitle: string;
	variant: QBankVariant;
	qNumLabel: string;
	onClose: () => void;
	onPrev?: () => void;
	onNext?: () => void;
}

export function NotebookAnswerView({
	subjectCode,
	conceptId,
	conceptTitle,
	variant,
	qNumLabel,
	onClose,
	onPrev,
	onNext
}: AnswerSheetModalProps) {
	const [styleMode, setStyleMode] = useState<ReadingStyle>("handwritten");
	const [lang, setLang] = useState<"en" | "hi">("en");
	const [answerSections, setAnswerSections] = useState<AnswerSection[] | null>(null);

	useEffect(() => {
		let cancelled = false;
		setAnswerSections(null);
		void fetchConceptAnswer(subjectCode, conceptId, variant.questionCode, lang)
			.then((secs) => {
				if (!cancelled) setAnswerSections(secs);
			})
			.catch(() => {
				if (!cancelled) setAnswerSections(null);
			});
		return () => {
			cancelled = true;
		};
	}, [subjectCode, conceptId, variant.questionCode, lang]);

	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") onClose();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose]);

	const marksDisplay = variant.marksLabel ?? (variant.marks !== undefined ? String(variant.marks) : "");

	return (
		<div className="gp-answersheet-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Answer Sheet">
			<div className="gp-answersheet-modal" onClick={(e) => e.stopPropagation()}>
				<div className="gp-answersheet-topbar">
					<div className="gp-row" style={{ gap: "10px", alignItems: "center" }}>
						<button
							type="button"
							className="gp-circle-back-btn"
							onClick={onClose}
							aria-label="Close Answer Sheet"
							title="Close (Esc)"
						>
							<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
								<path d="M15 18l-6-6 6-6" />
							</svg>
						</button>
						<div>
							<strong style={{ fontSize: "14px" }}>
								{variant.session} · Q-{qNumLabel}
							</strong>
							<div style={{ fontSize: "12px", color: "#64748b" }}>{conceptTitle}</div>
						</div>
					</div>

					<div className="gp-row" style={{ gap: "8px", flexWrap: "wrap" }}>
						<div className="gp-seg-bar" role="group" aria-label="Answer Language">
							<button
								type="button"
								className={`gp-seg-btn ${lang === "en" ? "active" : ""}`}
								onClick={() => setLang("en")}
							>
								EN
							</button>
							<button
								type="button"
								className={`gp-seg-btn ${lang === "hi" ? "active" : ""}`}
								onClick={() => setLang("hi")}
							>
								HI
							</button>
						</div>

						<div className="gp-seg-bar" role="group" aria-label="Answer Sheet Style">
							<button
								type="button"
								className={`gp-seg-btn ${styleMode === "handwritten" ? "active" : ""}`}
								onClick={() => setStyleMode("handwritten")}
							>
								Handwritten
							</button>
							<button
								type="button"
								className={`gp-seg-btn ${styleMode === "clean" ? "active" : ""}`}
								onClick={() => setStyleMode("clean")}
							>
								Clean
							</button>
						</div>

						{(onPrev || onNext) && (
							<div className="gp-seg-bar">
								<button type="button" className="gp-seg-btn" disabled={!onPrev} onClick={onPrev}>
									← Prev
								</button>
								<button type="button" className="gp-seg-btn" disabled={!onNext} onClick={onNext}>
									Next →
								</button>
							</div>
						)}
					</div>
				</div>

				<div className="gp-answersheet-scroll">
					<HandwrittenSheet
						styleMode={styleMode}
						doc={{
							subjectCode,
							session: variant.session,
							qNum: variant.qNum,
							marks: marksDisplay,
							questionText: variant.questionText,
							questionMedia: variant.media,
							answerSections
						}}
					/>
				</div>
			</div>
		</div>
	);
}
