import { useMemo } from "react";
import type { ChartConfiguration } from "chart.js";
import { ChartCanvas } from "./ChartCanvas.js";
import { computeQBankAnalytics } from "./qbank-analytics.js";
import type { QBankDataset } from "./qbank.types.js";

interface QBankAnalyticsViewProps {
	dataset: QBankDataset;
	onJumpToBlock: (blockId: string) => void;
	onJumpToUnit: (blockId: string, unitId: string) => void;
	onJumpToConcept: (conceptId: string, firstQuestionCode: string) => void;
}

export function QBankAnalyticsView({
	dataset,
	onJumpToBlock,
	onJumpToUnit,
	onJumpToConcept
}: QBankAnalyticsViewProps) {
	const stats = useMemo(() => computeQBankAnalytics(dataset), [dataset]);

	const blockChartConfig = useMemo<ChartConfiguration>(
		() => ({
			type: "bar",
			data: {
				labels: stats.blockRows.map((b) => b.shortLabel),
				datasets: [
					{
						label: "EXACT Marks",
						data: stats.blockRows.map((b) => b.exactMarks),
						backgroundColor: "rgba(21, 128, 61, 0.78)"
					},
					{
						label: "SIMILAR Marks",
						data: stats.blockRows.map((b) => b.similarMarks),
						backgroundColor: "rgba(30, 58, 138, 0.78)"
					},
					{
						label: "UNIQUE Marks",
						data: stats.blockRows.map((b) => b.uniqueMarks),
						backgroundColor: "rgba(148, 163, 184, 0.65)"
					}
				]
			},
			options: {
				indexAxis: "y",
				responsive: true,
				maintainAspectRatio: false,
				onClick: (_ev, elements) => {
					const idx = elements[0]?.index;
					if (idx !== undefined && stats.blockRows[idx]) {
						onJumpToBlock(stats.blockRows[idx]!.id);
					}
				},
				plugins: {
					legend: { position: "bottom" }
				},
				scales: {
					x: { stacked: true, title: { display: true, text: "Total Marks (10 Papers)" } },
					y: { stacked: true }
				}
			}
		}),
		[stats.blockRows, onJumpToBlock]
	);

	const matchChartConfig = useMemo<ChartConfiguration>(
		() => ({
			type: "doughnut",
			data: {
				labels: [
					`EXACT (${stats.matchBreakdown.EXACT})`,
					`SIMILAR (${stats.matchBreakdown.SIMILAR})`,
					`UNIQUE (${stats.matchBreakdown.UNIQUE})`
				],
				datasets: [
					{
						data: [stats.matchBreakdown.EXACT, stats.matchBreakdown.SIMILAR, stats.matchBreakdown.UNIQUE],
						backgroundColor: ["rgba(21, 128, 61, 0.82)", "rgba(30, 58, 138, 0.82)", "rgba(148, 163, 184, 0.72)"],
						borderWidth: 2
					}
				]
			},
			options: {
				responsive: true,
				maintainAspectRatio: false,
				plugins: {
					legend: { position: "bottom" }
				}
			}
		}),
		[stats.matchBreakdown]
	);

	const unitChartConfig = useMemo<ChartConfiguration>(
		() => ({
			type: "bar",
			data: {
				labels: stats.unitRows.map((u) => u.shortLabel),
				datasets: [
					{
						label: "Total Marks",
						data: stats.unitRows.map((u) => u.totalMarks),
						backgroundColor: "rgba(30, 58, 138, 0.76)",
						borderRadius: 4
					}
				]
			},
			options: {
				responsive: true,
				maintainAspectRatio: false,
				onClick: (_ev, elements) => {
					const idx = elements[0]?.index;
					const row = idx !== undefined ? stats.unitRows[idx] : undefined;
					if (row) onJumpToUnit(row.blockId, row.id);
				},
				plugins: {
					legend: { display: false }
				},
				scales: {
					y: { beginAtZero: true, title: { display: true, text: "Marks Across 10 Papers" } }
				}
			}
		}),
		[stats.unitRows, onJumpToUnit]
	);

	const sessionChartConfig = useMemo<ChartConfiguration>(
		() => ({
			type: "bar",
			data: {
				labels: stats.sessionTrends.map((s) => s.label),
				datasets: [
					{
						label: "3x+ Repeated Marks",
						data: stats.sessionTrends.map((s) => s.highYieldMarks),
						backgroundColor: "rgba(21, 128, 61, 0.8)"
					},
					{
						label: "2x Repeated Marks",
						data: stats.sessionTrends.map((s) => s.twoXMarks),
						backgroundColor: "rgba(234, 179, 8, 0.8)"
					},
					{
						label: "Unique Marks",
						data: stats.sessionTrends.map((s) => s.uniqueMarks),
						backgroundColor: "rgba(148, 163, 184, 0.65)"
					}
				]
			},
			options: {
				responsive: true,
				maintainAspectRatio: false,
				plugins: {
					legend: { position: "bottom" }
				},
				scales: {
					x: { stacked: true },
					y: { stacked: true, beginAtZero: true, title: { display: true, text: "Paper Marks" } }
				}
			}
		}),
		[stats.sessionTrends]
	);

	const highYieldPct = stats.totalConcepts ? Math.round((stats.highYieldConcepts / stats.totalConcepts) * 100) : 0;

	return (
		<div className="gp-analytics-wrap">
			<div className="gp-stat-grid">
				<div className="gp-stat-card">
					<span className="gp-stat-label">Exam Papers</span>
					<strong className="gp-stat-value">{stats.totalPapers}</strong>
					<span className="gp-stat-sub">2021–2026 Sessions</span>
				</div>
				<div className="gp-stat-card">
					<span className="gp-stat-label">Total Questions</span>
					<strong className="gp-stat-value">{stats.totalQuestions}</strong>
					<span className="gp-stat-sub">Mapped with marks &amp; media</span>
				</div>
				<div className="gp-stat-card">
					<span className="gp-stat-label">Unique Concepts</span>
					<strong className="gp-stat-value">{stats.totalConcepts}</strong>
					<span className="gp-stat-sub">Across {dataset.blocks.length} Blocks</span>
				</div>
				<div className="gp-stat-card">
					<span className="gp-stat-label">High-Yield (3x+)</span>
					<strong className="gp-stat-value">{stats.highYieldConcepts}</strong>
					<span className="gp-stat-sub">{highYieldPct}% of all topics repeat 3x+</span>
				</div>
			</div>

			<div className="gp-chart-grid-2">
				<section className="gp-chart-card">
					<div className="gp-chart-head">
						<h3>Block-wise Marks Weightage</h3>
						<span>Click any bar to filter Paper</span>
					</div>
					<div className="gp-chart-box">
						<ChartCanvas config={blockChartConfig} />
					</div>
				</section>

				<section className="gp-chart-card">
					<div className="gp-chart-head">
						<h3>Question Repeat Nature</h3>
						<span>EXACT vs SIMILAR vs UNIQUE</span>
					</div>
					<div className="gp-chart-box">
						<ChartCanvas config={matchChartConfig} />
					</div>
				</section>
			</div>

			<div className="gp-chart-grid-2">
				<section className="gp-chart-card">
					<div className="gp-chart-head">
						<h3>Unit-wise Marks Ranking</h3>
						<span>Click a Unit bar to view questions</span>
					</div>
					<div className="gp-chart-box">
						<ChartCanvas config={unitChartConfig} />
					</div>
				</section>

				<section className="gp-chart-card">
					<div className="gp-chart-head">
						<h3>Session-by-Session Repeat Trend</h3>
						<span>How many marks come from repeated PYQs</span>
					</div>
					<div className="gp-chart-box">
						<ChartCanvas config={sessionChartConfig} />
					</div>
				</section>
			</div>

			<section className="gp-chart-card">
				<div className="gp-chart-head">
					<h3>Top High-Yield Repeated Topics</h3>
					<span>Click any topic to compare years in Paper View</span>
				</div>
				<div className="gp-analytics-table-wrap">
					<table className="gp-analytics-table">
						<thead>
							<tr>
								<th>Topic</th>
								<th>Block · Unit</th>
								<th>Repeat</th>
								<th>Type</th>
								<th>Total Marks</th>
								<th>Sessions</th>
							</tr>
						</thead>
						<tbody>
							{stats.topConcepts.map((c) => {
								const totalM = c.variants.reduce((s, v) => s + (v.marks ?? 5), 0);
								const firstV = c.variants[0]!;
								return (
									<tr
										key={c.id}
										onClick={() => onJumpToConcept(c.id, firstV.questionCode)}
										title="Click to inspect this topic in Paper View"
									>
										<td style={{ fontWeight: 700 }}>{c.title}</td>
										<td>
											{c.blockId} · {c.unitName.replace(/^Unit-\d+:\s*/, "")}
										</td>
										<td>
											<span className="gp-repeat-pill">{c.repeatCount}x</span>
										</td>
										<td>{c.dominantMatchType}</td>
										<td>{totalM}</td>
										<td style={{ fontSize: "12px", color: "var(--gp-muted)" }}>
											{c.variants.map((v) => `${v.session} (${v.qNum})`).join(", ")}
										</td>
									</tr>
								);
							})}
						</tbody>
					</table>
				</div>
			</section>
		</div>
	);
}
