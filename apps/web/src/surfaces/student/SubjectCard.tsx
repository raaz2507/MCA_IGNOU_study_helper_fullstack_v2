import type { CSSProperties, MouseEvent } from "react";
import { Link } from "react-router-dom";
import { Card } from "@gyanpath/shared/ui";
import type { SubjectItem } from "../../core/study-data.service.js";

interface SubjectCardProps {
	subject: SubjectItem;
	index: number;
}

function handleTiltMove(e: MouseEvent<HTMLDivElement>) {
	const rect = e.currentTarget.getBoundingClientRect();
	const px = (e.clientX - rect.left) / rect.width;
	const py = (e.clientY - rect.top) / rect.height;
	const tiltX = (py - 0.5) * -12;
	const tiltY = (px - 0.5) * 12;
	e.currentTarget.style.setProperty("--tilt-x", `${tiltX.toFixed(2)}deg`);
	e.currentTarget.style.setProperty("--tilt-y", `${tiltY.toFixed(2)}deg`);
	e.currentTarget.style.setProperty("--lift-y", "-3px");
	e.currentTarget.style.setProperty("--mx", `${(px * 100).toFixed(1)}%`);
	e.currentTarget.style.setProperty("--my", `${(py * 100).toFixed(1)}%`);
}

function handleTiltLeave(e: MouseEvent<HTMLDivElement>) {
	e.currentTarget.style.setProperty("--tilt-x", "0deg");
	e.currentTarget.style.setProperty("--tilt-y", "0deg");
	e.currentTarget.style.setProperty("--lift-y", "0px");
}

export function SubjectCard({ subject, index }: SubjectCardProps) {
	const isPractical = subject.type === "PRACTICAL";
	const typeColor = isPractical ? "var(--gp-type-practical)" : "var(--gp-type-theory)";
	const semColor = `var(--gp-sem-${Math.min(subject.semester, 6)})`;

	return (
		<div
			className="gp-card-slot"
			style={{ "--card-index": index } as CSSProperties}
			onMouseMove={handleTiltMove}
			onMouseLeave={handleTiltLeave}
		>
			<Card className={`gp-subject-card ${isPractical ? "gp-subject-card--practical" : "gp-subject-card--theory"}`}>
				<div className="gp-subject-card__head">
					<div className="gp-subject-card__top">
						<h3>{subject.code}</h3>
						<div className="gp-subject-card__badges">
							<span className="gp-badge gp-badge--filled" style={{ "--gp-pill-color": typeColor } as CSSProperties}>
								{isPractical ? "Practical" : "Theory"}
							</span>
							<span className="gp-badge gp-badge--filled" style={{ "--gp-pill-color": semColor } as CSSProperties}>
								Sem {subject.semester}
							</span>
						</div>
					</div>
					<p className="gp-muted">{subject.title}</p>
				</div>

				<div className="gp-subject-card__box">
					<div className="gp-between">
						<strong>📝 {subject.paperCount ?? 0} Question Papers</strong>
					</div>
					{(subject.paperSessions?.length ?? 0) > 0 && (
						<div className="gp-session-pills" aria-label="Available paper sessions">
							{subject.paperSessions!.map((sess) => (
								<span key={sess} className="gp-session-pill">{sess}</span>
							))}
						</div>
					)}
					<div className="gp-subject-card__actions-3">
						<Link to={`/subjects/${subject.id}?tab=papers&mode=pdf`} className="gp-btn gp-btn--pdf">
							📄 PDF
						</Link>
						<Link to={`/subjects/${subject.id}?tab=papers&mode=html`} className="gp-btn gp-btn--html">
							🌐 HTML
						</Link>
						{subject.questionBankEnabled && (
							<Link to={`/question-bank?subjectId=${subject.id}`} className="gp-btn gp-btn--qbank">
								🧠 Q-Bank
							</Link>
						)}
					</div>
				</div>

				<div className="gp-subject-card__box">
					<strong>▶ Video Lectures ({subject.lectureCount ?? 0})</strong>
					<Link to={`/subjects/${subject.id}?tab=lectures`} className="gp-btn gp-btn--lecture gp-subject-card__full-btn">
						▶ Watch Lectures
					</Link>
				</div>

				<div className="gp-subject-card__box">
					<div>
						<strong>📚 Study Material</strong>
						<p className="gp-muted" style={{ fontSize: "0.82rem" }}>
							{subject.blockCount ?? 0} Blocks • {subject.materialCount ?? 0} Units
						</p>
					</div>
					<Link to={`/subjects/${subject.id}?tab=materials`} className="gp-btn gp-btn--primary gp-subject-card__full-btn">
						Open Study Material →
					</Link>
				</div>
			</Card>
		</div>
	);
}
