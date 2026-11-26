import { useEffect, useState, type FormEvent } from "react";
import { Button, Card, Toast } from "@gyanpath/shared/ui";
import { api } from "../../core/api.js";
import { studyDataService, type SubjectItem } from "../../core/study-data.service.js";

export function EditorLecturesPage() {
	const [subjects, setSubjects] = useState<SubjectItem[]>([]);
	const [subjectId, setSubjectId] = useState("");
	const [title, setTitle] = useState("");
	const [url, setUrl] = useState("");
	const [unit, setUnit] = useState("");
	const [teacher, setTeacher] = useState("");
	const [toast, setToast] = useState<string | null>(null);

	useEffect(() => {
		void studyDataService.getSubjects().then((list) => {
			setSubjects(list);
			if (list[0]) setSubjectId(list[0].id);
		});
	}, []);

	async function handleSubmit(e: FormEvent) {
		e.preventDefault();
		await api.post("/api/admin/academic/lectures", {
			subjectId,
			title,
			url,
			unit: unit || undefined,
			teacher: teacher || undefined,
			language: "hi",
			active: true
		});
		setTitle("");
		setUrl("");
		setToast("Video lecture saved.");
	}

	return (
		<>
			<Card title="Video Lecture Editor">
				<form onSubmit={handleSubmit} style={{ display: "grid", gap: "0.75rem" }}>
					<select className="gp-select" value={subjectId} onChange={(e) => setSubjectId(e.target.value)} required>
						{subjects.map((s) => (
							<option key={s.id} value={s.id}>{s.code} — {s.title}</option>
						))}
					</select>
					<input className="gp-input" placeholder="Lecture Title" value={title} onChange={(e) => setTitle(e.target.value)} required />
					<input className="gp-input" type="url" placeholder="YouTube URL" value={url} onChange={(e) => setUrl(e.target.value)} required />
					<div className="gp-form-grid">
						<input className="gp-input" placeholder="Unit / Block" value={unit} onChange={(e) => setUnit(e.target.value)} />
						<input className="gp-input" placeholder="Teacher / Channel" value={teacher} onChange={(e) => setTeacher(e.target.value)} />
					</div>
					<div>
						<Button type="submit" variant="primary">Save Video Lecture</Button>
					</div>
				</form>
			</Card>
			<Toast message={toast} onDismiss={() => setToast(null)} />
		</>
	);
}
