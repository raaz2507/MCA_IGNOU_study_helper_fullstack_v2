import { useEffect, useState, type FormEvent } from "react";
import { Badge, Button, Card, Toast } from "@gyanpath/shared/ui";
import { api } from "../../core/api.js";

interface AdminProgram {
	id: string;
	code: string;
	title: string;
}

interface AdminSubject {
	id: string;
	programId: string;
	code: string;
	title: string;
	semester: number;
}

interface ResourceVariantRow {
	language: string;
	filePath: string;
}

interface AdminMaterial {
	id: string;
	subjectId: string;
	groupName: string;
	title: string;
	status: "PUBLISHED" | "DRAFT" | "ARCHIVED";
	variants: ResourceVariantRow[];
}

interface AdminPaper {
	id: string;
	subjectId: string;
	session: string;
	title: string;
	status: "PUBLISHED" | "DRAFT" | "ARCHIVED";
	variants: ResourceVariantRow[];
}

type EditorMode = "MATERIAL" | "PAPER";

const EMPTY_FORM = {
	id: "",
	groupOrSession: "",
	title: "",
	enPath: "",
	hiPath: "",
	status: "PUBLISHED" as "PUBLISHED" | "DRAFT" | "ARCHIVED"
};

export function EditorMaterialsPage() {
	const [programs, setPrograms] = useState<AdminProgram[]>([]);
	const [programId, setProgramId] = useState("");
	const [subjects, setSubjects] = useState<AdminSubject[]>([]);
	const [subjectId, setSubjectId] = useState("");
	const [mode, setMode] = useState<EditorMode>("MATERIAL");
	const [materials, setMaterials] = useState<AdminMaterial[]>([]);
	const [papers, setPapers] = useState<AdminPaper[]>([]);
	const [search, setSearch] = useState("");
	const [form, setForm] = useState(EMPTY_FORM);
	const [saving, setSaving] = useState(false);
	const [toast, setToast] = useState<string | null>(null);

	useEffect(() => {
		void api.get<{ programs: AdminProgram[] }>("/api/admin/academic/programs").then((res) => {
			setPrograms(res.programs);
			if (res.programs[0]) {
				void handleProgramChange(res.programs[0].id);
			}
		});
	}, []);

	async function handleProgramChange(nextPid: string) {
		setProgramId(nextPid);
		const res = await api.get<{ subjects: AdminSubject[] }>(
			`/api/admin/academic/subjects?programId=${encodeURIComponent(nextPid)}`
		);
		setSubjects(res.subjects);
		if (res.subjects[0]) {
			await loadSubjectItems(res.subjects[0].id, mode);
		} else {
			setSubjectId("");
			setMaterials([]);
			setPapers([]);
			setForm(EMPTY_FORM);
		}
	}

	async function loadSubjectItems(nextSid: string, targetMode: EditorMode, preferredId?: string) {
		setSubjectId(nextSid);
		if (!nextSid) return;
		const [matRes, papRes] = await Promise.all([
			api.get<{ materials: AdminMaterial[] }>(`/api/admin/academic/materials?subjectId=${encodeURIComponent(nextSid)}`),
			api.get<{ papers: AdminPaper[] }>(`/api/admin/academic/papers?subjectId=${encodeURIComponent(nextSid)}`)
		]);
		setMaterials(matRes.materials);
		setPapers(papRes.papers);

		if (targetMode === "MATERIAL") {
			const item = (preferredId ? matRes.materials.find((m) => m.id === preferredId) : undefined) ?? matRes.materials[0];
			if (item) selectMaterial(item);
			else setForm(EMPTY_FORM);
		} else {
			const item = (preferredId ? papRes.papers.find((p) => p.id === preferredId) : undefined) ?? papRes.papers[0];
			if (item) selectPaper(item);
			else setForm(EMPTY_FORM);
		}
	}

	function selectMaterial(item: AdminMaterial) {
		const en = item.variants.find((v) => v.language === "en")?.filePath ?? item.variants[0]?.filePath ?? "";
		const hi = item.variants.find((v) => v.language === "hi")?.filePath ?? "";
		setForm({
			id: item.id,
			groupOrSession: item.groupName,
			title: item.title,
			enPath: en,
			hiPath: hi,
			status: item.status
		});
	}

	function selectPaper(item: AdminPaper) {
		const en = item.variants.find((v) => v.language === "en")?.filePath ?? item.variants[0]?.filePath ?? "";
		const hi = item.variants.find((v) => v.language === "hi")?.filePath ?? "";
		setForm({
			id: item.id,
			groupOrSession: item.session,
			title: item.title,
			enPath: en,
			hiPath: hi,
			status: item.status
		});
	}

	function switchMode(nextMode: EditorMode) {
		setMode(nextMode);
		setSearch("");
		if (nextMode === "MATERIAL") {
			if (materials[0]) selectMaterial(materials[0]);
			else setForm(EMPTY_FORM);
		} else {
			if (papers[0]) selectPaper(papers[0]);
			else setForm(EMPTY_FORM);
		}
	}

	async function handleSave(e: FormEvent) {
		e.preventDefault();
		if (!subjectId) return;
		setSaving(true);
		try {
			const variants = [{ language: "en", filePath: form.enPath.trim() }];
			if (form.hiPath.trim()) variants.push({ language: "hi", filePath: form.hiPath.trim() });

			if (mode === "MATERIAL") {
				const saved = await api.post<{ id: string }>("/api/admin/academic/materials", {
					id: form.id || undefined,
					subjectId,
					groupName: form.groupOrSession.trim(),
					title: form.title.trim(),
					status: form.status,
					variants
				});
				setToast(form.id ? "Study material updated!" : "Study material created!");
				await loadSubjectItems(subjectId, "MATERIAL", saved.id);
			} else {
				const saved = await api.post<{ id: string }>("/api/admin/academic/papers", {
					id: form.id || undefined,
					subjectId,
					session: form.groupOrSession.trim(),
					title: form.title.trim(),
					status: form.status,
					variants
				});
				setToast(form.id ? "Exam paper updated!" : "Exam paper created!");
				await loadSubjectItems(subjectId, "PAPER", saved.id);
			}
		} catch (err) {
			setToast(err instanceof Error ? err.message : "Failed to save item");
		} finally {
			setSaving(false);
		}
	}

	const q = search.trim().toLowerCase();
	const filteredMaterials = materials.filter(
		(m) => !q || m.title.toLowerCase().includes(q) || m.groupName.toLowerCase().includes(q)
	);
	const filteredPapers = papers.filter(
		(p) => !q || p.title.toLowerCase().includes(q) || p.session.toLowerCase().includes(q)
	);
	const activeCount = mode === "MATERIAL" ? filteredMaterials.length : filteredPapers.length;

	return (
		<div className="gp-stack">
			<Card title="Select Course & Subject">
				<div className="gp-form-grid">
					<label className="gp-console-field">
						<span>Program</span>
						<select
							className="gp-select"
							value={programId}
							onChange={(e) => void handleProgramChange(e.target.value)}
						>
							{programs.map((p) => (
								<option key={p.id} value={p.id}>
									{p.code} — {p.title}
								</option>
							))}
						</select>
					</label>

					<label className="gp-console-field">
						<span>Subject</span>
						<select
							className="gp-select"
							value={subjectId}
							onChange={(e) => void loadSubjectItems(e.target.value, mode)}
						>
							{subjects.map((s) => (
								<option key={s.id} value={s.id}>
									Sem {s.semester} • {s.code} — {s.title}
								</option>
							))}
						</select>
					</label>

					<div className="gp-console-field">
						<span>Resource Type</span>
						<div className="gp-seg-group" style={{ width: "fit-content" }} role="tablist" aria-label="Resource type">
							<button
								type="button"
								className={`gp-seg-group__item${mode === "MATERIAL" ? " is-active" : ""}`}
								onClick={() => switchMode("MATERIAL")}
							>
								Study Materials ({materials.length})
							</button>
							<button
								type="button"
								className={`gp-seg-group__item${mode === "PAPER" ? " is-active" : ""}`}
								onClick={() => switchMode("PAPER")}
							>
								Exam Papers ({papers.length})
							</button>
						</div>
					</div>
				</div>
			</Card>

			<div className="gp-console-split">
				<Card title={`${mode === "MATERIAL" ? "Study Materials" : "Exam Papers"} (${activeCount})`}>
					<div className="gp-stack">
						<div className="gp-between" style={{ gap: "0.5rem" }}>
							<input
								className="gp-input"
								placeholder={mode === "MATERIAL" ? "Search block or title..." : "Search session or title..."}
								value={search}
								onChange={(e) => setSearch(e.target.value)}
							/>
							<Button type="button" onClick={() => setForm(EMPTY_FORM)} disabled={!subjectId}>
								+ New
							</Button>
						</div>

						<div className="gp-console-list">
							{mode === "MATERIAL" &&
								filteredMaterials.map((m) => (
									<div
										key={m.id}
										className={`gp-console-list-item${form.id === m.id ? " is-active" : ""}`}
										onClick={() => selectMaterial(m)}
										role="button"
										tabIndex={0}
										onKeyDown={(e) => {
											if (e.key === "Enter" || e.key === " ") {
												e.preventDefault();
												selectMaterial(m);
											}
										}}
									>
										<div style={{ minWidth: 0 }}>
											<div className="gp-row" style={{ marginBottom: "0.25rem" }}>
												<Badge tone="primary">{m.groupName}</Badge>
												<Badge tone={m.status === "PUBLISHED" ? "success" : "neutral"}>{m.status}</Badge>
												{m.variants.map((v) => (
													<Badge key={v.language} tone="neutral">{v.language.toUpperCase()}</Badge>
												))}
												{form.id === m.id && <Badge tone="warning">Editing</Badge>}
											</div>
											<strong style={{ display: "block" }}>{m.title}</strong>
										</div>
									</div>
								))}

							{mode === "PAPER" &&
								filteredPapers.map((p) => (
									<div
										key={p.id}
										className={`gp-console-list-item${form.id === p.id ? " is-active" : ""}`}
										onClick={() => selectPaper(p)}
										role="button"
										tabIndex={0}
										onKeyDown={(e) => {
											if (e.key === "Enter" || e.key === " ") {
												e.preventDefault();
												selectPaper(p);
											}
										}}
									>
										<div style={{ minWidth: 0 }}>
											<div className="gp-row" style={{ marginBottom: "0.25rem" }}>
												<Badge tone="primary">{p.session}</Badge>
												<Badge tone={p.status === "PUBLISHED" ? "success" : "neutral"}>{p.status}</Badge>
												{p.variants.map((v) => (
													<Badge key={v.language} tone="neutral">{v.language.toUpperCase()}</Badge>
												))}
												{form.id === p.id && <Badge tone="warning">Editing</Badge>}
											</div>
											<strong style={{ display: "block" }}>{p.title}</strong>
										</div>
									</div>
								))}

							{activeCount === 0 && (
								<p className="gp-muted">
									No {mode === "MATERIAL" ? "study materials" : "exam papers"} found for this subject. Click &quot;+ New&quot; to add one.
								</p>
							)}
						</div>
					</div>
				</Card>

				<Card
					title={
						form.id
							? `Editing: ${form.title}`
							: mode === "MATERIAL"
								? "Add Study Material"
								: "Add Exam Paper"
					}
				>
					<form onSubmit={handleSave} className="gp-console-form">
						<div className="gp-form-section gp-form-section--blue">
							<span className="gp-form-section__title">
								{mode === "MATERIAL" ? "Material Info" : "Exam Paper Info"}
							</span>
							<label className="gp-console-field">
								<span>{mode === "MATERIAL" ? "Block / Group Name" : "Exam Session"}</span>
								<input
									className="gp-input"
									value={form.groupOrSession}
									onChange={(e) => setForm({ ...form, groupOrSession: e.target.value })}
									placeholder={mode === "MATERIAL" ? "Block-1" : "June 2024"}
									required
								/>
							</label>
							<label className="gp-console-field">
								<span>Title</span>
								<input
									className="gp-input"
									value={form.title}
									onChange={(e) => setForm({ ...form, title: e.target.value })}
									placeholder={mode === "MATERIAL" ? "Unit 1 — Introduction" : "MCS-211 June 2024 Question Paper"}
									required
								/>
							</label>
						</div>

						<div className="gp-form-section gp-form-section--purple">
							<span className="gp-form-section__title">File Variants (PDF / HTML Paths)</span>
							<label className="gp-console-field">
								<span>English File Path (Required)</span>
								<input
									className="gp-input"
									value={form.enPath}
									onChange={(e) => setForm({ ...form, enPath: e.target.value })}
									placeholder="MCA_NEW/sem1/MCS-211/materials/Block-1.pdf"
									required
								/>
							</label>
							<label className="gp-console-field">
								<span>Hindi File Path (Optional)</span>
								<input
									className="gp-input"
									value={form.hiPath}
									onChange={(e) => setForm({ ...form, hiPath: e.target.value })}
									placeholder="MCA_NEW/sem1/MCS-211/materials/Block-1-hi.pdf"
								/>
							</label>
						</div>

						<div className="gp-form-section gp-form-section--green">
							<span className="gp-form-section__title">Visibility</span>
							<div className="gp-row" style={{ gap: "1.25rem" }}>
								<label className="gp-row" style={{ cursor: "pointer" }}>
									<input
										type="radio"
										name="resourceStatus"
										checked={form.status === "PUBLISHED"}
										onChange={() => setForm({ ...form, status: "PUBLISHED" })}
									/>
									<span>Published (Live)</span>
								</label>
								<label className="gp-row" style={{ cursor: "pointer" }}>
									<input
										type="radio"
										name="resourceStatus"
										checked={form.status === "DRAFT"}
										onChange={() => setForm({ ...form, status: "DRAFT" })}
									/>
									<span>Draft (Hidden)</span>
								</label>
							</div>

							<div className="gp-row" style={{ marginTop: "0.35rem" }}>
								<Button type="submit" variant="primary" disabled={saving || !subjectId}>
									{saving ? "Saving..." : form.id ? "Update" : "Create"}
								</Button>
								{!form.id && (
									<Button
										type="button"
										onClick={() => {
											if (mode === "MATERIAL" && materials[0]) selectMaterial(materials[0]);
											else if (mode === "PAPER" && papers[0]) selectPaper(papers[0]);
											else setForm(EMPTY_FORM);
										}}
									>
										Cancel
									</Button>
								)}
							</div>
						</div>
					</form>
				</Card>
			</div>

			<Toast message={toast} onDismiss={() => setToast(null)} />
		</div>
	);
}
