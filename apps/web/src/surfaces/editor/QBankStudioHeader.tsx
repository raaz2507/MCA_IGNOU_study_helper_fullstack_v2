import type { ReactNode } from "react";
import { ProgramSubjectBar, type ProgramSubjectSelection } from "./ProgramSubjectBar.js";

export interface QBankStatItem {
	label: string;
	value: string | number;
}

interface QBankStudioHeaderProps {
	title: string;
	preferredSubjectCode?: string;
	subjectSuffix?: (subjectCode: string) => string | undefined;
	onProgramSubjectSelect: (selection: ProgramSubjectSelection) => void;
	extraSelectors?: ReactNode;
	stats: QBankStatItem[];
	badgeText: string;
	badgeTone?: "ready" | "pending";
	progressPct?: number;
}

export function QBankStudioHeader({
	title,
	preferredSubjectCode,
	subjectSuffix,
	onProgramSubjectSelect,
	extraSelectors,
	stats,
	badgeText,
	badgeTone = "pending",
	progressPct = 0
}: QBankStudioHeaderProps) {
	return (
		<>
			<div className="gp-ed-panel gp-ed-header-panel">
				<div className="gp-row gp-ed-header-row">
					<h1 className="gp-ed-studio-title">{title}</h1>

					<div className="gp-row gp-ed-selectors">
						<ProgramSubjectBar
							layout="inline"
							preferredSubjectCode={preferredSubjectCode}
							subjectSuffix={subjectSuffix}
							onSelect={onProgramSubjectSelect}
						/>

						{extraSelectors}
					</div>
				</div>
			</div>

			<div className="gp-ed-panel gp-ed-stats-panel">
				<div className="gp-row gp-ed-stats-row">
					<div className="gp-row gp-ed-stats-items">
						{stats.map((st) => (
							<span key={st.label}>
								<strong>{st.label}:</strong> {st.value}
							</span>
						))}
					</div>
					<span className={`gp-ed-badge ${badgeTone === "ready" ? "gp-ed-badge--translated" : "gp-ed-badge--draft"}`}>
						{badgeText}
					</span>
				</div>
				<div className="gp-ed-progress-track">
					<div className="gp-ed-progress-fill" style={{ width: `${Math.max(0, Math.min(100, progressPct))}%` }} />
				</div>
			</div>
		</>
	);
}
