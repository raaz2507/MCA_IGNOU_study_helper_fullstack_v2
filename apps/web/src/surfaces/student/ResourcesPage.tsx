import { useEffect, useState } from "react";
import { Card } from "@gyanpath/shared/ui";
import { useProgram } from "../../core/program-context.js";
import { studyDataService, type SubjectItem } from "../../core/study-data.service.js";
import { SubjectCard } from "./SubjectCard.js";

export function ResourcesPage() {
	const { selectedProgram, selectedProgramId } = useProgram();
	const [subjects, setSubjects] = useState<SubjectItem[]>([]);
	const [activeSem, setActiveSem] = useState<number | "all">("all");
	const [activeType, setActiveType] = useState<"ALL" | "THEORY" | "PRACTICAL">("ALL");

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
			<Card title={selectedProgram ? `${selectedProgram.code} — Study Resources` : "Study Resources"}>
				<div className="gp-between">
					<div className="gp-seg-group" role="group" aria-label="Filter by semester">
						<span className="gp-seg-group__label">Semester</span>
						<button
							type="button"
							className={`gp-seg-group__item ${activeSem === "all" ? "is-active" : ""}`.trim()}
							onClick={() => setActiveSem("all")}
							aria-pressed={activeSem === "all"}
						>
							All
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
								Sem {sem}
							</button>
						))}
					</div>
					<div className="gp-seg-group" role="group" aria-label="Filter by subject type">
						<span className="gp-seg-group__label">Type</span>
						<button
							type="button"
							className={`gp-seg-group__item ${activeType === "ALL" ? "is-active" : ""}`.trim()}
							onClick={() => setActiveType("ALL")}
							aria-pressed={activeType === "ALL"}
						>
							All
						</button>
						<button
							type="button"
							className={`gp-seg-group__item ${activeType === "THEORY" ? "is-active" : ""}`.trim()}
							style={{ "--gp-pill-color": "var(--gp-type-theory)" } as React.CSSProperties}
							onClick={() => setActiveType("THEORY")}
							aria-pressed={activeType === "THEORY"}
						>
							Theory
						</button>
						<button
							type="button"
							className={`gp-seg-group__item ${activeType === "PRACTICAL" ? "is-active" : ""}`.trim()}
							style={{ "--gp-pill-color": "var(--gp-type-practical)" } as React.CSSProperties}
							onClick={() => setActiveType("PRACTICAL")}
							aria-pressed={activeType === "PRACTICAL"}
						>
							Practical
						</button>
					</div>
				</div>
			</Card>

			<div className="gp-grid-cards">
				{visibleSubjects.map((subject, idx) => (
					<SubjectCard key={subject.id} subject={subject} index={idx} />
				))}
			</div>
		</>
	);
}
