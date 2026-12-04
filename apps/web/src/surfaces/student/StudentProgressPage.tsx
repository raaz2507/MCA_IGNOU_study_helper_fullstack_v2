import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { ChartConfiguration } from "chart.js";
import { useProgram } from "../../core/program-context.js";
import { studyDataService, type SubjectItem } from "../../core/study-data.service.js";
import { ChartCanvas } from "./qbank/ChartCanvas.js";
import { fetchSubjectQBank } from "./qbank/qbank.api.js";
import {
	loadAllProgress,
	loadSubjectProgress,
	updateConceptProgress,
	type ConceptProgressEntry,
	type ProgressMap
} from "./qbank/qbank-progress.js";
import type { QBankDataset } from "./qbank/qbank.types.js";
import "./qbank/qbank.css";

export function StudentProgressPage() {
	const navigate = useNavigate();
	const { selectedProgram, selectedProgramId } = useProgram();
	const [programSubjects, setProgramSubjects] = useState<SubjectItem[]>([]);
	const [allProgress, setAllProgress] = useState<ConceptProgressEntry[]>([]);
	const [subjectCode, setSubjectCode] = useState("MCS-211");
	const [dataset, setDataset] = useState<QBankDataset | null>(null);
	const [progressMap, setProgressMap] = useState<ProgressMap>({});
	const [subjectLoading, setSubjectLoading] = useState(true);
	const [subjectError, setSubjectError] = useState<string | null>(null);

	useEffect(() => {
		if (!selectedProgramId) return;
		let cancelled = false;
		void Promise.all([studyDataService.getSubjects(selectedProgramId), loadAllProgress()]).then(([subjs, prog]) => {
			if (cancelled) return;
			setProgramSubjects(subjs);
			setAllProgress(prog);
			if (subjs.length > 0 && !subjs.some((s) => s.code.toUpperCase() === subjectCode.toUpperCase())) {
				const preferred = subjs.find((s) => s.code.toUpperCase() === "MCS-211") ?? subjs[0]!;
				setSubjectCode(preferred.code);
			}
		});
		return () => {
			cancelled = true;
		};
	}, [selectedProgramId]);

	useEffect(() => {
		let cancelled = false;
		setSubjectLoading(true);
		setSubjectError(null);
		setDataset(null);
		void Promise.all([fetchSubjectQBank(subjectCode, "en"), loadSubjectProgress(subjectCode)])
			.then(([ds, pm]) => {
				if (cancelled) return;
				setDataset(ds);
				setProgressMap(pm);
			})
			.catch(() => {
				if (cancelled) return;
				setSubjectError(`Question Bank syllabus data for ${subjectCode} is not added yet.`);
			})
			.finally(() => {
				if (!cancelled) setSubjectLoading(false);
			});
		return () => {
			cancelled = true;
		};
	}, [subjectCode]);

	const programOverview = useMemo(() => {
		const progressBySubject = new Map<string, { revised: number; saved: number }>();
		for (const item of allProgress) {
			const sc = item.subjectCode.toUpperCase();
			const cur = progressBySubject.get(sc) ?? { revised: 0, saved: 0 };
			if (item.revised) cur.revised += 1;
			if (item.bookmarked) cur.saved += 1;
			progressBySubject.set(sc, cur);
		}

		const semesterMap = new Map<number, { semester: number; subjects: number; revised: number; saved: number }>();
		let totalRevised = 0;
		let totalSaved = 0;
		let activeSubjects = 0;

		for (const subj of programSubjects) {
			const st = progressBySubject.get(subj.code.toUpperCase()) ?? { revised: 0, saved: 0 };
			if (st.revised > 0 || st.saved > 0) activeSubjects += 1;
			totalRevised += st.revised;
			totalSaved += st.saved;

			const semRow = semesterMap.get(subj.semester) ?? {
				semester: subj.semester,
				subjects: 0,
				revised: 0,
				saved: 0
			};
			semRow.subjects += 1;
			semRow.revised += st.revised;
			semRow.saved += st.saved;
			semesterMap.set(subj.semester, semRow);
		}

		return {
			totalSubjects: programSubjects.length,
			activeSubjects,
			totalRevised,
			totalSaved,
			semesters: Array.from(semesterMap.values()).sort((a, b) => a.semester - b.semester)
		};
	}, [programSubjects, allProgress]);

	const semesterChartConfig = useMemo<ChartConfiguration>(
		() => ({
			type: "bar",
			data: {
				labels: programOverview.semesters.map((s) => `Sem ${s.semester} (${s.subjects} subj)`),
				datasets: [
					{
						label: "Revised Concepts",
						data: programOverview.semesters.map((s) => s.revised),
						backgroundColor: "rgba(21, 128, 61, 0.8)"
					},
					{
						label: "Saved / Bookmarked",
						data: programOverview.semesters.map((s) => s.saved),
						backgroundColor: "rgba(234, 179, 8, 0.82)"
					}
				]
			},
			options: {
				responsive: true,
				maintainAspectRatio: false,
				plugins: { legend: { position: "bottom" } },
				scales: {
					y: { beginAtZero: true, ticks: { precision: 0 }, title: { display: true, text: "Concepts" } }
				}
			}
		}),
		[programOverview.semesters]
	);

	const summary = useMemo(() => {
		if (!dataset) return null;
		const totalConcepts = dataset.concepts.length;
		const revisedConcepts = dataset.concepts.filter((c) => progressMap[c.id]?.revised).length;
		const savedConcepts = dataset.concepts.filter((c) => progressMap[c.id]?.bookmarked);
		const highYield = dataset.concepts.filter((c) => c.repeatCount >= 3);
		const highYieldRevised = highYield.filter((c) => progressMap[c.id]?.revised).length;
		const pendingHighYield = highYield.filter((c) => !progressMap[c.id]?.revised);

		const blocks = dataset.blocks.map((b) => {
			const blockConcepts = dataset.concepts.filter((c) => c.blockId === b.id);
			const blockRevised = blockConcepts.filter((c) => progressMap[c.id]?.revised).length;
			const units = dataset.units
				.filter((u) => u.blockId === b.id)
				.map((u) => {
					const uConcepts = blockConcepts.filter((c) => c.unitId === u.id);
					const uRevised = uConcepts.filter((c) => progressMap[c.id]?.revised).length;
					return {
						id: u.id,
						name: u.name,
						total: uConcepts.length,
						revised: uRevised,
						pct: uConcepts.length ? Math.round((uRevised / uConcepts.length) * 100) : 0
					};
				});
			return {
				id: b.id,
				name: b.name,
				total: blockConcepts.length,
				revised: blockRevised,
				pct: blockConcepts.length ? Math.round((blockRevised / blockConcepts.length) * 100) : 0,
				units
			};
		});

		return {
			totalConcepts,
			revisedConcepts,
			revisedPct: totalConcepts ? Math.round((revisedConcepts / totalConcepts) * 100) : 0,
			savedConcepts,
			highYieldTotal: highYield.length,
			highYieldRevised,
			highYieldPct: highYield.length ? Math.round((highYieldRevised / highYield.length) * 100) : 0,
			pendingHighYield,
			blocks
		};
	}, [dataset, progressMap]);

	const blockChartConfig = useMemo<ChartConfiguration | null>(() => {
		if (!summary) return null;
		return {
			type: "bar",
			data: {
				labels: summary.blocks.map((b) => `${b.id}: ${b.name.replace(/^Block-\d+:\s*/i, "").slice(0, 22)}`),
				datasets: [
					{
						label: "Revised",
						data: summary.blocks.map((b) => b.revised),
						backgroundColor: "rgba(21, 128, 61, 0.8)"
					},
					{
						label: "Pending",
						data: summary.blocks.map((b) => Math.max(0, b.total - b.revised)),
						backgroundColor: "rgba(148, 163, 184, 0.55)"
					}
				]
			},
			options: {
				responsive: true,
				maintainAspectRatio: false,
				onClick: (_ev, elements) => {
					const idx = elements[0]?.index;
					const blk = idx !== undefined ? summary.blocks[idx] : undefined;
					if (blk && dataset) {
						navigate(`/question-bank?subjectCode=${encodeURIComponent(dataset.subjectCode)}&block=${encodeURIComponent(blk.id)}`);
					}
				},
				plugins: { legend: { position: "bottom" } },
				scales: {
					x: { stacked: true },
					y: { stacked: true, beginAtZero: true, ticks: { precision: 0 }, title: { display: true, text: "Concepts" } }
				}
			}
		};
	}, [summary, dataset, navigate]);

	const readinessChartConfig = useMemo<ChartConfiguration | null>(() => {
		if (!summary) return null;
		const savedPending = summary.savedConcepts.filter((c) => !progressMap[c.id]?.revised).length;
		const remaining = Math.max(0, summary.totalConcepts - summary.revisedConcepts - savedPending);
		return {
			type: "doughnut",
			data: {
				labels: [
					`Revised (${summary.revisedConcepts})`,
					`Saved / Pending (${savedPending})`,
					`Not Started (${remaining})`
				],
				datasets: [
					{
						data: [summary.revisedConcepts, savedPending, remaining],
						backgroundColor: ["rgba(21, 128, 61, 0.82)", "rgba(234, 179, 8, 0.82)", "rgba(148, 163, 184, 0.55)"],
						borderWidth: 2
					}
				]
			},
			options: {
				responsive: true,
				maintainAspectRatio: false,
				plugins: { legend: { position: "bottom" } }
			}
		};
	}, [summary, progressMap]);

	const handleToggle = (cid: string, patch: { revised?: boolean; bookmarked?: boolean }) => {
		if (!dataset) return;
		void updateConceptProgress(dataset.subjectCode, cid, patch, progressMap).then((nextMap) => {
			setProgressMap(nextMap);
			void loadAllProgress().then(setAllProgress);
		});
	};

	const handleExportProgressJson = () => {
		const bySubject = new Map<
			string,
			{ revisedCount: number; bookmarkedCount: number; revisedConceptIds: string[]; bookmarkedConceptIds: string[] }
		>();
		for (const item of allProgress) {
			const sc = item.subjectCode.toUpperCase();
			const cur = bySubject.get(sc) ?? {
				revisedCount: 0,
				bookmarkedCount: 0,
				revisedConceptIds: [],
				bookmarkedConceptIds: []
			};
			if (item.revised) {
				cur.revisedCount += 1;
				cur.revisedConceptIds.push(item.conceptId);
			}
			if (item.bookmarked) {
				cur.bookmarkedCount += 1;
				cur.bookmarkedConceptIds.push(item.conceptId);
			}
			bySubject.set(sc, cur);
		}

		const payload = {
			reportType: "GYANPATH_STUDENT_PROGRESS_REPORT",
			version: "2.0.0",
			generatedAt: new Date().toISOString(),
			program: {
				code: selectedProgram?.code ?? "UNKNOWN",
				title: selectedProgram?.title ?? "IGNOU Programme"
			},
			summary: {
				totalSubjects: programOverview.totalSubjects,
				activeSubjects: programOverview.activeSubjects,
				totalRevised: programOverview.totalRevised,
				totalBookmarked: programOverview.totalSaved
			},
			semesterBreakdown: programOverview.semesters.map((s) => ({
				semester: s.semester,
				subjects: s.subjects,
				revised: s.revised,
				bookmarked: s.saved
			})),
			subjectDetails: programSubjects.map((s) => {
				const st = bySubject.get(s.code.toUpperCase()) ?? {
					revisedCount: 0,
					bookmarkedCount: 0,
					revisedConceptIds: [],
					bookmarkedConceptIds: []
				};
				return {
					semester: s.semester,
					subjectCode: s.code,
					subjectTitle: s.title,
					...st
				};
			})
		};

		const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8;" });
		const url = URL.createObjectURL(blob);
		const a = document.createElement("a");
		a.href = url;
		a.download = `gyanpath-progress-report-${new Date().toISOString().slice(0, 10)}.json`;
		a.click();
		URL.revokeObjectURL(url);
	};

	return (
		<div className="gp-backup-page">
			<header className="gp-backup-hero">
				<h1>My Preparation Progress</h1>
				<p>
					Overall {selectedProgram?.code ?? "Program"} readiness across semesters, plus detailed subject-level Block &amp; Unit tracking.
				</p>
			</header>

			{/* Section 1: Overall Program Progress */}
			<section className="gp-chart-card">
				<div className="gp-chart-head">
					<h3>Overall {selectedProgram?.code ?? "Program"} Progress</h3>
					<div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem", alignItems: "center" }}>
						<span>
							{programOverview.activeSubjects} / {programOverview.totalSubjects} subjects started · {programOverview.totalRevised} Revised ·{" "}
							{programOverview.totalSaved} Saved
						</span>
						<button type="button" className="gp-btn gp-btn-outline" onClick={handleExportProgressJson}>
							Export Progress Report (JSON)
						</button>
					</div>
				</div>
				{programOverview.semesters.length > 0 && (
					<div className="gp-chart-box" style={{ height: "230px" }}>
						<ChartCanvas config={semesterChartConfig} />
					</div>
				)}
			</section>

			{/* Section 2: Per-Subject Deep Dive */}
			<div className="gp-prep-card">
				<div className="gp-prep-info">
					<strong>Subject Breakdown</strong>
					<span style={{ fontSize: "12.5px", color: "var(--gp-muted)" }}>
						Select a subject to inspect Block/Unit progress, High-Yield coverage, and saved topics
					</span>
				</div>
				<select
					className="gp-select"
					aria-label="Select subject for progress"
					value={subjectCode}
					onChange={(e) => setSubjectCode(e.target.value)}
				>
					{programSubjects.length > 0 ? (
						programSubjects.map((s) => (
							<option key={s.id} value={s.code}>
								Sem {s.semester} · {s.code} — {s.title}
							</option>
						))
					) : (
						<option value="MCS-211">MCS-211</option>
					)}
				</select>
			</div>

			{subjectLoading && <p style={{ color: "var(--gp-muted)" }}>Loading {subjectCode} progress...</p>}
			{subjectError && !subjectLoading && (
				<section className="gp-chart-card">
					<p style={{ margin: 0, color: "var(--gp-muted)" }}>{subjectError}</p>
				</section>
			)}

			{dataset && summary && (
				<>
					<div className="gp-stat-grid">
						<div className="gp-stat-card">
							<span className="gp-stat-label">Concepts Revised</span>
							<strong className="gp-stat-value">
								{summary.revisedConcepts} / {summary.totalConcepts}
							</strong>
							<span className="gp-stat-sub">{summary.revisedPct}% syllabus completed</span>
						</div>
						<div className="gp-stat-card">
							<span className="gp-stat-label">High-Yield (3x+) Coverage</span>
							<strong className="gp-stat-value">{summary.highYieldPct}%</strong>
							<span className="gp-stat-sub">
								{summary.highYieldRevised} / {summary.highYieldTotal} most-repeated topics done
							</span>
						</div>
						<div className="gp-stat-card">
							<span className="gp-stat-label">Saved / Bookmarked</span>
							<strong className="gp-stat-value">{summary.savedConcepts.length}</strong>
							<span className="gp-stat-sub">Marked for quick revision</span>
						</div>
						<div className="gp-stat-card">
							<span className="gp-stat-label">Pending High-Yield</span>
							<strong className="gp-stat-value">{summary.pendingHighYield.length}</strong>
							<span className="gp-stat-sub">Priority topics left to revise</span>
						</div>
					</div>

					{blockChartConfig && readinessChartConfig && (
						<div className="gp-chart-grid-2">
							<section className="gp-chart-card">
								<div className="gp-chart-head">
									<h3>Block-wise Preparation Progress</h3>
									<span>Click a bar to open Block</span>
								</div>
								<div className="gp-chart-box">
									<ChartCanvas config={blockChartConfig} />
								</div>
							</section>

							<section className="gp-chart-card">
								<div className="gp-chart-head">
									<h3>Overall Syllabus Readiness</h3>
									<span>Revised vs Saved vs Remaining</span>
								</div>
								<div className="gp-chart-box">
									<ChartCanvas config={readinessChartConfig} />
								</div>
							</section>
						</div>
					)}

					<section className="gp-chart-card">
						<div className="gp-chart-head">
							<h3>Block &amp; Unit-wise Syllabus Roadmap</h3>
							<span>Click any Unit to open its questions</span>
						</div>
						<div className="gp-prog-blocks-grid">
							{summary.blocks.map((blk) => (
								<div key={blk.id} className="gp-prog-block-box">
									<div className="gp-prep-title-row">
										<strong>
											{blk.id} · {blk.name.replace(/^Block-\d+:\s*/i, "")}
										</strong>
										<span>
											{blk.revised} / {blk.total} ({blk.pct}%)
										</span>
									</div>
									<div className="gp-prep-bar">
										<div className="gp-prep-fill" style={{ width: `${blk.pct}%` }} />
									</div>
									<div className="gp-prog-unit-list">
										{blk.units.map((u) => (
											<button
												key={u.id}
												type="button"
												className="gp-prog-unit-row"
												onClick={() =>
													navigate(
														`/question-bank?subjectCode=${encodeURIComponent(dataset.subjectCode)}&block=${encodeURIComponent(blk.id)}&unit=${encodeURIComponent(u.id)}`
													)
												}
											>
												<span className="gp-prog-unit-name">{u.name}</span>
												<span className="gp-prog-unit-meta">
													{u.revised}/{u.total}
												</span>
											</button>
										))}
									</div>
								</div>
							))}
						</div>
					</section>

					<div className="gp-chart-grid-2">
						<section className="gp-chart-card">
							<div className="gp-chart-head">
								<h3>Pending High-Yield (3x+) Topics</h3>
								<span>{summary.pendingHighYield.length} left</span>
							</div>
							{summary.pendingHighYield.length === 0 ? (
								<p style={{ margin: 0, fontSize: "13.5px", color: "#15803d", fontWeight: 600 }}>
									All 3x+ High-Yield topics are revised!
								</p>
							) : (
								<div className="gp-prog-topic-list">
									{summary.pendingHighYield.map((c) => (
										<div key={c.id} className="gp-prog-topic-item">
											<button
												type="button"
												className="gp-prog-topic-link"
												onClick={() =>
													navigate(
														`/question-bank?subjectCode=${encodeURIComponent(dataset.subjectCode)}&concept=${encodeURIComponent(c.id)}`
													)
												}
											>
												<strong>{c.title}</strong>
												<span>
													{c.repeatCount}x · {c.blockId} · {c.unitName.replace(/^Unit-\d+:\s*/, "")}
												</span>
											</button>
											<button type="button" className="gp-prog-btn" onClick={() => handleToggle(c.id, { revised: true })}>
												✓ Mark Revised
											</button>
										</div>
									))}
								</div>
							)}
						</section>

						<section className="gp-chart-card">
							<div className="gp-chart-head">
								<h3>Saved / Bookmarked Topics</h3>
								<span>{summary.savedConcepts.length} saved</span>
							</div>
							{summary.savedConcepts.length === 0 ? (
								<p style={{ margin: 0, fontSize: "13.5px", color: "var(--gp-muted)" }}>
									No topics bookmarked yet. Click &ldquo;☆ Save&rdquo; on any question in Question Bank.
								</p>
							) : (
								<div className="gp-prog-topic-list">
									{summary.savedConcepts.map((c) => {
										const isRev = Boolean(progressMap[c.id]?.revised);
										return (
											<div key={c.id} className="gp-prog-topic-item">
												<button
													type="button"
													className="gp-prog-topic-link"
													onClick={() =>
														navigate(
															`/question-bank?subjectCode=${encodeURIComponent(dataset.subjectCode)}&concept=${encodeURIComponent(c.id)}`
														)
													}
												>
													<strong>{c.title}</strong>
													<span>
														{c.repeatCount}x · {c.blockId} · {c.unitName.replace(/^Unit-\d+:\s*/, "")}
													</span>
												</button>
												<div style={{ display: "inline-flex", gap: "6px" }}>
													<button
														type="button"
														className={`gp-prog-btn ${isRev ? "revised" : ""}`}
														onClick={() => handleToggle(c.id, { revised: !isRev })}
													>
														{isRev ? "✓ Revised" : "○ Revise"}
													</button>
													<button
														type="button"
														className="gp-prog-btn bookmarked"
														onClick={() => handleToggle(c.id, { bookmarked: false })}
														title="Remove bookmark"
													>
														★
													</button>
												</div>
											</div>
										);
									})}
								</div>
							)}
						</section>
					</div>
				</>
			)}
		</div>
	);
}
