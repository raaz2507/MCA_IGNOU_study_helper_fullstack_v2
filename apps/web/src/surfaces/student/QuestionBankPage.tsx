import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { formatRepeatBadge, type AnswerMode, type LanguageCode } from "@gyanpath/shared";
import { Badge, Button, Card } from "@gyanpath/shared/ui";
import { useAuth } from "../../core/auth-context.js";
import { useProgram } from "../../core/program-context.js";
import { studyDataService, type QuestionWithProgress, type SubjectItem } from "../../core/study-data.service.js";

export function QuestionBankPage() {
	const [searchParams] = useSearchParams();
	const { user } = useAuth();
	const { selectedProgramId } = useProgram();
	const [subjects, setSubjects] = useState<SubjectItem[]>([]);
	const [subjectId, setSubjectId] = useState(searchParams.get("subjectId") || "");
	const [minRepeats, setMinRepeats] = useState(1);
	const [lang, setLang] = useState<LanguageCode>("en");
	const [mode, setMode] = useState<AnswerMode>("exam");
	const [questions, setQuestions] = useState<QuestionWithProgress[]>([]);

	useEffect(() => {
		void studyDataService.getSubjects(selectedProgramId || undefined).then((all) => {
			const qSubjects = all.filter((s) => s.questionBankEnabled);
			const list = qSubjects.length > 0 ? qSubjects : all;
			setSubjects(list);
			if (list.length > 0 && !list.some((s) => s.id === subjectId)) {
				setSubjectId(list[0]!.id);
			}
		});
	}, [selectedProgramId]);

	useEffect(() => {
		if (!subjectId) return;
		void studyDataService.getQuestions(subjectId, minRepeats).then(setQuestions);
	}, [subjectId, minRepeats]);

	async function toggleProgress(questionId: string, field: "completed" | "revision" | "bookmarked", current: boolean) {
		if (!user) return;
		await studyDataService.updateProgress(questionId, { [field]: !current });
		setQuestions((prev) =>
			prev.map((q) =>
				q.id === questionId
					? { ...q, progress: { completed: false, revision: false, bookmarked: false, ...q.progress, [field]: !current } }
					: q
			)
		);
	}

	return (
		<>
			<Card title="Smart Question Bank (Canonical & Deduplicated)">
				<div className="gp-row">
					<select className="gp-select" value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
						{subjects.length === 0 ? (
							<option value="">No Question Bank subjects</option>
						) : (
							subjects.map((s) => (
								<option key={s.id} value={s.id}>{s.code} — {s.title}</option>
							))
						)}
					</select>
					<select className="gp-select" value={minRepeats} onChange={(e) => setMinRepeats(Number(e.target.value))}>
						<option value={1}>All Questions</option>
						<option value={2}>Repeated 2+ Times</option>
						<option value={3}>Repeated 3+ Times</option>
					</select>
					<select className="gp-select" value={lang} onChange={(e) => setLang(e.target.value as LanguageCode)}>
						<option value="en">English</option>
						<option value="hinglish">Hinglish</option>
					</select>
					<select className="gp-select" value={mode} onChange={(e) => setMode(e.target.value as AnswerMode)}>
						<option value="exam">Exam Mode</option>
						<option value="simple">Simple Mode</option>
					</select>
				</div>
			</Card>

			<div className="gp-stack">
				{questions.map((q) => {
					const answer = q.answers.find((a) => a.language === lang && a.mode === mode) ?? q.answers[0];
					return (
						<Card key={q.id} title={q.title}>
							<div className="gp-stack">
								<div className="gp-row">
									<Badge tone={q.repeatCount >= 2 ? "warning" : "neutral"}>{formatRepeatBadge(q.repeatCount)}</Badge>
									{q.appearedIn.map((a) => (
										<Badge key={a.session} tone="primary">{a.session}</Badge>
									))}
									{q.tags.map((t) => (
										<Badge key={t}>#{t}</Badge>
									))}
								</div>
								<p style={{ margin: 0 }}>{q.questionMd}</p>
								{answer && (
									<div className="gp-card">
										<strong>Answer ({answer.language} • {answer.mode}):</strong>
										<p className="gp-muted">{answer.content}</p>
									</div>
								)}
								{user && (
									<div className="gp-row">
										<Button variant={q.progress?.completed ? "primary" : "default"} onClick={() => void toggleProgress(q.id, "completed", Boolean(q.progress?.completed))}>
											{q.progress?.completed ? "✓ Completed" : "Mark Completed"}
										</Button>
										<Button variant={q.progress?.revision ? "primary" : "default"} onClick={() => void toggleProgress(q.id, "revision", Boolean(q.progress?.revision))}>
											Revision
										</Button>
										<Button variant={q.progress?.bookmarked ? "primary" : "default"} onClick={() => void toggleProgress(q.id, "bookmarked", Boolean(q.progress?.bookmarked))}>
											Bookmark
										</Button>
									</div>
								)}
							</div>
						</Card>
					);
				})}
			</div>
		</>
	);
}
