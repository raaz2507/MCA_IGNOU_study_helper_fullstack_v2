import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { useProgram } from "../../core/program-context.js";
import { studyDataService, type SubjectItem } from "../../core/study-data.service.js";
import { BannerCarousel } from "./BannerCarousel.js";

function getProgramLevel(code: string): string {
	const upper = code.toUpperCase();
	if (upper.startsWith("MCA") || upper.startsWith("MSC") || upper.startsWith("MA") || upper.startsWith("MCOM")) {
		return "Post Graduation";
	}
	if (upper.startsWith("PGD")) {
		return "Diploma";
	}
	if (upper.startsWith("BCA") || upper.startsWith("BSC") || upper.startsWith("BA") || upper.startsWith("BCOM")) {
		return "Graduation";
	}
	return "Degree";
}

function groupSubjectsBySemester(subjects: SubjectItem[]): Array<[number, SubjectItem[]]> {
	const map = new Map<number, SubjectItem[]>();
	for (const sub of subjects) {
		const list = map.get(sub.semester) ?? [];
		list.push(sub);
		map.set(sub.semester, list);
	}
	return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
}

export function HomePage() {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const { programs, selectedProgramId, setSelectedProgramId } = useProgram();
	const [search, setSearch] = useState("");
	const [subjectsByProgram, setSubjectsByProgram] = useState<Record<string, SubjectItem[]>>({});

	const livePrograms = programs.filter((p) => (p.visibility ?? "ACTIVE") === "ACTIVE");
	const comingSoonDbPrograms = programs.filter((p) => p.visibility === "COMING_SOON");

	useEffect(() => {
		if (livePrograms.length === 0) return;
		let active = true;
		void Promise.all(
			livePrograms.map(async (prog) => {
				const subs = await studyDataService.getSubjects(prog.id);
				return [prog.id, subs] as const;
			})
		).then((entries) => {
			if (!active) return;
			setSubjectsByProgram(Object.fromEntries(entries));
		});
		return () => {
			active = false;
		};
	}, [programs]);

	const filteredPrograms = livePrograms.filter((p) => {
		const q = search.trim().toLowerCase();
		if (!q) return true;
		return p.code.toLowerCase().includes(q) || p.title.toLowerCase().includes(q);
	});

	function handleSelectProgram(programId: string) {
		setSelectedProgramId(programId);
		navigate("/resources");
	}

	return (
		<>
			<section className="gp-hero" aria-labelledby="gp-hero-title">
				<h1 id="gp-hero-title" className="gp-hero__title">
					Everything you need to prepare, in one calm place.
				</h1>
				<p className="gp-hero__subtitle">
					<span className="gp-hl gp-hl--teal">Study Materials</span>,{" "}
					<span className="gp-hl gp-hl--amber">Previous-Year Papers</span>,{" "}
					<span className="gp-hl gp-hl--violet">Canonical Q-Bank</span> &amp;{" "}
					<span className="gp-hl gp-hl--emerald">Video Lectures</span> — browse freely as a guest, or sign in anytime to sync your progress across devices.
				</p>
			</section>

			<BannerCarousel />

			<section className="gp-program-panel" aria-labelledby="gp-program-heading">
				<div className="gp-program-panel__head">
					<div>
						<h2 id="gp-program-heading" className="gp-program-panel__title">
							Select Your Program
						</h2>
						<p className="gp-program-panel__desc">
							Choose your IGNOU course to load its semesters and subjects.
						</p>
					</div>

					{programs.length > 1 && (
						<input
							className="gp-input gp-program-panel__search"
							placeholder="Search programs..."
							value={search}
							onChange={(e) => setSearch(e.target.value)}
						/>
					)}
				</div>

				{filteredPrograms.length === 0 ? (
					<p className="gp-program-panel__empty">
						No programs loaded yet. Set CONTENT_MANIFEST_PATH or add programs from Editor Studio.
					</p>
				) : (
					<div className="gp-program-list">
						{filteredPrograms.map((prog) => {
							const isSelected = prog.id === selectedProgramId;
							const progSubjects = subjectsByProgram[prog.id] ?? [];
							const semesterGroups = groupSubjectsBySemester(progSubjects);
							return (
								<div
									key={prog.id}
									className={`gp-program-item${isSelected ? " is-selected" : ""}`}
								>
									<div className="gp-program-item__head">
										<div className="gp-program-item__top">
											<span className="gp-program-item__code">{prog.code}</span>
											<span className="gp-program-level-pill">{getProgramLevel(prog.code)}</span>
										</div>
										<div className="gp-program-item__name">{prog.title}</div>
									</div>

									<div className="gp-program-semesters">
										{semesterGroups.length === 0 ? (
											<p className="gp-program-semesters__empty">Loading subjects...</p>
										) : (
											semesterGroups.map(([sem, subs]) => (
												<div key={sem} className="gp-program-sem-row" data-sem={sem}>
													<span className="gp-program-sem-row__label" data-sem={sem}>Sem {sem}</span>
													<div className="gp-program-sem-row__pills">
														{subs.map((sub, idx) => (
															<span
																key={sub.id}
																className="gp-program-code-tag"
																data-type={sub.type === "PROJECT" ? "project" : sub.type === "PRACTICAL" ? "practical" : "theory"}
																title={`${sub.title} (${sub.type})`}
															>
																{idx > 0 && <span className="gp-program-code-dot">·</span>}
																{sub.code}
															</span>
														))}
													</div>
												</div>
											))
										)}
										{prog.programGuidePath && (
											<Link
												to={`/pdf-viewer?src=${encodeURIComponent(prog.programGuidePath)}&title=${encodeURIComponent(`${prog.code} Programme Guide`)}`}
												className="gp-program-guide-row"
											>
												{t("home.programmeGuide")}
											</Link>
										)}
									</div>

									<div className="gp-program-item__meta">
										<span className="gp-program-item__stats">
											{t("home.semestersCount", { count: prog.totalSemesters })} • {t("home.subjectsCount", { count: progSubjects.length })}
										</span>
										<button
											type="button"
											className="gp-program-open-btn"
											onClick={() => handleSelectProgram(prog.id)}
										>
											<span>{t("home.open")}</span>
											<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
												<path d="M9 18l6-6-6-6" />
											</svg>
										</button>
									</div>
								</div>
							);
						})}

						{search.trim() === "" &&
							comingSoonDbPrograms.map((prog) => (
								<div key={prog.id} className="gp-program-item is-coming-soon" aria-disabled="true">
									<div className="gp-program-item__head">
										<div className="gp-program-item__top">
											<span className="gp-program-item__code">{prog.code}</span>
											<span className="gp-program-level-pill">{getProgramLevel(prog.code)}</span>
										</div>
										<div className="gp-program-item__name">{prog.title}</div>
									</div>

									<div className="gp-program-coming-soon-body">
										<span className="gp-coming-soon-badge">Coming Soon</span>
										<p>
											Study materials, previous-year papers, and question bank for {prog.code} are being prepared.
										</p>
									</div>

									<div className="gp-program-item__meta">
										<span className="gp-program-item__stats">{prog.totalSemesters} Semesters</span>
										<span className="gp-program-item__soon-label">In Progress</span>
									</div>
								</div>
							))}
					</div>
				)}
			</section>
		</>
	);
}
