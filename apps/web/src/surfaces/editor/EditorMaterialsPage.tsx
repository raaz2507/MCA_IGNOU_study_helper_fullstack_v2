import { useEffect, useState, type FormEvent } from "react";
import { Button, Card, Toast } from "@gyanpath/shared/ui";
import { api } from "../../core/api.js";
import { studyDataService, type SubjectItem } from "../../core/study-data.service.js";

export function EditorMaterialsPage() {
	const [subjects, setSubjects] = useState<SubjectItem[]>([]);
	const [subjectId, setSubjectId] = useState("");
	const [groupName, setGroupName] = useState("");
	const [title, setTitle] = useState("");
	const [enPath, setEnPath] = useState("");
	const [hiPath, setHiPath] = useState("");
	const [toast, setToast] = useState<string | null>(null);

	useEffect(() => {
		void studyDataService.getSubjects().then((list) => {
			setSubjects(list);
			if (list[0]) setSubjectId(list[0].id);
		});
	}, []);

	async function handleSubmit(e: FormEvent) {
		e.preventDefault();
		const variants = [{ language: "en", filePath: enPath }];
		if (hiPath.trim()) variants.push({ language: "hi", filePath: hiPath.trim() });

		await api.post("/api/admin/academic/materials", {
			subjectId,
			groupName,
			title,
			status: "PUBLISHED",
			variants
		});
		setTitle("");
		setEnPath("");
		setHiPath("");
		setToast("Study material saved with multi-language variants.");
	}

	return (
		<>
			<Card title="Study Material Editor (Multi-Language)">
				<form onSubmit={handleSubmit} style={{ display: "grid", gap: "0.75rem" }}>
					<div className="gp-form-grid">
						<select className="gp-select" value={subjectId} onChange={(e) => setSubjectId(e.target.value)} required>
							{subjects.map((s) => (
								<option key={s.id} value={s.id}>{s.code} — {s.title}</option>
							))}
						</select>
						<input className="gp-input" placeholder="Block / Group Name" value={groupName} onChange={(e) => setGroupName(e.target.value)} required />
					</div>
					<input className="gp-input" placeholder="Material Title" value={title} onChange={(e) => setTitle(e.target.value)} required />
					<div className="gp-form-grid">
						<input className="gp-input" placeholder="English PDF Path" value={enPath} onChange={(e) => setEnPath(e.target.value)} required />
						<input className="gp-input" placeholder="Hindi PDF Path (Optional)" value={hiPath} onChange={(e) => setHiPath(e.target.value)} />
					</div>
					<div>
						<Button type="submit" variant="primary">Save Study Material</Button>
					</div>
				</form>
			</Card>
			<Toast message={toast} onDismiss={() => setToast(null)} />
		</>
	);
}
