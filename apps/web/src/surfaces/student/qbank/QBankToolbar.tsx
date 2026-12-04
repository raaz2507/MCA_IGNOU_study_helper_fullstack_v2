import type { RepeatFilter } from "./qbank-format.js";
import type { QBankPaperSummary } from "./qbank.types.js";

export type QBankViewMode = "paper" | "analytics";

interface QBankToolbarProps {
	activeView: QBankViewMode;
	subjectCode: string;
	uniqueYears: number[];
	selectedYear: number | null;
	selectedPaperId: string;
	junePaper?: QBankPaperSummary;
	decPaper?: QBankPaperSummary;
	totalConcepts: number;
	totalPaperItems: number;
	search: string;
	blockId: string;
	unitId: string;
	repeatFilter: RepeatFilter;
	blocks: Array<{ id: string; name: string }>;
	availableUnits: Array<{ id: string; blockId: string; name: string }>;
	onChangeView: (view: QBankViewMode) => void;
	onSelectYear: (year: number) => void;
	onSelectPaper: (paperId: string) => void;
	onSearchChange: (val: string) => void;
	onBlockChange: (blockId: string) => void;
	onUnitChange: (unitId: string) => void;
	onRepeatFilterChange: (filter: RepeatFilter) => void;
}

export function QBankToolbar({
	activeView,
	subjectCode,
	uniqueYears,
	selectedYear,
	selectedPaperId,
	junePaper,
	decPaper,
	totalConcepts,
	totalPaperItems,
	search,
	blockId,
	unitId,
	repeatFilter,
	blocks,
	availableUnits,
	onChangeView,
	onSelectYear,
	onSelectPaper,
	onSearchChange,
	onBlockChange,
	onUnitChange,
	onRepeatFilterChange
}: QBankToolbarProps) {
	return (
		<div className="gp-qb-toolbar">
			<div className={`gp-qb-row ${activeView === "paper" ? "gp-qb-row-bordered" : ""}`}>
				{activeView === "paper" ? (
					<div className="gp-qb-picker-group">
						<div className="gp-seg-bar" role="group" aria-label="Select Year">
							<span className="gp-seg-label">Year</span>
							{uniqueYears.map((yr) => (
								<button
									key={yr}
									type="button"
									className={`gp-seg-btn ${selectedYear === yr ? "active" : ""}`}
									onClick={() => onSelectYear(yr)}
								>
									{yr}
								</button>
							))}
							<button
								type="button"
								className={`gp-seg-btn ${selectedPaperId === "CONSOLIDATED" ? "active" : ""}`}
								onClick={() => onSelectPaper("CONSOLIDATED")}
							>
								All ({totalConcepts})
							</button>
						</div>

						<div className="gp-seg-bar" role="group" aria-label="Select Session">
							<span className="gp-seg-label">Session</span>
							<button
								type="button"
								disabled={!junePaper}
								className={`gp-seg-btn ${junePaper && selectedPaperId === junePaper.id ? "active" : ""}`}
								onClick={() => junePaper && onSelectPaper(junePaper.id)}
							>
								June {junePaper ? `(${junePaper.items.length})` : "(—)"}
							</button>
							<button
								type="button"
								disabled={!decPaper}
								className={`gp-seg-btn ${decPaper && selectedPaperId === decPaper.id ? "active" : ""}`}
								onClick={() => decPaper && onSelectPaper(decPaper.id)}
							>
								Dec {decPaper ? `(${decPaper.items.length})` : "(—)"}
							</button>
						</div>
					</div>
				) : (
					<div style={{ fontWeight: 700, fontSize: "14px", color: "var(--gp-text)" }}>
						{subjectCode} · Exam Analytics &amp; Weightage (2021–2026)
					</div>
				)}

				<div className="gp-seg-bar" style={{ marginLeft: "auto" }} role="group" aria-label="Switch View">
					<span className="gp-seg-label">View</span>
					<button
						type="button"
						className={`gp-seg-btn ${activeView === "paper" ? "active" : ""}`}
						onClick={() => onChangeView("paper")}
					>
						Paper
					</button>
					<button
						type="button"
						className={`gp-seg-btn ${activeView === "analytics" ? "active" : ""}`}
						onClick={() => onChangeView("analytics")}
					>
						Analytics
					</button>
				</div>
			</div>

			{activeView === "paper" && (
				<div className="gp-qb-row">
					<div className="gp-qb-search-wrap">
						<input
							className="gp-input"
							style={{ width: "100%" }}
							placeholder="Search topic or question..."
							value={search}
							onChange={(e) => onSearchChange(e.target.value)}
						/>
					</div>

					<div className="gp-qb-filters-wrap">
						<select
							className="gp-select"
							value={blockId}
							onChange={(e) => {
								onBlockChange(e.target.value);
								onUnitChange("ALL");
							}}
						>
							<option value="ALL">All Blocks</option>
							{blocks.map((b) => (
								<option key={b.id} value={b.id}>
									{b.name}
								</option>
							))}
						</select>

						<select className="gp-select" value={unitId} onChange={(e) => onUnitChange(e.target.value)}>
							<option value="ALL">All Units</option>
							{availableUnits.map((u) => (
								<option key={u.id} value={u.id}>
									{u.name}
								</option>
							))}
						</select>

						<div className="gp-seg-bar" role="group" aria-label="Filter by Repeat Type">
							<span className="gp-seg-label">Type</span>
							{(
								[
									["ALL", `All (${totalPaperItems})`],
									["HIGH_YIELD", "3x+"],
									["EXACT", "EXACT"],
									["SIMILAR", "SIMILAR"],
									["UNIQUE", "UNIQUE"],
									["BOOKMARKED", "★ Saved"],
									["UNREVISED", "Pending"]
								] as Array<[RepeatFilter, string]>
							).map(([key, label]) => (
								<button
									key={key}
									type="button"
									className={`gp-seg-btn ${repeatFilter === key ? "active" : ""}`}
									onClick={() => onRepeatFilterChange(key)}
								>
									{label}
								</button>
							))}
						</div>
					</div>
				</div>
			)}
		</div>
	);
}
