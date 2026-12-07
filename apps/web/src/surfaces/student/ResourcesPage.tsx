import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Card } from "@gyanpath/shared/ui";
import { useProgram } from "../../core/program-context.js";
import { studyDataService, type SubjectItem } from "../../core/study-data.service.js";
import { SubjectCard } from "./SubjectCard.js";

export function ResourcesPage() {
	const { t } = useTranslation();
	const { selectedProgram, selectedProgramId } = useProgram();
	const [subjects, setSubjects] = useState<SubjectItem[]>([]);
	const [activeSem, setActiveSem] = useState<number | "all">("all");
	const [activeType, setActiveType] = useState<"ALL" | "THEORY" | "PRACTICAL" | "PROJECT">("ALL");

	useEffect(() => {
		setActiveSem("all");
		setActiveType("ALL");
		if (!selectedProgramId) return;
		void studyDataService.getSubjects(selectedProgramId).then(setSubjects);
	}, [selectedProgramId]);

	const semesters = Array.from(new Set(subjects.map((s) => s.semester))).sort((a, b) => a - b);
	const visibleSubjects = subjects.filter((s) => {
		if (activeSem !== "all" && s.semester !== activeSem) return false;
		if (activeType !== "ALL" && s.type !== activeType) return false;
		return true;
	});

	return (
		<>
			<Card title={selectedProgram ? `${selectedProgram.code} — ${t("resources.studyResources")}` : t("resources.studyResources")}>
				<div className="gp-between">
					<div className="gp-seg-group" role="group" aria-label="Filter by semester">
						<span className="gp-seg-group__label">{t("resources.semester")}</span>
						<button
							type="button"
							className={`gp-seg-group__item ${activeSem === "all" ? "is-active" : ""}`.trim()}
							onClick={() => setActiveSem("all")}
							aria-pressed={activeSem === "all"}
						>
							{t("resources.all")}
						</button>
						{semesters.map((sem) => (
							<button
								key={sem}
								type="button"
								className={`gp-seg-group__item ${activeSem === sem ? "is-active" : ""}`.trim()}
								style={{ "--gp-pill-color": `var(--gp-sem-${Math.min(sem, 6)})` } as React.CSSProperties}
								onClick={() => setActiveSem(sem)}
								aria-pressed={activeSem === sem}
							>
								{t("resources.semLabel", { num: sem })}
							</button>
						))}
					</div>
					<div className="gp-seg-group" role="group" aria-label="Filter by subject type">
						<span className="gp-seg-group__label">{t("resources.type")}</span>
						<button
							type="button"
							className={`gp-seg-group__item ${activeType === "ALL" ? "is-active" : ""}`.trim()}
							onClick={() => setActiveType("ALL")}
							aria-pressed={activeType === "ALL"}
						>
							{t("resources.all")}
						</button>
						<button
							type="button"
							className={`gp-seg-group__item ${activeType === "THEORY" ? "is-active" : ""}`.trim()}
							style={{ "--gp-pill-color": "var(--gp-type-theory)" } as React.CSSProperties}
							onClick={() => setActiveType("THEORY")}
							aria-pressed={activeType === "THEORY"}
						>
							{t("resources.theory")}
						</button>
						<button
							type="button"
							className={`gp-seg-group__item ${activeType === "PRACTICAL" ? "is-active" : ""}`.trim()}
							style={{ "--gp-pill-color": "var(--gp-type-practical)" } as React.CSSProperties}
							onClick={() => setActiveType("PRACTICAL")}
							aria-pressed={activeType === "PRACTICAL"}
						>
							{t("resources.practical")}
						</button>
						<button
							type="button"
							className={`gp-seg-group__item ${activeType === "PROJECT" ? "is-active" : ""}`.trim()}
							style={{ "--gp-pill-color": "var(--gp-type-project)" } as React.CSSProperties}
							onClick={() => setActiveType("PROJECT")}
							aria-pressed={activeType === "PROJECT"}
						>
							{t("resources.project")}
						</button>
					</div>
				</div>
			</Card>

			<div className="gp-grid-cards">
				{selectedProgram?.programGuidePath && (
					<article className="gp-card gp-subject-card gp-guide-card">
						<div className="gp-guide-card__frame">
							<div className="gp-guide-card__top">
								<span
									className="gp-badge gp-badge--filled gp-guide-card__badge"
									style={{ "--gp-pill-color": "var(--gp-primary)" } as React.CSSProperties}
								>
									{selectedProgram.code}
								</span>
								<span
									className="gp-badge gp-badge--filled gp-guide-card__badge"
									style={{ "--gp-pill-color": "var(--gp-type-project)" } as React.CSSProperties}
								>
									Programme Guide
								</span>
							</div>

							<div className="gp-guide-card__hero">
								<h3 className="gp-guide-card__3d-title">
									<span className="gp-guide-card__line gp-guide-card__line--accent">PROGRAMME</span>
									<span className="gp-guide-card__line">GUIDE &amp;</span>
									<span className="gp-guide-card__line gp-guide-card__line--sub">SYLLABUS</span>
								</h3>

								<div className="gp-guide-card__ribbons">
									<span className="gp-guide-card__ribbon gp-guide-card__ribbon--accent">
										OFFICIAL {selectedProgram.code} HANDBOOK
									</span>
									<span className="gp-guide-card__ribbon gp-guide-card__ribbon--dark">
										RULES &amp; COURSE STRUCTURE
									</span>
								</div>
							</div>

							<div className="gp-guide-card__actions">
								<Link
									to={`/pdf-viewer?src=${encodeURIComponent(selectedProgram.programGuidePath)}&title=${encodeURIComponent(`${selectedProgram.code} Programme Guide`)}`}
									className="gp-btn gp-btn--primary gp-guide-card__btn"
								>
									<span>Open Programme Guide</span>
								</Link>
							</div>
						</div>
					</article>
				)}
				{visibleSubjects.map((subject, idx) => (
					<SubjectCard key={subject.id} subject={subject} index={idx} />
				))}
			</div>
		</>
	);
}
