import { useEffect, useState, type FormEvent } from "react";
import { Badge, Button, Card, Toast } from "@gyanpath/shared/ui";
import { VideoPlayerModal } from "../../components/VideoLecturePlayer.js";
import { api } from "../../core/api.js";
import type { LectureItem } from "../../core/study-data.service.js";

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

interface AdminLecture {
	id: string;
	subjectId: string;
	title: string;
	description?: string | null;
	unit?: string | null;
	url: string;
	teacher?: string | null;
	language: "en" | "hi" | "hinglish";
	sortOrder: number;
	active: boolean;
}

type DiffFieldKey = "title" | "teacher" | "description";

interface DiffEntry {
	key: DiffFieldKey;
	label: string;
	oldValue: string;
	newValue: string;
	accepted: boolean;
}

const EMPTY_FORM = {
	id: "",
	url: "",
	title: "",
	description: "",
	unit: "",
	teacher: "",
	language: "hi" as "en" | "hi" | "hinglish",
	sortOrder: 0,
	active: true
};

export function EditorLecturesPage() {
	const [programs, setPrograms] = useState<AdminProgram[]>([]);
	const [programId, setProgramId] = useState("");
	const [subjects, setSubjects] = useState<AdminSubject[]>([]);
	const [subjectId, setSubjectId] = useState("");
	const [lectures, setLectures] = useState<AdminLecture[]>([]);
	const [search, setSearch] = useState("");
	const [form, setForm] = useState(EMPTY_FORM);
	const [saving, setSaving] = useState(false);
	const [fetchingMeta, setFetchingMeta] = useState(false);
	const [previewLecture, setPreviewLecture] = useState<LectureItem | null>(null);
	const [diffEntries, setDiffEntries] = useState<DiffEntry[] | null>(null);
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
			await loadLectures(res.subjects[0].id);
		} else {
			setSubjectId("");
			setLectures([]);
			setForm(EMPTY_FORM);
		}
	}

	async function loadLectures(nextSid: string, preferredId?: string) {
		setSubjectId(nextSid);
		if (!nextSid) return;
		const res = await api.get<{ lectures: AdminLecture[] }>(
			`/api/admin/academic/lectures?subjectId=${encodeURIComponent(nextSid)}`
		);
		setLectures(res.lectures);
		const item = (preferredId ? res.lectures.find((l) => l.id === preferredId) : undefined) ?? res.lectures[0];
		if (item) selectLecture(item);
		else setForm(EMPTY_FORM);
	}

	function selectLecture(item: AdminLecture) {
		setForm({
			id: item.id,
			url: item.url,
			title: item.title,
			description: item.description || "",
			unit: item.unit || "",
			teacher: item.teacher || "",
			language: item.language || "hi",
			sortOrder: item.sortOrder ?? 0,
			active: Boolean(item.active)
		});
	}

	async function handleFetchMeta() {
		if (!form.url.trim()) {
			setToast("Please paste a YouTube URL first");
			return;
		}
		setFetchingMeta(true);
		try {
			const meta = await api.get<{ title: string; teacher: string; description: string }>(
				`/api/admin/academic/lectures/fetch-meta?url=${encodeURIComponent(form.url.trim())}`
			);

			const candidates: Array<{ key: DiffFieldKey; label: string; oldValue: string; newValue: string }> = [
				{ key: "title", label: "Title", oldValue: form.title.trim(), newValue: meta.title.trim() },
				{ key: "teacher", label: "Teacher / Channel", oldValue: form.teacher.trim(), newValue: meta.teacher.trim() },
				{ key: "description", label: "Description", oldValue: form.description.trim(), newValue: meta.description.trim() }
			];

			const conflicts: DiffEntry[] = [];
			const directUpdates: Partial<typeof form> = {};

			for (const c of candidates) {
				if (!c.newValue) continue;
				if (!c.oldValue) {
					directUpdates[c.key] = c.newValue;
				} else if (c.oldValue !== c.newValue) {
					conflicts.push({ ...c, accepted: true });
				}
			}

			if (Object.keys(directUpdates).length > 0) {
				setForm((prev) => ({ ...prev, ...directUpdates }));
			}

			if (conflicts.length > 0) {
				setDiffEntries(conflicts);
			} else if (Object.keys(directUpdates).length > 0) {
				setToast("YouTube info loaded!");
			} else {
				setToast("Existing details already match YouTube.");
			}
		} catch (err) {
			setToast(err instanceof Error ? err.message : "Failed to fetch YouTube info");
		} finally {
			setFetchingMeta(false);
		}
	}

	function applyDiffSelection() {
		if (!diffEntries) return;
		const patch: Partial<typeof form> = {};
		for (const entry of diffEntries) {
			if (entry.accepted) {
				patch[entry.key] = entry.newValue;
			}
		}
		setForm((prev) => ({ ...prev, ...patch }));
		setDiffEntries(null);
		setToast("Selected YouTube fields updated.");
	}

	async function handleSave(e: FormEvent) {
		e.preventDefault();
		if (!subjectId) return;
		setSaving(true);
		try {
			const saved = await api.post<{ id: string }>("/api/admin/academic/lectures", {
				id: form.id || undefined,
				subjectId,
				title: form.title.trim(),
				description: form.description.trim() || null,
				unit: form.unit.trim() || undefined,
				url: form.url.trim(),
				teacher: form.teacher.trim() || undefined,
				language: form.language,
				sortOrder: Number(form.sortOrder) || 0,
				active: form.active
			});
			setToast(form.id ? "Video lecture updated!" : "Video lecture created!");
			await loadLectures(subjectId, saved.id);
		} catch (err) {
			setToast(err instanceof Error ? err.message : "Failed to save lecture");
		} finally {
			setSaving(false);
		}
	}

	async function handleDelete(id: string) {
		if (!window.confirm("Delete this video lecture?")) return;
		await api.delete(`/api/admin/academic/lectures/${encodeURIComponent(id)}`);
		setToast("Video lecture deleted");
		await loadLectures(subjectId);
	}

	const q = search.trim().toLowerCase();
	const filtered = lectures.filter(
		(l) =>
			!q ||
			l.title.toLowerCase().includes(q) ||
			(l.unit || "").toLowerCase().includes(q) ||
			(l.teacher || "").toLowerCase().includes(q)
	);

	return (
		<div className="gp-stack">
			<Card title="Select Course & Subject">
				<div className="gp-form-grid">
					<label className="gp-console-field">
						<span>Program</span>
						<select className="gp-select" value={programId} onChange={(e) => void handleProgramChange(e.target.value)}>
							{programs.map((p) => (
								<option key={p.id} value={p.id}>
									{p.code} — {p.title}
								</option>
							))}
						</select>
					</label>

					<label className="gp-console-field">
						<span>Subject</span>
						<select className="gp-select" value={subjectId} onChange={(e) => void loadLectures(e.target.value)}>
							{subjects.map((s) => (
								<option key={s.id} value={s.id}>
									Sem {s.semester} • {s.code} — {s.title}
								</option>
							))}
						</select>
					</label>
				</div>
			</Card>

			<div className="gp-console-split">
				<Card title={`Video Lectures (${filtered.length})`}>
					<div className="gp-stack">
						<div className="gp-between" style={{ gap: "0.5rem" }}>
							<input
								className="gp-input"
								placeholder="Search title, unit, or teacher..."
								value={search}
								onChange={(e) => setSearch(e.target.value)}
							/>
							<Button type="button" onClick={() => setForm(EMPTY_FORM)} disabled={!subjectId}>
								+ New
							</Button>
						</div>

						<div className="gp-console-list">
							{filtered.map((lec) => (
								<div
									key={lec.id}
									className={`gp-console-list-item${form.id === lec.id ? " is-active" : ""}`}
									onClick={() => selectLecture(lec)}
									role="button"
									tabIndex={0}
									onKeyDown={(e) => {
										if (e.key === "Enter" || e.key === " ") {
											e.preventDefault();
											selectLecture(lec);
										}
									}}
								>
									<div style={{ minWidth: 0 }}>
										<div className="gp-row" style={{ marginBottom: "0.25rem" }}>
											{lec.unit && <Badge tone="primary">{lec.unit}</Badge>}
											<Badge tone={lec.active ? "success" : "neutral"}>{lec.active ? "Active" : "Paused"}</Badge>
											<Badge tone="neutral">{lec.language.toUpperCase()}</Badge>
											{form.id === lec.id && <Badge tone="warning">Editing</Badge>}
										</div>
										<strong style={{ display: "block" }}>{lec.title}</strong>
										<span className="gp-muted" style={{ fontSize: "0.78rem" }}>
											{lec.teacher ? `${lec.teacher} • ` : ""}Order: {lec.sortOrder}
										</span>
									</div>
									<div className="gp-row" onClick={(e) => e.stopPropagation()}>
										<Button type="button" variant="danger" onClick={() => void handleDelete(lec.id)}>
											Delete
										</Button>
									</div>
								</div>
							))}
							{filtered.length === 0 && (
								<p className="gp-muted">No video lectures yet for this subject. Click &quot;+ New&quot; to add one.</p>
							)}
						</div>
					</div>
				</Card>

				<Card title={form.id ? `Editing: ${form.title}` : "Add Video Lecture"}>
					<form onSubmit={handleSave} className="gp-console-form">
						<div className="gp-form-section gp-form-section--purple">
							<span className="gp-form-section__title">Step 1 — YouTube Video Link</span>
							<label className="gp-console-field">
								<span>YouTube / Video URL</span>
								<div className="gp-row" style={{ gap: "0.5rem" }}>
									<input
										className="gp-input"
										style={{ flex: 1 }}
										type="url"
										value={form.url}
										onChange={(e) => setForm({ ...form, url: e.target.value })}
										placeholder="https://www.youtube.com/watch?v=..."
										required
									/>
									<Button type="button" onClick={() => void handleFetchMeta()} disabled={fetchingMeta}>
										{fetchingMeta ? "Fetching..." : "Fetch Info"}
									</Button>
									<Button
										type="button"
										disabled={!form.url.trim()}
										onClick={() =>
											setPreviewLecture({
												id: form.id || "preview",
												subjectId,
												title: form.title.trim() || "Lecture Preview",
												description: form.description.trim() || null,
												unit: form.unit.trim() || null,
												teacher: form.teacher.trim() || null,
												language: form.language,
												url: form.url.trim()
											})
										}
									>
										▶ Play
									</Button>
								</div>
							</label>
						</div>

						<div className="gp-form-section gp-form-section--blue">
							<span className="gp-form-section__title">Step 2 — Lecture Info</span>
							<label className="gp-console-field">
								<span>Lecture Title</span>
								<input
									className="gp-input"
									value={form.title}
									onChange={(e) => setForm({ ...form, title: e.target.value })}
									placeholder="e.g. Unit 1: Asymptotic Notations"
									required
								/>
							</label>
							<label className="gp-console-field">
								<span>Description (Editable — auto-fetched or custom)</span>
								<textarea
									className="gp-input"
									rows={3}
									value={form.description}
									onChange={(e) => setForm({ ...form, description: e.target.value })}
									placeholder="Video summary or key topics covered..."
								/>
							</label>
							<div className="gp-form-grid">
								<label className="gp-console-field">
									<span>Unit / Block (Optional)</span>
									<input
										className="gp-input"
										value={form.unit}
										onChange={(e) => setForm({ ...form, unit: e.target.value })}
										placeholder="Block-1 / Unit-1"
									/>
								</label>
								<label className="gp-console-field">
									<span>Teacher / Channel (Optional)</span>
									<input
										className="gp-input"
										value={form.teacher}
										onChange={(e) => setForm({ ...form, teacher: e.target.value })}
										placeholder="IGNOU / Gate Smashers"
									/>
								</label>
							</div>
						</div>

						<div className="gp-form-section gp-form-section--green">
							<span className="gp-form-section__title">Step 3 — Language, Order &amp; Visibility</span>
							<div className="gp-form-grid">
								<label className="gp-console-field">
									<span>Language</span>
									<select
										className="gp-select"
										value={form.language}
										onChange={(e) => setForm({ ...form, language: e.target.value as "en" | "hi" | "hinglish" })}
									>
										<option value="hi">Hindi</option>
										<option value="en">English</option>
										<option value="hinglish">Hinglish</option>
									</select>
								</label>
								<label className="gp-console-field">
									<span>Sort Order</span>
									<input
										className="gp-input"
										type="number"
										value={form.sortOrder}
										onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) })}
									/>
								</label>
							</div>

							<div className="gp-row" style={{ gap: "1.25rem" }}>
								<label className="gp-row" style={{ cursor: "pointer" }}>
									<input
										type="radio"
										name="lectureActive"
										checked={form.active}
										onChange={() => setForm({ ...form, active: true })}
									/>
									<span>Active (Visible)</span>
								</label>
								<label className="gp-row" style={{ cursor: "pointer" }}>
									<input
										type="radio"
										name="lectureActive"
										checked={!form.active}
										onChange={() => setForm({ ...form, active: false })}
									/>
									<span>Paused (Hidden)</span>
								</label>
							</div>

							<div className="gp-row" style={{ marginTop: "0.35rem" }}>
								<Button type="submit" variant="primary" disabled={saving || !subjectId}>
									{saving ? "Saving..." : form.id ? "Update Lecture" : "Create Lecture"}
								</Button>
								{!form.id && (
									<Button
										type="button"
										onClick={() => {
											if (lectures[0]) selectLecture(lectures[0]);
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

			{diffEntries && (
				<div className="gp-diff-backdrop" role="dialog" aria-modal="true" aria-label="Compare YouTube Changes">
					<div className="gp-diff-modal">
						<div className="gp-diff-modal__head">
							<h3>Existing Details Found — Compare Before Replacing</h3>
							<Button type="button" onClick={() => setDiffEntries(null)}>
								✕
							</Button>
						</div>

						{diffEntries.map((entry, idx) => (
							<div key={entry.key} className="gp-diff-block">
								<div className="gp-diff-block__head">
									<span>{entry.label}</span>
									<label className="gp-row" style={{ cursor: "pointer" }}>
										<input
											type="checkbox"
											checked={entry.accepted}
											onChange={(e) =>
												setDiffEntries((prev) =>
													prev
														? prev.map((item, i) => (i === idx ? { ...item, accepted: e.target.checked } : item))
														: null
												)
											}
										/>
										<span>Replace with fetched</span>
									</label>
								</div>
								<div className="gp-diff-cols">
									<div className="gp-diff-pane gp-diff-pane--old">
										<strong>- Current (अभी का)</strong>
										{entry.oldValue}
									</div>
									<div className="gp-diff-pane gp-diff-pane--new">
										<strong>+ Fetched (YouTube से नया)</strong>
										{entry.newValue}
									</div>
								</div>
							</div>
						))}

						<div className="gp-between" style={{ flexWrap: "wrap", gap: "0.5rem" }}>
							<Button type="button" onClick={() => setDiffEntries(null)}>
								Keep Current
							</Button>
							<Button type="button" variant="primary" onClick={applyDiffSelection}>
								Apply Selected Changes
							</Button>
						</div>
					</div>
				</div>
			)}

			<VideoPlayerModal lecture={previewLecture} onClose={() => setPreviewLecture(null)} />
			<Toast message={toast} onDismiss={() => setToast(null)} />
		</div>
	);
}
