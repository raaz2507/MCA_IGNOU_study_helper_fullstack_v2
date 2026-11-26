import { useEffect, useState, type FormEvent } from "react";
import { Button, Card, Toast } from "@gyanpath/shared/ui";
import { api } from "../../core/api.js";
import { studyDataService, type SubjectItem } from "../../core/study-data.service.js";

export function EditorQuestionsPage() {
	const [subjects, setSubjects] = useState<SubjectItem[]>([]);
	const [subjectId, setSubjectId] = useState("");
	const [canonicalKey, setCanonicalKey] = useState("");
	const [title, setTitle] = useState("");
	const [questionMd, setQuestionMd] = useState("");
	const [tagsText, setTagsText] = useState("");
	const [sessionsText, setSessionsText] = useState("");
	const [answerEn, setAnswerEn] = useState("");
	const [answerHinglish, setAnswerHinglish] = useState("");
	const [toast, setToast] = useState<string | null>(null);

	useEffect(() => {
		void studyDataService.getSubjects().then((list) => {
			setSubjects(list);
			if (list[0]) setSubjectId(list[0].id);
		});
	}, []);

	async function handleSubmit(e: FormEvent) {
		e.preventDefault();
		const tags = tagsText.split(",").map((t) => t.trim()).filter(Boolean);
		const appearedIn = sessionsText
			.split(",")
			.map((s) => s.trim())
			.filter(Boolean)
			.map((session) => ({ session }));

		const answers = [];
		if (answerEn.trim()) answers.push({ language: "en", mode: "exam", content: answerEn.trim() });
		if (answerHinglish.trim()) answers.push({ language: "hinglish", mode: "simple", content: answerHinglish.trim() });

		const res = await api.post<{ repeatCount: number }>("/api/admin/academic/questions", {
			subjectId,
			canonicalKey,
			title,
			questionMd,
			tags,
			appearedIn,
			answers,
			status: "PUBLISHED"
		});
		setTitle("");
		setCanonicalKey("");
		setQuestionMd("");
		setToast(`Canonical question saved (Repeated ${res.repeatCount}x).`);
	}

	return (
		<>
			<Card title="Canonical Question Bank Editor (No Duplicates)">
				<form onSubmit={handleSubmit} style={{ display: "grid", gap: "0.75rem" }}>
					<div className="gp-form-grid">
						<select className="gp-select" value={subjectId} onChange={(e) => setSubjectId(e.target.value)} required>
							{subjects.map((s) => (
								<option key={s.id} value={s.id}>{s.code} — {s.title}</option>
							))}
						</select>
						<input className="gp-input" placeholder="Canonical Key (e.g. dijkstra-algo)" value={canonicalKey} onChange={(e) => setCanonicalKey(e.target.value)} required />
					</div>
					<input className="gp-input" placeholder="Question Title" value={title} onChange={(e) => setTitle(e.target.value)} required />
					<textarea className="gp-input" rows={3} placeholder="Question Markdown" value={questionMd} onChange={(e) => setQuestionMd(e.target.value)} required />
					<div className="gp-form-grid">
						<input className="gp-input" placeholder="Tags (comma-separated: greedy, graph)" value={tagsText} onChange={(e) => setTagsText(e.target.value)} />
						<input className="gp-input" placeholder="Exam Sessions (Dec 2023, June 2024)" value={sessionsText} onChange={(e) => setSessionsText(e.target.value)} />
					</div>
					<textarea className="gp-input" rows={3} placeholder="English (Exam Mode) Answer" value={answerEn} onChange={(e) => setAnswerEn(e.target.value)} />
					<textarea className="gp-input" rows={3} placeholder="Hinglish (Simple Mode) Answer" value={answerHinglish} onChange={(e) => setAnswerHinglish(e.target.value)} />
					<div>
						<Button type="submit" variant="primary">Save Canonical Question</Button>
					</div>
				</form>
			</Card>
			<Toast message={toast} onDismiss={() => setToast(null)} />
		</>
	);
}
