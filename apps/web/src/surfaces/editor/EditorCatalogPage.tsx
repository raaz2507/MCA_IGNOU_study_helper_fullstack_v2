import { useEffect, useState, type FormEvent } from "react";
import { Badge, Button, Card, Toast } from "@gyanpath/shared/ui";
import { api } from "../../core/api.js";

type ProgramVisibility = "ACTIVE" | "COMING_SOON" | "HIDDEN";

interface AdminProgram {
	id: string;
	code: string;
	title: string;
	totalSemesters: number;
	folderName: string;
	visibility?: ProgramVisibility;
	active: boolean;
}

interface AdminSubject {
	id: string;
	programId: string;
	code: string;
	title: string;
	semester: number;
	type: string;
	folderPath: string;
	questionBankEnabled: boolean;
	status: "PUBLISHED" | "DRAFT" | "ARCHIVED";
}

const EMPTY_PROGRAM_FORM = {
	id: "",
	code: "",
	title: "",
	totalSemesters: 4,
	folderName: "",
	visibility: "ACTIVE" as ProgramVisibility
};

const EMPTY_SUBJECT_FORM = {
	id: "",
	programId: "",
	code: "",
	title: "",
	semester: 1,
	type: "THEORY",
	folderPath: "",
	questionBankEnabled: false,
	status: "PUBLISHED" as "PUBLISHED" | "DRAFT" | "ARCHIVED"
};

function getProgramVisibility(prog: AdminProgram): ProgramVisibility {
	if (prog.visibility === "ACTIVE" || prog.visibility === "COMING_SOON" || prog.visibility === "HIDDEN") {
		return prog.visibility;
	}
	return prog.active ? "ACTIVE" : "HIDDEN";
}

function getVisibilityLabel(v: ProgramVisibility): string {
	if (v === "ACTIVE") return "Live";
	if (v === "COMING_SOON") return "Coming Soon";
	return "Hidden";
}

export function EditorCatalogPage() {
	const [programs, setPrograms] = useState<AdminProgram[]>([]);
	const [selectedProgramId, setSelectedProgramId] = useState("");
	const [subjects, setSubjects] = useState<AdminSubject[]>([]);
	const [semesterFilter, setSemesterFilter] = useState<string>("ALL");
	const [search, setSearch] = useState("");
	const [mode, setMode] = useState<"SUBJECT" | "PROGRAM">("SUBJECT");
	const [programForm, setProgramForm] = useState(EMPTY_PROGRAM_FORM);
	const [subjectForm, setSubjectForm] = useState(EMPTY_SUBJECT_FORM);
	const [saving, setSaving] = useState(false);
	const [toast, setToast] = useState<string | null>(null);

	async function loadPrograms(preferredId?: string) {
		const res = await api.get<{ programs: AdminProgram[] }>("/api/admin/academic/programs");
		setPrograms(res.programs);
		const targetId = preferredId && res.programs.some((p) => p.id === preferredId) ? preferredId : res.programs[0]?.id ?? "";
		setSelectedProgramId(targetId);
		return targetId;
	}

	async function loadSubjects(programId: string, preferredSubjectId?: string) {
		if (!programId) {
			setSubjects([]);
			return;
		}
		const res = await api.get<{ subjects: AdminSubject[] }>(
			`/api/admin/academic/subjects?programId=${encodeURIComponent(programId)}`
		);
		setSubjects(res.subjects);
		const target =
			(preferredSubjectId ? res.subjects.find((s) => s.id === preferredSubjectId) : undefined) ?? res.subjects[0];
		if (target) {
			selectSubject(target);
		} else {
			setSubjectForm({ ...EMPTY_SUBJECT_FORM, programId });
		}
	}

	useEffect(() => {
		void loadPrograms().then((pid) => {
			if (pid) void loadSubjects(pid);
		});
	}, []);

	function selectSubject(sub: AdminSubject) {
		setMode("SUBJECT");
		setSubjectForm({
			id: sub.id,
			programId: sub.programId,
			code: sub.code,
			title: sub.title,
			semester: sub.semester,
			type: sub.type,
			folderPath: sub.folderPath,
			questionBankEnabled: Boolean(sub.questionBankEnabled),
			status: sub.status
		});
	}

	function openEditProgram(prog: AdminProgram) {
		setMode("PROGRAM");
		setProgramForm({
			id: prog.id,
			code: prog.code,
			title: prog.title,
			totalSemesters: prog.totalSemesters,
			folderName: prog.folderName,
			visibility: getProgramVisibility(prog)
		});
	}

	function openNewProgram() {
		setMode("PROGRAM");
		setProgramForm(EMPTY_PROGRAM_FORM);
	}

	function openNewSubject() {
		setMode("SUBJECT");
		setSubjectForm({ ...EMPTY_SUBJECT_FORM, programId: selectedProgramId });
	}

	async function handleProgramChange(newPid: string) {
		setSelectedProgramId(newPid);
		setSemesterFilter("ALL");
		setMode("SUBJECT");
		await loadSubjects(newPid);
	}

	async function handleSaveProgram(e: FormEvent) {
		e.preventDefault();
		setSaving(true);
		try {
			const res = await api.post<{ id: string }>("/api/admin/academic/programs", {
				id: programForm.id || undefined,
				code: programForm.code.trim().toUpperCase(),
				title: programForm.title.trim(),
				totalSemesters: Number(programForm.totalSemesters) || 4,
				folderName: programForm.folderName.trim() || programForm.code.trim().toUpperCase(),
				visibility: programForm.visibility,
				active: programForm.visibility === "ACTIVE"
			});
			setToast(programForm.id ? "Program updated!" : "Program created!");
			const pid = await loadPrograms(res.id);
			setProgramForm((prev) => ({ ...prev, id: res.id }));
			await loadSubjects(pid);
		} catch (err) {
			setToast(err instanceof Error ? err.message : "Failed to save program");
		} finally {
			setSaving(false);
		}
	}

	async function handleSaveSubject(e: FormEvent) {
		e.preventDefault();
		setSaving(true);
		try {
			const pid = subjectForm.programId || selectedProgramId;
			const res = await api.post<{ id: string }>("/api/admin/academic/subjects", {
				id: subjectForm.id || undefined,
				programId: pid,
				code: subjectForm.code.trim().toUpperCase(),
				title: subjectForm.title.trim(),
				semester: Number(subjectForm.semester) || 1,
				type: subjectForm.type,
				folderPath: subjectForm.folderPath.trim(),
				questionBankEnabled: subjectForm.questionBankEnabled,
				status: subjectForm.status
			});
			setToast(subjectForm.id ? "Subject updated!" : "Subject created!");
			await loadSubjects(pid, res.id);
		} catch (err) {
			setToast(err instanceof Error ? err.message : "Failed to save subject");
		} finally {
			setSaving(false);
		}
	}

	const currentProgram = programs.find((p) => p.id === selectedProgramId) ?? null;
	const semesterOptions = Array.from({ length: currentProgram?.totalSemesters ?? 6 }, (_, i) => i + 1);
	const filteredSubjects = subjects.filter((s) => {
		if (semesterFilter !== "ALL" && s.semester !== Number(semesterFilter)) return false;
		const q = search.trim().toLowerCase();
		if (!q) return true;
		return s.code.toLowerCase().includes(q) || s.title.toLowerCase().includes(q);
	});

	return (
		<div className="gp-stack">
			<Card title="Programs">
				<div className="gp-between" style={{ flexWrap: "wrap", gap: "0.75rem" }}>
					<div className="gp-row" style={{ flex: "1 1 280px" }}>
						<select
							className="gp-select"
							aria-label="Select program"
							value={selectedProgramId}
							onChange={(e) => void handleProgramChange(e.target.value)}
						>
							{programs.map((p) => (
								<option key={p.id} value={p.id}>
									{p.code} — {p.title} ({getVisibilityLabel(getProgramVisibility(p))})
								</option>
							))}
						</select>
					</div>
					<div className="gp-row">
						{currentProgram && (
							<Button type="button" onClick={() => openEditProgram(currentProgram)}>
								Edit Selected Program
							</Button>
						)}
						<Button type="button" variant="primary" onClick={openNewProgram}>
							+ New Program
						</Button>
					</div>
				</div>
			</Card>

			<div className="gp-console-split">
				<Card title={`Subjects (${filteredSubjects.length})`}>
					<div className="gp-stack">
						<div className="gp-form-grid">
							<select
								className="gp-select"
								aria-label="Filter by semester"
								value={semesterFilter}
								onChange={(e) => setSemesterFilter(e.target.value)}
							>
								<option value="ALL">All Semesters</option>
								{semesterOptions.map((sem) => (
									<option key={sem} value={String(sem)}>
										Semester {sem}
									</option>
								))}
							</select>
							<input
								className="gp-input"
								placeholder="Search subject code or title..."
								value={search}
								onChange={(e) => setSearch(e.target.value)}
							/>
						</div>

						<div className="gp-between">
							<span className="gp-muted" style={{ fontSize: "0.84rem" }}>
								Click a subject to edit its details or status.
							</span>
							<Button type="button" onClick={openNewSubject} disabled={!selectedProgramId}>
								+ New Subject
							</Button>
						</div>

						<div className="gp-console-list">
							{filteredSubjects.map((sub) => (
								<div
									key={sub.id}
									className={`gp-console-list-item${mode === "SUBJECT" && subjectForm.id === sub.id ? " is-active" : ""}`}
									onClick={() => selectSubject(sub)}
									role="button"
									tabIndex={0}
									onKeyDown={(e) => {
										if (e.key === "Enter" || e.key === " ") {
											e.preventDefault();
											selectSubject(sub);
										}
									}}
								>
									<div style={{ minWidth: 0 }}>
										<div className="gp-row" style={{ marginBottom: "0.25rem" }}>
											<Badge tone="primary">Sem {sub.semester}</Badge>
											<Badge tone={sub.status === "PUBLISHED" ? "success" : "neutral"}>{sub.status}</Badge>
											{sub.questionBankEnabled && <Badge tone="primary">Q-Bank</Badge>}
											{mode === "SUBJECT" && subjectForm.id === sub.id && <Badge tone="warning">Editing</Badge>}
										</div>
										<strong style={{ display: "block" }}>
											{sub.code} — {sub.title}
										</strong>
										<span className="gp-muted" style={{ fontSize: "0.78rem" }}>
											{sub.type} • {sub.folderPath}
										</span>
									</div>
								</div>
							))}
							{filteredSubjects.length === 0 && (
								<p className="gp-muted">No subjects match this filter. Click &quot;+ New Subject&quot; to add one.</p>
							)}
						</div>
					</div>
				</Card>

				{mode === "PROGRAM" ? (
					<Card title={programForm.id ? `Editing Program: ${programForm.code}` : "Create New Program"}>
						<form onSubmit={handleSaveProgram} className="gp-console-form">
							<div className="gp-form-section gp-form-section--blue">
								<span className="gp-form-section__title">Program Details</span>
								<div className="gp-form-grid">
									<label className="gp-console-field">
										<span>Program Code</span>
										<input
											className="gp-input"
											value={programForm.code}
											onChange={(e) => setProgramForm({ ...programForm, code: e.target.value.toUpperCase() })}
											placeholder="MCA_NEW"
											required
										/>
									</label>
									<label className="gp-console-field">
										<span>Total Semesters</span>
										<input
											className="gp-input"
											type="number"
											min={1}
											max={12}
											value={programForm.totalSemesters}
											onChange={(e) => setProgramForm({ ...programForm, totalSemesters: Number(e.target.value) })}
											required
										/>
									</label>
								</div>

								<label className="gp-console-field">
									<span>Program Title</span>
									<input
										className="gp-input"
										value={programForm.title}
										onChange={(e) => setProgramForm({ ...programForm, title: e.target.value })}
										placeholder="Master of Computer Applications"
										required
									/>
								</label>

								<label className="gp-console-field">
									<span>Storage Folder Name</span>
									<input
										className="gp-input"
										value={programForm.folderName}
										onChange={(e) => setProgramForm({ ...programForm, folderName: e.target.value })}
										placeholder="MCA_NEW"
										required
									/>
								</label>
							</div>

							<div className="gp-form-section gp-form-section--green">
								<span className="gp-form-section__title">Student Home Visibility</span>
								<label className="gp-row" style={{ cursor: "pointer" }}>
									<input
										type="radio"
										name="programVisibility"
										checked={programForm.visibility === "ACTIVE"}
										onChange={() => setProgramForm({ ...programForm, visibility: "ACTIVE" })}
									/>
									<span>Live (Active) — Full clickable card on Home page</span>
								</label>
								<label className="gp-row" style={{ cursor: "pointer" }}>
									<input
										type="radio"
										name="programVisibility"
										checked={programForm.visibility === "COMING_SOON"}
										onChange={() => setProgramForm({ ...programForm, visibility: "COMING_SOON" })}
									/>
									<span>Coming Soon — Locked preview card on Home page</span>
								</label>
								<label className="gp-row" style={{ cursor: "pointer" }}>
									<input
										type="radio"
										name="programVisibility"
										checked={programForm.visibility === "HIDDEN"}
										onChange={() => setProgramForm({ ...programForm, visibility: "HIDDEN" })}
									/>
									<span>Hidden — Completely hidden from Student site</span>
								</label>

								<div className="gp-row" style={{ marginTop: "0.35rem" }}>
									<Button type="submit" variant="primary" disabled={saving}>
										{saving ? "Saving..." : programForm.id ? "Update Program" : "Create Program"}
									</Button>
									<Button type="button" onClick={() => setMode("SUBJECT")}>
										Back to Subjects
									</Button>
								</div>
							</div>
						</form>
					</Card>
				) : (
					<Card title={subjectForm.id ? `Editing: ${subjectForm.code}` : "Create New Subject"}>
						<form onSubmit={handleSaveSubject} className="gp-console-form">
							<div className="gp-form-section gp-form-section--blue">
								<span className="gp-form-section__title">Subject Info</span>
								<div className="gp-form-grid">
									<label className="gp-console-field">
										<span>Subject Code</span>
										<input
											className="gp-input"
											value={subjectForm.code}
											onChange={(e) => setSubjectForm({ ...subjectForm, code: e.target.value.toUpperCase() })}
											placeholder="MCS-211"
											required
										/>
									</label>
									<label className="gp-console-field">
										<span>Semester</span>
										<input
											className="gp-input"
											type="number"
											min={1}
											max={12}
											value={subjectForm.semester}
											onChange={(e) => setSubjectForm({ ...subjectForm, semester: Number(e.target.value) })}
											required
										/>
									</label>
								</div>

								<label className="gp-console-field">
									<span>Subject Title</span>
									<input
										className="gp-input"
										value={subjectForm.title}
										onChange={(e) => setSubjectForm({ ...subjectForm, title: e.target.value })}
										placeholder="Design and Analysis of Algorithms"
										required
									/>
								</label>

								<div className="gp-form-grid">
									<label className="gp-console-field">
										<span>Type</span>
										<select
											className="gp-select"
											value={subjectForm.type}
											onChange={(e) => setSubjectForm({ ...subjectForm, type: e.target.value })}
										>
											<option value="THEORY">THEORY</option>
											<option value="PRACTICAL">PRACTICAL</option>
											<option value="PROJECT">PROJECT</option>
										</select>
									</label>
									<label className="gp-console-field">
										<span>Storage Folder Path</span>
										<input
											className="gp-input"
											value={subjectForm.folderPath}
											onChange={(e) => setSubjectForm({ ...subjectForm, folderPath: e.target.value })}
											placeholder="MCA_NEW/sem1/MCS-211"
											required
										/>
									</label>
								</div>
							</div>

							<div className="gp-form-section gp-form-section--green">
								<span className="gp-form-section__title">Visibility &amp; Features</span>
								<div className="gp-row" style={{ gap: "1.25rem" }}>
									<label className="gp-row" style={{ cursor: "pointer" }}>
										<input
											type="radio"
											name="subjectStatus"
											checked={subjectForm.status === "PUBLISHED"}
											onChange={() => setSubjectForm({ ...subjectForm, status: "PUBLISHED" })}
										/>
										<span>Published (Live)</span>
									</label>
									<label className="gp-row" style={{ cursor: "pointer" }}>
										<input
											type="radio"
											name="subjectStatus"
											checked={subjectForm.status === "DRAFT"}
											onChange={() => setSubjectForm({ ...subjectForm, status: "DRAFT" })}
										/>
										<span>Draft (Hidden)</span>
									</label>
								</div>

								<label className="gp-row" style={{ cursor: "pointer" }}>
									<input
										type="checkbox"
										checked={subjectForm.questionBankEnabled}
										onChange={(e) => setSubjectForm({ ...subjectForm, questionBankEnabled: e.target.checked })}
									/>
									<span>Question Bank Enabled</span>
								</label>

								<div className="gp-row" style={{ marginTop: "0.35rem" }}>
									<Button type="submit" variant="primary" disabled={saving}>
										{saving ? "Saving..." : subjectForm.id ? "Update Subject" : "Create Subject"}
									</Button>
									{!subjectForm.id && (
										<Button
											type="button"
											onClick={() => {
												if (subjects[0]) {
													selectSubject(subjects[0]);
												} else {
													setSubjectForm({ ...EMPTY_SUBJECT_FORM, programId: selectedProgramId });
												}
											}}
										>
											Cancel
										</Button>
									)}
								</div>
							</div>
						</form>
					</Card>
				)}
			</div>

			<Toast message={toast} onDismiss={() => setToast(null)} />
		</div>
	);
}
