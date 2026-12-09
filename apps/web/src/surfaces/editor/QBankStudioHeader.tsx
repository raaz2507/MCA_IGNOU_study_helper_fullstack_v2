import type { ReactNode } from "react";

export interface QBankSubjectOption {
	programCode: string;
	subjectCode: string;
	label: string;
}

export interface QBankStatItem {
	label: string;
	value: string | number;
}

interface QBankStudioHeaderProps {
	title: string;
	programs: string[];
	programCode: string;
	onProgramChange: (programCode: string) => void;
	subjects: QBankSubjectOption[];
	subjectCode: string;
	onSubjectChange: (subjectCode: string) => void;
	extraSelectors?: ReactNode;
	stats: QBankStatItem[];
	badgeText: string;
	badgeTone?: "ready" | "pending";
	progressPct?: number;
}

export function QBankStudioHeader({
	title,
	programs,
	programCode,
	onProgramChange,
	subjects,
	subjectCode,
	onSubjectChange,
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
						<label className="gp-row gp-ed-select-label">
							<strong>Program:</strong>
							<select
								className="gp-input gp-ed-select"
								value={programCode}
								onChange={(e) => onProgramChange(e.target.value)}
							>
								{programs.length === 0 ? (
									<option value="MCA_NEW">MCA_NEW</option>
								) : (
									programs.map((p) => (
										<option key={p} value={p}>
											{p}
										</option>
									))
								)}
							</select>
						</label>

						<label className="gp-row gp-ed-select-label">
							<strong>Subject:</strong>
							<select
								className="gp-input gp-ed-select"
								value={subjectCode}
								onChange={(e) => onSubjectChange(e.target.value)}
							>
								{subjects.map((s) => (
									<option key={s.subjectCode} value={s.subjectCode}>
										{s.label}
									</option>
								))}
							</select>
						</label>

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
