import { useEffect, useState } from "react";
import { HandwrittenSheet, type SheetPaperStyle } from "@gyanpath/handwriting-engine";
import { fetchConceptAnswer, type AnswerSection } from "./qbank.api.js";
import type { QBankConceptItem, QBankVariant, ReadingStyle } from "./qbank.types.js";
import {
	RoughChitSlip,
	RoughCircleIconButton,
	RoughPencilPill,
	RoughSelectDropdown,
	RoughTornPaperBar,
	type RoughDropdownOption
} from "./RoughSketch.js";

const FONT_OPTIONS: Array<RoughDropdownOption & { mode: ReadingStyle; fontFamily: string }> = [
	{ id: "caveat", label: "Caveat", group: "Handwriting Fonts", mode: "handwritten", fontFamily: '"Caveat", "Kalam", cursive' },
	{ id: "kalam", label: "Kalam", group: "Handwriting Fonts", mode: "handwritten", fontFamily: '"Kalam", "Caveat", cursive' },
	{ id: "patrick", label: "Patrick Hand", group: "Handwriting Fonts", mode: "handwritten", fontFamily: '"Patrick Hand", "Kalam", cursive' },
	{ id: "indie", label: "Indie Flower", group: "Handwriting Fonts", mode: "handwritten", fontFamily: '"Indie Flower", "Kalam", cursive' },
	{ id: "georgia", label: "Georgia Serif", group: "Clean Fonts", mode: "clean", fontFamily: 'Georgia, "Times New Roman", serif' },
	{ id: "inter", label: "Inter Sans", group: "Clean Fonts", mode: "clean", fontFamily: '"Inter", system-ui, sans-serif' },
	{ id: "lora", label: "Lora Serif", group: "Clean Fonts", mode: "clean", fontFamily: '"Lora", Georgia, serif' },
	{ id: "sourcesans", label: "Source Sans 3", group: "Clean Fonts", mode: "clean", fontFamily: '"Source Sans 3", system-ui, sans-serif' }
];

const PAPER_OPTIONS: Array<RoughDropdownOption & { id: SheetPaperStyle }> = [
	{ id: "ruled", label: "Ruled Notebook", group: "Sheet Paper" },
	{ id: "cream", label: "Exam Cream", group: "Sheet Paper" },
	{ id: "grid", label: "Graph Grid", group: "Sheet Paper" },
	{ id: "plain", label: "Plain White", group: "Sheet Paper" }
];

interface AnswerSheetModalProps {
	subjectCode: string;
	conceptId: string;
	conceptTitle: string;
	concept?: QBankConceptItem;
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
	concept,
	variant,
	qNumLabel,
	onClose,
	onPrev,
	onNext
}: AnswerSheetModalProps) {
	const [selectedFontId, setSelectedFontId] = useState("caveat");
	const [selectedPaperId, setSelectedPaperId] = useState<SheetPaperStyle>("ruled");
	const [lang, setLang] = useState<"en" | "hi">("en");
	const [chitState, setChitState] = useState<"closed" | "opening" | "closing">("closed");
	const [answerSections, setAnswerSections] = useState<AnswerSection[] | null>(null);
	const selectedFont = FONT_OPTIONS.find((f) => f.id === selectedFontId) ?? FONT_OPTIONS[0];
	const otherSessions = (concept?.variants ?? [])
		.filter((v) => v.questionCode !== variant.questionCode)
		.map((v) => `${v.session} (Q-${v.qNum})`);
	const examFocusLabel =
		(concept?.repeatCount ?? 1) >= 3
			? `High-Yield · Asked ${concept?.repeatCount}x`
			: (concept?.repeatCount ?? 1) === 2
				? "Core Topic · Asked 2x"
				: "Focused Topic";
	const solutionScopeLabel =
		variant.matchType === "EXACT" ? "Common Concept Answer" : "Solved for this Paper";

	const toggleChit = () => {
		setChitState((prev) => (prev === "opening" ? "closing" : "opening"));
	};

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
		const prevOverflow = document.body.style.overflow;
		document.body.style.overflow = "hidden";
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") onClose();
		};
		window.addEventListener("keydown", onKey);
		return () => {
			document.body.style.overflow = prevOverflow;
			window.removeEventListener("keydown", onKey);
		};
	}, [onClose]);

	const marksDisplay = variant.marksLabel ?? (variant.marks !== undefined ? String(variant.marks) : "");

	return (
		<div className="gp-answersheet-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Answer Sheet">
			<div className="gp-answersheet-close-top" onClick={(e) => e.stopPropagation()}>
				<RoughCircleIconButton
					icon="close"
					tone="danger"
					onClick={onClose}
					ariaLabel="Close Answer Sheet"
					title="Close (Esc)"
				/>
			</div>

			<div className="gp-answersheet-modal" onClick={(e) => e.stopPropagation()}>
				<div className="gp-answersheet-scroll">
					<HandwrittenSheet
						styleMode={selectedFont.mode}
						paperStyle={selectedPaperId}
						fontFamily={selectedFont.fontFamily}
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

				<RoughTornPaperBar
					slip={
						chitState !== "closed" ? (
							<RoughChitSlip
								state={chitState}
								onAnimationEnd={() => {
									if (chitState === "closing") setChitState("closed");
								}}
							>
								<div className="gp-chit-kicker">
									{subjectCode} · {variant.session} · Q-{qNumLabel}
									{marksDisplay ? ` · ${marksDisplay} Marks` : ""}
								</div>
								<div className="gp-chit-title">
									{conceptTitle}
								</div>
								{concept && (
									<div className="gp-chit-unit">
										<span className="gp-ink-sky-bold">{concept.blockId}</span> · {concept.unitName}
									</div>
								)}
								<div className="gp-chit-meta">
									<strong>Focus:</strong> {examFocusLabel} · <strong>Type:</strong> {solutionScopeLabel}
								</div>
								{otherSessions.length > 0 && (
									<div className="gp-chit-also">
										<strong>Also asked:</strong> {otherSessions.join(", ")}
									</div>
								)}
							</RoughChitSlip>
						) : undefined
					}
				>
					<RoughPencilPill
						fill={chitState === "opening" ? "rgba(254, 240, 138, 0.65)" : "rgba(254, 249, 195, 0.4)"}
						stroke="rgba(51, 65, 85, 0.72)"
						onClick={toggleChit}
						title={chitState === "opening" ? "Hide Info Chit" : "Peek Info Chit"}
					>
						<span className="gp-pill-hand-label">
							<span>Info</span>
							<svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
								<path d={chitState === "opening" ? "M2 4l4 4 4-4" : "M2 8l4-4 4 4"} />
							</svg>
						</span>
					</RoughPencilPill>

					<RoughPencilPill
						fill={lang === "hi" ? "rgba(187, 247, 208, 0.52)" : "rgba(191, 219, 254, 0.45)"}
						stroke={lang === "hi" ? "rgba(21, 128, 61, 0.72)" : "rgba(29, 78, 216, 0.68)"}
						onClick={() => setLang((prev) => (prev === "en" ? "hi" : "en"))}
						title="Switch Answer Language (English / Hindi)"
					>
						<span className={lang === "hi" ? "gp-pill-lang--hi" : "gp-pill-lang--en"}>
							{lang === "en" ? "EN -> HI" : "HI -> EN"}
						</span>
					</RoughPencilPill>

					<RoughSelectDropdown
						labelPrefix="Font:"
						previewOptionFont
						openDirection="up"
						ariaLabel="Choose Answer Sheet Font"
						options={FONT_OPTIONS}
						value={selectedFontId}
						onChange={setSelectedFontId}
					/>

					<RoughSelectDropdown
						labelPrefix="Paper:"
						openDirection="up"
						ariaLabel="Choose Answer Sheet Paper"
						options={PAPER_OPTIONS}
						value={selectedPaperId}
						onChange={(id) => setSelectedPaperId(id as SheetPaperStyle)}
					/>

					{(onPrev || onNext) && (
						<div className="gp-row gp-nav-arrows-row">
							<RoughCircleIconButton
								icon="prev"
								disabled={!onPrev}
								onClick={onPrev}
								ariaLabel="Previous Question"
								title="Previous Question"
							/>
							<RoughCircleIconButton
								icon="next"
								disabled={!onNext}
								onClick={onNext}
								ariaLabel="Next Question"
								title="Next Question"
							/>
						</div>
					)}
				</RoughTornPaperBar>
			</div>
		</div>
	);
}
