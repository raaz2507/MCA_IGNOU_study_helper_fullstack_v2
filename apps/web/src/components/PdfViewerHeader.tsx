import type { LanguageCode } from "@gyanpath/shared";

export const LANGUAGE_LABELS: Record<string, string> = {
	en: "English (EN)",
	hi: "Hindi (HI)",
	hinglish: "Hinglish"
};

interface PdfViewerHeaderProps {
	displayTitle: string;
	subjectBadge: string | null;
	availableLangs: LanguageCode[];
	activeLang: LanguageCode;
	isCompare: boolean;
	leftLang: LanguageCode;
	rightLang: LanguageCode;
	syncScroll: boolean;
	onBack: () => void;
	onSingleLangChange: (lang: LanguageCode) => void;
	onToggleCompare: (compare: boolean) => void;
	onLeftLangChange: (lang: LanguageCode) => void;
	onRightLangChange: (lang: LanguageCode) => void;
	onToggleSyncScroll: (sync: boolean) => void;
}

export function PdfViewerHeader({
	displayTitle,
	subjectBadge,
	availableLangs,
	activeLang,
	isCompare,
	leftLang,
	rightLang,
	syncScroll,
	onBack,
	onSingleLangChange,
	onToggleCompare,
	onLeftLangChange,
	onRightLangChange,
	onToggleSyncScroll
}: PdfViewerHeaderProps) {
	const hasMultiLang = availableLangs.length > 1;

	return (
		<header className="gp-pdf-topbar">
			<div className="gp-pdf-topbar__left">
				<button
					type="button"
					className="gp-pdf-back-btn"
					onClick={onBack}
					aria-label="Go back"
					title="Back"
				/>
				{subjectBadge && <span className="gp-badge gp-badge--primary">{subjectBadge}</span>}
				<strong className="gp-pdf-topbar__title">{displayTitle}</strong>
			</div>

			<div className="gp-pdf-topbar__center">
				{hasMultiLang && (
					<div className="gp-pdf-center-cluster">
						{!isCompare ? (
							<select
								className="gp-select"
								value={activeLang}
								onChange={(e) => onSingleLangChange(e.target.value as LanguageCode)}
								aria-label="Select PDF language"
							>
								{availableLangs.map((langCode) => (
									<option key={langCode} value={langCode}>
										{LANGUAGE_LABELS[langCode] ?? langCode.toUpperCase()}
									</option>
								))}
							</select>
						) : (
							<select
								className="gp-select"
								value={leftLang}
								onChange={(e) => onLeftLangChange(e.target.value as LanguageCode)}
								aria-label="Left PDF language"
							>
								{availableLangs.map((langCode) => (
									<option key={langCode} value={langCode}>
										L: {LANGUAGE_LABELS[langCode] ?? langCode.toUpperCase()}
									</option>
								))}
							</select>
						)}

						<div className="gp-pdf-mode-section" role="group" aria-label="PDF view mode and scroll sync">
							<div className="gp-pdf-view-switch" role="radiogroup" aria-label="View layout">
								<button
									type="button"
									role="radio"
									aria-checked={!isCompare}
									className={`gp-pdf-view-switch__btn ${!isCompare ? "is-active" : ""}`.trim()}
									onClick={() => onToggleCompare(false)}
									title="Single View"
									aria-label="Single View"
								>
									<svg width="24" height="16" viewBox="0 0 24 16" fill="none" aria-hidden="true">
										<rect x="2" y="1.5" width="20" height="13" stroke="currentColor" strokeWidth="1.2" />
										<path d="M12 4.8L9.6 11.2M12 4.8L14.4 11.2M10.4 9.2H13.6" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
									</svg>
								</button>
								<button
									type="button"
									role="radio"
									aria-checked={isCompare}
									className={`gp-pdf-view-switch__btn ${isCompare ? "is-active" : ""}`.trim()}
									onClick={() => onToggleCompare(true)}
									title="Side-by-Side View"
									aria-label="Side-by-Side View"
								>
									<svg width="28" height="16" viewBox="0 0 28 16" fill="none" aria-hidden="true">
										<rect x="1.5" y="1.5" width="12.5" height="13" stroke="currentColor" strokeWidth="1.2" />
										<rect x="14" y="1.5" width="12.5" height="13" stroke="currentColor" strokeWidth="1.2" />
										<path d="M7.75 4.8L5.8 11.2M7.75 4.8L9.7 11.2M6.4 9.2H9.1" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" />
										<path d="M18.6 4.8V11.2M18.6 4.8H20.8C21.6 4.8 22.1 5.3 22.1 6.1C22.1 6.9 21.6 7.6 20.8 7.6H18.6M18.6 7.6H21C21.8 7.6 22.3 8.2 22.3 9.2C22.3 10.3 21.7 11.2 20.9 11.2H18.6" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round" />
									</svg>
								</button>
							</div>

							<label
								className={`gp-switch ${!isCompare ? "is-disabled" : ""}`.trim()}
								title={isCompare ? "Lock or unlock synchronized scrolling" : "Available in Side-by-Side view"}
							>
								<input
									type="checkbox"
									className="gp-switch__input"
									checked={syncScroll}
									disabled={!isCompare}
									onChange={(e) => onToggleSyncScroll(e.target.checked)}
								/>
								<span className="gp-switch__track" aria-hidden="true">
									<span className="gp-switch__thumb" />
								</span>
								<span className="gp-switch__label">Sync Scroll</span>
							</label>
						</div>

						{isCompare && (
							<select
								className="gp-select"
								value={rightLang}
								onChange={(e) => onRightLangChange(e.target.value as LanguageCode)}
								aria-label="Right PDF language"
							>
								{availableLangs.map((langCode) => (
									<option key={langCode} value={langCode}>
										R: {LANGUAGE_LABELS[langCode] ?? langCode.toUpperCase()}
									</option>
								))}
							</select>
						)}
					</div>
				)}
			</div>

			<div className="gp-pdf-topbar__right" />
		</header>
	);
}
