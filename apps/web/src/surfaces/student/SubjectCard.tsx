import type { CSSProperties, MouseEvent } from "react";
import { useTranslation } from "react-i18next";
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

interface SessionMonthGroup {
	month: string;
	kind: "june" | "dec" | "other";
	sets: Array<{ label: string; num: string }>;
}

interface SessionYearGroup {
	year: string;
	hasSets: boolean;
	months: SessionMonthGroup[];
}

function groupSessionsByYear(sessions: string[]): SessionYearGroup[] {
	const byYear = new Map<string, Map<string, SessionMonthGroup>>();
	for (const raw of sessions) {
		const yearMatch = raw.match(/\b(20\d{2})\b/);
		const year = yearMatch ? yearMatch[1]! : "Other";
		const rest = yearMatch ? raw.replace(yearMatch[0], "").trim() : raw;
		const setMatch = rest.match(/\((Set-(\d+))\)/i) ?? rest.match(/\b(Set-(\d+))\b/i);
		const monthText = (setMatch ? rest.replace(setMatch[0], "") : rest).trim() || raw;
		const lower = monthText.toLowerCase();
		const kind: "june" | "dec" | "other" = lower.includes("june") ? "june" : lower.includes("dec") ? "dec" : "other";

		let monthMap = byYear.get(year);
		if (!monthMap) {
			monthMap = new Map();
			byYear.set(year, monthMap);
		}
		let mGroup = monthMap.get(monthText);
		if (!mGroup) {
			mGroup = { month: monthText, kind, sets: [] };
			monthMap.set(monthText, mGroup);
		}
		if (setMatch) {
			mGroup.sets.push({ label: setMatch[1]!, num: setMatch[2]! });
		}
	}
	return Array.from(byYear.entries())
		.sort(([a], [b]) => b.localeCompare(a, undefined, { numeric: true }))
		.map(([year, monthMap]) => {
			const months = Array.from(monthMap.values()).map((m) => ({
				...m,
				sets: [...m.sets].sort((a, b) => Number(a.num) - Number(b.num))
			}));
			return {
				year,
				hasSets: months.some((m) => m.sets.length > 0),
				months
			};
		});
}

export function SubjectCard({ subject, index }: SubjectCardProps) {
	const { t } = useTranslation();
	const isProject = subject.type === "PROJECT";
	const isPractical = subject.type === "PRACTICAL";
	const typeColor = isProject
		? "var(--gp-type-project)"
		: isPractical
			? "var(--gp-type-practical)"
			: "var(--gp-type-theory)";
	const typeLabel = isProject
		? t("resources.project")
		: isPractical
			? t("resources.practical")
			: t("resources.theory");
	const typeClass = isProject
		? "gp-subject-card--project"
		: isPractical
			? "gp-subject-card--practical"
			: "gp-subject-card--theory";
	const semColor = `var(--gp-sem-${Math.min(subject.semester, 6)})`;

	return (
		<div
			className="gp-card-slot"
			style={{ "--card-index": index } as CSSProperties}
			onMouseMove={handleTiltMove}
			onMouseLeave={handleTiltLeave}
		>
			<Card className={`gp-subject-card ${typeClass}`}>
				<div className="gp-subject-card__head">
					<div className="gp-subject-card__top">
						<h3>{subject.code}</h3>
						<div className="gp-subject-card__badges">
							<span className="gp-badge gp-badge--filled" style={{ "--gp-pill-color": typeColor } as CSSProperties}>
								{typeLabel}
							</span>
							<span className="gp-badge gp-badge--filled" style={{ "--gp-pill-color": semColor } as CSSProperties}>
								{t("resources.semLabel", { num: subject.semester })}
							</span>
						</div>
					</div>
					<p className="gp-muted">{subject.title}</p>
				</div>

				<div className="gp-subject-card__box">
					<div className="gp-between">
						<strong>📝 {t("card.questionPapers", { count: subject.paperCount ?? 0 })}</strong>
					</div>
					{(subject.paperSessions?.length ?? 0) > 0 && (() => {
						const yearGroups = groupSessionsByYear(subject.paperSessions!);
						const isSingleYear = yearGroups.length === 1;
						return (
							<div className="gp-session-grid" aria-label="Available paper sessions">
								{yearGroups.map(({ year, hasSets, months }) => (
									<div key={year} className={`gp-session-row ${isSingleYear || hasSets ? "gp-session-row--wide" : ""}`.trim()}>
										<span className="gp-session-row__year">{year}</span>
										<span className="gp-session-row__months">
											{months.map((m, mIdx) => (
												<span key={`${year}-${m.month}`} className="gp-session-month-group">
													{mIdx > 0 && <span className="gp-session-dot">·</span>}
													<span className={`gp-session-tag gp-session-tag--${m.kind}`}>{m.month}</span>
													{m.sets.map((s) => (
														<span key={`${year}-${m.month}-${s.label}`} className="gp-session-set" data-set={s.num}>
															<span className="gp-session-dot">·</span>
															{s.label}
														</span>
													))}
												</span>
											))}
										</span>
									</div>
								))}
							</div>
						);
					})()}
					<div className="gp-subject-card__actions-3">
						<Link to={`/subjects/${subject.id}?tab=papers&mode=pdf`} className="gp-btn gp-btn--pdf">
							📄 {t("card.pdf")}
						</Link>
						<Link to={`/subjects/${subject.id}?tab=papers&mode=html`} className="gp-btn gp-btn--html">
							🌐 {t("card.html")}
						</Link>
						{subject.questionBankEnabled ? (
							<Link to={`/question-bank?subjectId=${subject.id}`} className="gp-btn gp-btn--qbank">
								🧠 {t("card.qbank")}
							</Link>
						) : (
							<button
								type="button"
								className="gp-btn gp-btn--qbank"
								disabled
								aria-disabled="true"
								title="Question Bank not available yet"
								style={{ opacity: 0.45, cursor: "not-allowed", filter: "grayscale(0.6)" }}
							>
								🧠 {t("card.qbank")}
							</button>
						)}
					</div>
				</div>

				<div className="gp-subject-card__box gp-subject-card__box--row gp-subject-card__box--lecture">
					<div>
						<strong>{t("card.videoLectures")}</strong>
						<p className="gp-muted" style={{ fontSize: "0.82rem", margin: 0 }}>
							{t("card.videosCount", { count: subject.lectureCount ?? 0 })}
						</p>
					</div>
					<Link
						to={`/subjects/${subject.id}?tab=lectures`}
						className="gp-btn gp-btn--lecture gp-subject-card__circle-btn"
						aria-label={t("card.videoLectures")}
						title={t("card.videoLectures")}
					/>
				</div>

				<div className="gp-subject-card__box gp-subject-card__box--row gp-subject-card__box--material">
					<div>
						<strong>📚 {t("card.studyMaterial")}</strong>
						<p className="gp-muted" style={{ fontSize: "0.82rem", margin: 0 }}>
							{t("card.blocksUnits", { blocks: subject.blockCount ?? 0, units: subject.materialCount ?? 0 })}
						</p>
					</div>
					<Link
						to={`/subjects/${subject.id}?tab=materials`}
						className="gp-btn gp-btn--primary gp-subject-card__circle-btn"
						aria-label={t("card.studyMaterial")}
						title={t("card.studyMaterial")}
					/>
				</div>
			</Card>
		</div>
	);
}
