import { useEffect, useMemo, useState, type FormEvent } from "react";
import { HandwrittenSheet, type SheetAnswerSection } from "@gyanpath/handwriting-engine";
import { Button, Toast } from "@gyanpath/shared/ui";
import { api } from "../../core/api.js";
import { studyDataService, type SubjectItem } from "../../core/study-data.service.js";
import { fetchConceptAnswer, fetchSubjectQBank, type AnswerSection } from "../student/qbank/qbank.api.js";
import type { DifficultyLevel, MatchType, QBankConceptItem, QBankDataset, QBankDiagramSpec } from "../student/qbank/qbank.types.js";
import "./editor-qbank.css";

interface SimilarityMatch {
	conceptId: string;
	title: string;
	unitId: string;
	repeatCount: number;
	score: number;
}

function buildQuestionCode(subjectCode: string, year: number, session: string, qNum: string): string {
	const subj = subjectCode.replace(/[^A-Z0-9]/gi, "").toUpperCase();
	const sess = /june/i.test(session) ? "JUN" : "DEC";
	const q = qNum.replace(/[^A-Z0-9]/gi, "").toUpperCase() || "1";
	return `MCA_${subj}_${year}_${sess}_SET1_Q${q}`;
}

export function EditorQuestionsPage() {
	const [subjects, setSubjects] = useState<SubjectItem[]>([]);
	const [subjectCode, setSubjectCode] = useState("MCS-211");
	const [dataset, setDataset] = useState<QBankDataset | null>(null);
	const [listSearch, setListSearch] = useState("");
	const [toast, setToast] = useState<string | null>(null);

	// Form state
	const [year, setYear] = useState(2026);
	const [session, setSession] = useState("June, 2026");
	const [qNum, setQNum] = useState("1a");
	const [questionCode, setQuestionCode] = useState("MCA_MCS211_2026_JUN_SET1_Q1A");
	const [marks, setMarks] = useState("5");
	const [conceptId, setConceptId] = useState("");
	const [conceptTitle, setConceptTitle] = useState("");
	const [unitId, setUnitId] = useState("Unit-1");
	const [difficulty, setDifficulty] = useState<DifficultyLevel>("MEDIUM");
	const [matchType, setMatchType] = useState<MatchType>("UNIQUE");
	const [tagsText, setTagsText] = useState("");
	const [questionText, setQuestionText] = useState("");
	const [mediaJson, setMediaJson] = useState("");
	const [answerLang, setAnswerLang] = useState<"en" | "hi">("en");
	const [answerSections, setAnswerSections] = useState<AnswerSection[]>([]);
	const [simMatches, setSimMatches] = useState<SimilarityMatch[]>([]);
	const [previewMode, setPreviewMode] = useState<"handwritten" | "clean">("handwritten");

	const reloadQBank = async (code: string) => {
		try {
			const ds = await fetchSubjectQBank(code, "en");
			setDataset(ds);
			if (ds.units[0]) setUnitId(ds.units[0].id);
		} catch {
			setDataset(null);
		}
	};

	useEffect(() => {
		void studyDataService.getSubjects().then((list) => setSubjects(list));
		void reloadQBank("MCS-211");
	}, []);

	useEffect(() => {
		if (!questionText.trim() || questionText.trim().length < 12) {
			setSimMatches([]);
			return;
		}
		const t = setTimeout(() => {
			void api
				.get<{ matches: SimilarityMatch[] }>(
					`/api/admin/academic/qbank/${encodeURIComponent(subjectCode)}/similarity?q=${encodeURIComponent(questionText)}`
				)
				.then((r) => setSimMatches(r.matches ?? []))
				.catch(() => setSimMatches([]));
		}, 350);
		return () => clearTimeout(t);
	}, [subjectCode, questionText]);

	const filteredConcepts = useMemo(() => {
		if (!dataset) return [];
		const q = listSearch.trim().toLowerCase();
		if (!q) return dataset.concepts;
		return dataset.concepts.filter(
			(c) => c.title.toLowerCase().includes(q) || c.id.toLowerCase().includes(q)
		);
	}, [dataset, listSearch]);

	const parsedMedia = useMemo<Array<{ id: string; spec: QBankDiagramSpec }>>(() => {
		if (!mediaJson.trim()) return [];
		try {
			const spec = JSON.parse(mediaJson) as QBankDiagramSpec;
			return [{ id: "m1", spec }];
		} catch {
			return [];
		}
	}, [mediaJson]);

	function startNewQuestion() {
		const code = buildQuestionCode(subjectCode, year, session, qNum);
		setQuestionCode(code);
		setConceptId(`${subjectCode.replace(/[^A-Z0-9]/gi, "").toUpperCase()}_TOPIC_${Date.now().toString().slice(-4)}`);
		setConceptTitle("");
		setMatchType("UNIQUE");
		setTagsText("");
		setQuestionText("");
		setMediaJson("");
		setAnswerSections([{ heading: "1. Introduction", paragraphs: [""] }]);
	}

	async function selectConcept(c: QBankConceptItem) {
		const v = c.variants[0];
		setConceptId(c.id);
		setConceptTitle(c.title);
		setUnitId(c.unitId);
		setDifficulty(c.difficulty);
		setMatchType(v?.matchType ?? "UNIQUE");
		setTagsText(c.tags.join(", "));
		if (v) {
			setYear(v.year);
			setSession(v.session);
			setQNum(v.qNum);
			setQuestionCode(v.questionCode);
			setMarks(v.marks !== undefined ? String(v.marks) : "5");
			setQuestionText(v.questionText);
			setMediaJson(v.media[0]?.spec ? JSON.stringify(v.media[0].spec, null, 2) : "");
			const secs = await fetchConceptAnswer(subjectCode, c.id, v.questionCode, answerLang).catch(() => null);
			setAnswerSections(secs ?? []);
		}
	}

	async function handleSave(e: FormEvent) {
		e.preventDefault();
		const res = await api.post<{ syncResult: { syncedConcepts: number } }>(
			`/api/admin/academic/qbank/${encodeURIComponent(subjectCode)}/entry`,
			{
				questionCode,
				year,
				session,
				qNum,
				marks: Number(marks) || undefined,
				questionText,
				conceptId,
				conceptTitle,
				unitId,
				difficulty,
				matchType,
				tags: tagsText.split(",").map((t) => t.trim()).filter(Boolean),
				media: parsedMedia.map((m) => ({ id: m.id, ...m.spec })),
				answerLang,
				answerSections: answerSections.filter((s) => s.heading || s.paragraphs?.some(Boolean) || s.code || s.highlight)
			}
		);
		await reloadQBank(subjectCode);
		setToast(`Saved ${questionCode} & synced ${res.syncResult.syncedConcepts} concepts to SQLite.`);
	}

	async function handleDelete() {
		if (!questionCode || !window.confirm(`Delete variant ${questionCode}?`)) return;
		await api.delete(`/api/admin/academic/qbank/${encodeURIComponent(subjectCode)}/entry/${encodeURIComponent(questionCode)}`);
		await reloadQBank(subjectCode);
		startNewQuestion();
		setToast(`Deleted ${questionCode} and re-synced SQLite.`);
	}

	return (
		<>
			<div className="gp-ed-qb-grid">
				{/* Left: Concept Browser */}
				<aside className="gp-ed-panel">
					<select
						className="gp-select"
						value={subjectCode}
						onChange={(e) => {
							setSubjectCode(e.target.value);
							void reloadQBank(e.target.value);
						}}
					>
						{subjects.length > 0 ? (
							subjects.map((s) => (
								<option key={s.id} value={s.code}>
									{s.code} — {s.title}
								</option>
							))
						) : (
							<option value="MCS-211">MCS-211</option>
						)}
					</select>

					<div style={{ display: "flex", gap: "6px" }}>
						<input
							className="gp-input"
							style={{ flex: 1 }}
							placeholder="Search concepts..."
							value={listSearch}
							onChange={(e) => setListSearch(e.target.value)}
						/>
						<Button type="button" variant="primary" onClick={startNewQuestion}>
							+ New
						</Button>
					</div>

					<div className="gp-ed-list">
						{filteredConcepts.map((c) => (
							<button
								key={c.id}
								type="button"
								className={`gp-ed-item ${conceptId === c.id ? "active" : ""}`}
								onClick={() => void selectConcept(c)}
							>
								<strong>{c.title}</strong>
								<span>
									{c.repeatCount}x · {c.dominantMatchType} · {c.blockId}
								</span>
							</button>
						))}
						{filteredConcepts.length === 0 && (
							<span style={{ fontSize: "12px", color: "var(--gp-muted)" }}>No Q-Bank concepts found for {subjectCode}.</span>
						)}
					</div>
				</aside>

				{/* Center: Structured 4-Section Editor */}
				<form className="gp-ed-panel" onSubmit={handleSave}>
					<div className="gp-ed-sec">
						<h4>1. Paper &amp; Structured Question ID</h4>
						<div className="gp-form-grid">
							<input
								className="gp-input"
								type="number"
								value={year}
								onChange={(e) => {
									const y = Number(e.target.value) || 2026;
									setYear(y);
									setQuestionCode(buildQuestionCode(subjectCode, y, session, qNum));
								}}
								placeholder="Year"
							/>
							<input
								className="gp-input"
								value={session}
								onChange={(e) => {
									setSession(e.target.value);
									setQuestionCode(buildQuestionCode(subjectCode, year, e.target.value, qNum));
								}}
								placeholder="Session (e.g. June, 2026)"
							/>
							<input
								className="gp-input"
								value={qNum}
								onChange={(e) => {
									setQNum(e.target.value);
									setQuestionCode(buildQuestionCode(subjectCode, year, session, e.target.value));
								}}
								placeholder="Q.Num (e.g. 1a)"
							/>
							<input className="gp-input" value={marks} onChange={(e) => setMarks(e.target.value)} placeholder="Marks" />
						</div>
						<input
							className="gp-input"
							value={questionCode}
							onChange={(e) => setQuestionCode(e.target.value)}
							placeholder="Structured Question ID"
							required
						/>
					</div>

					<div className="gp-ed-sec">
						<h4>2. Concept &amp; Similarity Assistant</h4>
						{simMatches.length > 0 && (
							<div className="gp-ed-sim-box">
								<strong>Possible Matching Concepts:</strong>
								{simMatches.map((m) => (
									<div key={m.conceptId} className="gp-ed-sim-row">
										<span>
											{m.title} ({m.score}% match · {m.repeatCount}x)
										</span>
										<span style={{ display: "inline-flex", gap: "4px" }}>
											<button
												type="button"
												className="gp-seg-btn"
												onClick={() => {
													setConceptId(m.conceptId);
													setConceptTitle(m.title);
													setUnitId(m.unitId);
													setMatchType("EXACT");
												}}
											>
												Link EXACT
											</button>
											<button
												type="button"
												className="gp-seg-btn"
												onClick={() => {
													setConceptId(m.conceptId);
													setConceptTitle(m.title);
													setUnitId(m.unitId);
													setMatchType("SIMILAR");
												}}
											>
												Link SIMILAR
											</button>
										</span>
									</div>
								))}
							</div>
						)}
						<div className="gp-form-grid">
							<input className="gp-input" value={conceptId} onChange={(e) => setConceptId(e.target.value)} placeholder="Concept ID" required />
							<input className="gp-input" value={conceptTitle} onChange={(e) => setConceptTitle(e.target.value)} placeholder="Concept Title" required />
							<select className="gp-select" value={unitId} onChange={(e) => setUnitId(e.target.value)}>
								{(dataset?.units ?? []).map((u) => (
									<option key={u.id} value={u.id}>
										{u.blockId} · {u.name}
									</option>
								))}
							</select>
							<select className="gp-select" value={matchType} onChange={(e) => setMatchType(e.target.value as MatchType)}>
								<option value="EXACT">EXACT</option>
								<option value="SIMILAR">SIMILAR</option>
								<option value="UNIQUE">UNIQUE</option>
							</select>
						</div>
						<div className="gp-form-grid">
							<select className="gp-select" value={difficulty} onChange={(e) => setDifficulty(e.target.value as DifficultyLevel)}>
								<option value="EASY">EASY</option>
								<option value="MEDIUM">MEDIUM</option>
								<option value="HARD">HARD</option>
							</select>
							<input className="gp-input" value={tagsText} onChange={(e) => setTagsText(e.target.value)} placeholder="Tags (comma separated)" />
						</div>
					</div>

					<div className="gp-ed-sec">
						<h4>3. Question Prompt &amp; Diagram JSON</h4>
						<textarea
							className="gp-input"
							rows={3}
							value={questionText}
							onChange={(e) => setQuestionText(e.target.value)}
							placeholder="Question text (use {{MEDIA:m1}} for diagram)"
							required
						/>
						<textarea
							className="gp-input"
							rows={3}
							value={mediaJson}
							onChange={(e) => setMediaJson(e.target.value)}
							placeholder='Optional Diagram JSON e.g. {"kind":"table","headers":["A","B"],"rows":[["1","2"]]}'
							style={{ fontFamily: "Consolas, monospace", fontSize: "12px" }}
						/>
					</div>

					<div className="gp-ed-sec">
						<div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
							<h4>4. Handwritten Answer Sections</h4>
							<div style={{ display: "inline-flex", gap: "6px" }}>
								<button type="button" className={`gp-seg-btn ${answerLang === "en" ? "active" : ""}`} onClick={() => setAnswerLang("en")}>
									EN
								</button>
								<button type="button" className={`gp-seg-btn ${answerLang === "hi" ? "active" : ""}`} onClick={() => setAnswerLang("hi")}>
									HI
								</button>
								<button
									type="button"
									className="gp-seg-btn"
									onClick={() => setAnswerSections((prev) => [...prev, { heading: "", paragraphs: [""] }])}
								>
									+ Section
								</button>
							</div>
						</div>

						{answerSections.map((sec, idx) => (
							<div key={idx} className="gp-ed-ans-sec">
								<div style={{ display: "flex", gap: "6px" }}>
									<input
										className="gp-input"
										style={{ flex: 1 }}
										placeholder="Section Heading (e.g. 1. Algorithm Steps)"
										value={sec.heading ?? ""}
										onChange={(e) =>
											setAnswerSections((prev) => prev.map((s, i) => (i === idx ? { ...s, heading: e.target.value } : s)))
										}
									/>
									<button
										type="button"
										className="gp-seg-btn"
										onClick={() => setAnswerSections((prev) => prev.filter((_, i) => i !== idx))}
									>
										Remove
									</button>
								</div>
								<textarea
									className="gp-input"
									rows={2}
									placeholder="Paragraphs (separate paragraphs with blank line)"
									value={(sec.paragraphs ?? []).join("\n\n")}
									onChange={(e) =>
										setAnswerSections((prev) =>
											prev.map((s, i) =>
												i === idx ? { ...s, paragraphs: e.target.value.split(/\n{2,}/) } : s
											)
										)
									}
								/>
								<textarea
									className="gp-input"
									rows={2}
									placeholder="Optional Pseudocode / Code"
									value={sec.code ?? ""}
									onChange={(e) =>
										setAnswerSections((prev) => prev.map((s, i) => (i === idx ? { ...s, code: e.target.value || undefined } : s)))
									}
									style={{ fontFamily: "Consolas, monospace", fontSize: "12px" }}
								/>
								<input
									className="gp-input"
									placeholder="Optional Final Highlight (yellow marker)"
									value={sec.highlight ?? ""}
									onChange={(e) =>
										setAnswerSections((prev) =>
											prev.map((s, i) => (i === idx ? { ...s, highlight: e.target.value || undefined } : s))
										)
									}
								/>
							</div>
						))}
					</div>

					<div style={{ display: "flex", gap: "8px", justifyContent: "space-between" }}>
						<Button type="submit" variant="primary">
							Save &amp; Sync SQLite
						</Button>
						<Button type="button" onClick={handleDelete}>
							Delete Variant
						</Button>
					</div>
				</form>

				{/* Right: Live A4 Handwritten Preview */}
				<aside className="gp-ed-panel">
					<div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
						<strong style={{ fontSize: "13px" }}>Live A4 Preview</strong>
						<div className="gp-seg-bar">
							<button
								type="button"
								className={`gp-seg-btn ${previewMode === "handwritten" ? "active" : ""}`}
								onClick={() => setPreviewMode("handwritten")}
							>
								Handwritten
							</button>
							<button
								type="button"
								className={`gp-seg-btn ${previewMode === "clean" ? "active" : ""}`}
								onClick={() => setPreviewMode("clean")}
							>
								Clean
							</button>
						</div>
					</div>
					<div className="gp-ed-preview-box">
						<HandwrittenSheet
							styleMode={previewMode}
							doc={{
								subjectCode,
								session,
								qNum,
								marks,
								questionText: questionText || "Type question prompt to preview...",
								questionMedia: parsedMedia,
								answerSections: answerSections as SheetAnswerSection[]
							}}
						/>
					</div>
				</aside>
			</div>
			<Toast message={toast} onDismiss={() => setToast(null)} />
		</>
	);
}
