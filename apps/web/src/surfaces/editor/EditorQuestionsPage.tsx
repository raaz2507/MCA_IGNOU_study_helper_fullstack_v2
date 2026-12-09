import { useCallback, useEffect, useMemo, useState } from "react";
import { HandwrittenSheet, type SheetAnswerSection, type SheetPaperStyle } from "@gyanpath/handwriting-engine";
import { Button } from "@gyanpath/shared/ui";
import { toast } from "sonner";
import { api } from "../../core/api.js";
import { QBankPaperView } from "../student/qbank/QBankPaperView.js";
import type { QBankConceptItem, QBankDataset, QBankPaperQuestionItem, ReadingStyle } from "../student/qbank/qbank.types.js";
import { DiagramVisualEditor } from "./DiagramVisualEditor.js";
import { QBankStudioHeader } from "./QBankStudioHeader.js";
import { TableGridEditor, type TableBlockData } from "./TableGridEditor.js";
import "../student/qbank/qbank.css";
import "./editor-qbank.css";

interface AiStatus {
	configured: boolean;
	model: string;
	rpmLimit: number;
}

interface QBankSubjectOverview {
	programCode: string;
	subjectCode: string;
	hasConcepts: boolean;
	papersCount: number;
	conceptsCount: number;
	questionsCount: number;
	hiAnswersCount: number;
	enAnswersCount: number;
}

type AnswerStatus = "missing" | "draft" | "approved" | "translated";

interface StudioPaperQuestion {
	qNum: string;
	questionCode: string;
	conceptId: string;
	conceptTitle: string;
	matchType: "EXACT" | "SIMILAR" | "UNIQUE";
	marks?: number;
	marksLabel?: string;
	questionText: string;
	media: Array<{ id: string; spec: unknown }>;
	answerStatus: AnswerStatus;
}

interface StudioPaper {
	id: string;
	year: number;
	session: string;
	note?: string;
	items: StudioPaperQuestion[];
}

interface StudioConceptItem extends QBankConceptItem {
	answerStatus: AnswerStatus;
	hasCommon: boolean;
	variantCodes: string[];
	hiReady: boolean;
	enReady: boolean;
}

interface BatchJobState {
	running: boolean;
	stopRequested: boolean;
	kind: "hinglish" | "translate" | null;
	subjectCode: string;
	total: number;
	completed: number;
	failed: number;
	currentConceptId: string | null;
	lastError: string | null;
}

type AnswerBlock =
	| { id: string; type: "heading"; textKey: string }
	| { id: string; type: "paragraph"; textKey: string }
	| { id: string; type: "code"; language?: string; code: string; captionKey?: string }
	| { id: string; type: "diagram"; diagramId: string; captionKey?: string }
	| {
			id: string;
			type: "table";
			headersKeys: string[];
			rows: Array<Array<{ textKey?: string; raw?: string }>>;
			captionKey?: string;
	  }
	| { id: string; type: "highlight"; textKey: string };

interface AnswerStructureFile {
	schemaVersion: 2;
	conceptId: string;
	common?: { exam: AnswerBlock[] };
	variants?: Record<string, { exam: AnswerBlock[] }>;
}

interface AnswerLangFile {
	schemaVersion: 2;
	conceptId: string;
	lang: string;
	style?: string;
	texts: Record<string, string>;
}

interface ConceptDetailResponse {
	conceptId: string;
	status: AnswerStatus;
	structure: AnswerStructureFile | null;
	hi: AnswerLangFile | null;
	en: AnswerLangFile | null;
	diagrams: Record<string, Record<string, unknown>>;
}

const DEFAULT_PAPER_DEFAULTS: QBankDataset["paperDefaults"] = {
	programTitle: "IGNOU MCA (New)",
	subjectLine: "",
	time: "3 Hours",
	maxMarks: 100
};

export function EditorQuestionsPage() {
	const [overview, setOverview] = useState<QBankSubjectOverview[]>([]);
	const [programCode, setProgramCode] = useState("MCA_NEW");
	const [subjectCode, setSubjectCode] = useState("MCS-211");
	const [hasConcepts, setHasConcepts] = useState(true);
	const [paperDefaults, setPaperDefaults] = useState<QBankDataset["paperDefaults"]>(DEFAULT_PAPER_DEFAULTS);
	const [papers, setPapers] = useState<StudioPaper[]>([]);
	const [concepts, setConcepts] = useState<StudioConceptItem[]>([]);
	const [selectedPaperId, setSelectedPaperId] = useState<string>("");
	const [selectedQuestionCode, setSelectedQuestionCode] = useState<string>("");
	const [inlineSimilarCode, setInlineSimilarCode] = useState<string | null>(null);
	const [leftTab, setLeftTab] = useState<"overview" | "paper" | "editor" | "ai">("paper");
	const [loadingSubject, setLoadingSubject] = useState(false);

	// AI State
	const [aiStatus, setAiStatus] = useState<AiStatus | null>(null);
	const [testingAi, setTestingAi] = useState(false);
	const [batch, setBatch] = useState<BatchJobState | null>(null);

	// Editor State (Long multi-page answer + Click-on-Sheet selection)
	const [detail, setDetail] = useState<ConceptDetailResponse | null>(null);
	const [targetKey, setTargetKey] = useState<string>("common");
	const [draftBlocks, setDraftBlocks] = useState<AnswerBlock[]>([]);
	const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
	const [hiTexts, setHiTexts] = useState<Record<string, string>>({});
	const [enTexts, setEnTexts] = useState<Record<string, string>>({});
	const [diagrams, setDiagrams] = useState<Record<string, Record<string, unknown>>>({});
	const [editLang, setEditLang] = useState<"hi" | "en">("hi");
	const [busyAction, setBusyAction] = useState<string | null>(null);

	// Right Sheet Preview State (Reusing Student HandwrittenSheet)
	const [previewLang, setPreviewLang] = useState<"en" | "hi">("en");
	const [previewStyle, setPreviewStyle] = useState<ReadingStyle>("handwritten");
	const [previewPaper, setPreviewPaper] = useState<SheetPaperStyle>("ruled");
	const [previewSections, setPreviewSections] = useState<SheetAnswerSection[] | null>(null);

	const loadOverview = useCallback(async () => {
		try {
			const res = await api.get<{ subjects: QBankSubjectOverview[] }>("/api/admin/academic/qbank/overview");
			const list = res.subjects ?? [];
			setOverview(list);
			if (list.length > 0 && !list.some((s) => s.programCode === programCode)) {
				setProgramCode(list[0]!.programCode);
			}
		} catch {
			setOverview([]);
		}
	}, [programCode]);

	const loadSubjectState = useCallback(
		async (code: string) => {
			setLoadingSubject(true);
			try {
				const res = await api.get<{
					subjectCode: string;
					paperDefaults?: QBankDataset["paperDefaults"];
					hasConcepts: boolean;
					papers: StudioPaper[];
					concepts: StudioConceptItem[];
					batch: BatchJobState;
				}>(`/api/admin/academic/qbank/${encodeURIComponent(code)}/studio`);
				setHasConcepts(res.hasConcepts);
				setPaperDefaults(res.paperDefaults ?? DEFAULT_PAPER_DEFAULTS);
				setPapers(res.papers ?? []);
				setConcepts(res.concepts ?? []);
				setBatch(res.batch ?? null);
				setInlineSimilarCode(null);

				const firstPaper = res.papers[0];
				setSelectedPaperId((prev) => (prev && res.papers.some((p) => p.id === prev) ? prev : firstPaper?.id ?? ""));
				const activeP = res.papers.find((p) => p.id === selectedPaperId) ?? firstPaper;
				const firstQ = activeP?.items[0]?.questionCode ?? "";
				setSelectedQuestionCode((prev) =>
					prev && res.papers.some((p) => p.items.some((it) => it.questionCode === prev)) ? prev : firstQ
				);
			} catch {
				setPapers([]);
				setConcepts([]);
			} finally {
				setLoadingSubject(false);
			}
		},
		[selectedPaperId]
	);

	useEffect(() => {
		void loadOverview();
		void api.get<AiStatus>("/api/admin/academic/qbank/ai-status").then(setAiStatus).catch(() => setAiStatus(null));
	}, [loadOverview]);

	const programs = useMemo(() => Array.from(new Set(overview.map((s) => s.programCode))), [overview]);
	const programSubjects = useMemo(
		() => overview.filter((s) => s.programCode === programCode),
		[overview, programCode]
	);

	useEffect(() => {
		if (programSubjects.length > 0 && !programSubjects.some((s) => s.subjectCode === subjectCode)) {
			setSubjectCode(programSubjects[0]!.subjectCode);
		}
	}, [programSubjects, subjectCode]);

	useEffect(() => {
		if (subjectCode) void loadSubjectState(subjectCode);
	}, [subjectCode, loadSubjectState]);

	const activePaper = useMemo(
		() => papers.find((p) => p.id === selectedPaperId) ?? papers[0] ?? null,
		[papers, selectedPaperId]
	);

	// Map StudioPaper -> QBankPaperQuestionItem[] so we reuse Student QBankPaperView directly
	const activePaperViewItems = useMemo<QBankPaperQuestionItem[]>(() => {
		if (!activePaper) return [];
		const conceptMap = new Map(concepts.map((c) => [c.id, c]));
		return activePaper.items.map((it) => {
			const c = conceptMap.get(it.conceptId);
			const otherAppearances = (c?.variants ?? [])
				.filter((ov) => ov.questionCode !== it.questionCode)
				.map((ov) => ({
					questionCode: ov.questionCode,
					session: ov.session,
					year: ov.year,
					qNum: ov.qNum,
					matchType: ov.matchType
				}));
			return {
				qNum: it.qNum,
				variant: {
					questionCode: it.questionCode,
					paperId: activePaper.id,
					year: activePaper.year,
					session: activePaper.session,
					qNum: it.qNum,
					matchType: it.matchType,
					marks: it.marks,
					marksLabel: it.marksLabel,
					questionText: it.questionText,
					media: it.media as Array<{ id: string; spec: any }>
				},
				conceptId: it.conceptId,
				conceptTitle: it.conceptTitle,
				blockId: c?.blockId ?? "B1",
				unitId: c?.unitId ?? "U1",
				unitName: c?.unitName ?? "",
				repeatCount: c?.repeatCount ?? 1,
				dominantMatchType: c?.dominantMatchType ?? "UNIQUE",
				otherAppearances
			};
		});
	}, [activePaper, concepts]);

	const selectedQuestion = useMemo(() => {
		for (const p of papers) {
			const found = p.items.find((it) => it.questionCode === selectedQuestionCode);
			if (found) return { paper: p, item: found };
		}
		const firstP = activePaper ?? papers[0];
		const firstIt = firstP?.items[0];
		return firstP && firstIt ? { paper: firstP, item: firstIt } : null;
	}, [papers, activePaper, selectedQuestionCode]);

	const loadConceptDetail = useCallback(async (code: string, conceptId: string, qCode: string) => {
		try {
			const res = await api.get<ConceptDetailResponse>(
				`/api/admin/academic/qbank/${encodeURIComponent(code)}/studio/${encodeURIComponent(conceptId)}`
			);
			setDetail(res);
			setHiTexts(res.hi?.texts ?? {});
			setEnTexts(res.en?.texts ?? {});
			setDiagrams(res.diagrams ?? {});
			const nextTarget = res.structure?.variants?.[qCode]?.exam?.length
				? qCode
				: res.structure?.common?.exam?.length
					? "common"
					: qCode;
			setTargetKey(nextTarget);
			const blocks =
				nextTarget === "common"
					? res.structure?.common?.exam ?? []
					: res.structure?.variants?.[nextTarget]?.exam ?? [];
			setDraftBlocks(blocks);
			setSelectedBlockId(blocks[0]?.id ?? null);
		} catch {
			setDetail(null);
			setDraftBlocks([]);
			setSelectedBlockId(null);
			setHiTexts({});
			setEnTexts({});
			setDiagrams({});
		}
	}, []);

	useEffect(() => {
		if (subjectCode && selectedQuestion) {
			void loadConceptDetail(subjectCode, selectedQuestion.item.conceptId, selectedQuestion.item.questionCode);
		}
	}, [subjectCode, selectedQuestion, loadConceptDetail]);

	useEffect(() => {
		if (!selectedQuestion) {
			setPreviewSections(null);
			return;
		}
		void api
			.get<{ sections: SheetAnswerSection[] | null }>(
				`/api/admin/academic/qbank/${encodeURIComponent(subjectCode)}/studio/${encodeURIComponent(selectedQuestion.item.conceptId)}/preview?q=${encodeURIComponent(selectedQuestion.item.questionCode)}&lang=${previewLang}`
			)
			.then((r) => setPreviewSections(r.sections ?? null))
			.catch(() => setPreviewSections(null));
	}, [subjectCode, selectedQuestion, previewLang, detail]);

	useEffect(() => {
		if (!batch?.running || !subjectCode) return;
		const timer = setInterval(() => {
			void api
				.get<BatchJobState>(`/api/admin/academic/qbank/${encodeURIComponent(subjectCode)}/studio-batch/status`)
				.then((st) => {
					setBatch(st);
					if (!st.running) {
						void loadSubjectState(subjectCode);
						void loadOverview();
						toast.info(`Batch ${st.kind} finished: ${st.completed}/${st.total} done, ${st.failed} failed.`);
					}
				})
				.catch(() => undefined);
		}, 2000);
		return () => clearInterval(timer);
	}, [batch?.running, subjectCode, loadSubjectState, loadOverview]);

	const stats = useMemo(() => {
		const activeOverview = programSubjects.find((s) => s.subjectCode === subjectCode);
		const totalC = concepts.length;
		const missing = concepts.filter((c) => c.answerStatus === "missing").length;
		const draft = concepts.filter((c) => c.answerStatus === "draft").length;
		const approved = concepts.filter((c) => c.answerStatus === "approved").length;
		const translated = concepts.filter((c) => c.answerStatus === "translated").length;
		const pct = totalC > 0 ? Math.round((translated / totalC) * 100) : 0;
		return {
			papersCount: activeOverview?.papersCount ?? papers.length,
			questionsCount: activeOverview?.questionsCount ?? papers.reduce((s, p) => s + p.items.length, 0),
			totalC,
			missing,
			draft,
			approved,
			translated,
			pct
		};
	}, [programSubjects, subjectCode, concepts, papers]);

	const handleSwitchTarget = (nextKey: string) => {
		setTargetKey(nextKey);
		const blocks =
			nextKey === "common"
				? detail?.structure?.common?.exam ?? []
				: detail?.structure?.variants?.[nextKey]?.exam ?? [];
		setDraftBlocks(blocks);
		setSelectedBlockId(blocks[0]?.id ?? null);
	};

	const handleTestGemini = async () => {
		setTestingAi(true);
		try {
			const res = await api.post<{ ok: boolean; model: string; reply: string }>("/api/admin/academic/qbank/ai-test", {});
			toast.success(`Gemini connected (${res.model}): ${res.reply}`);
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Gemini connection failed");
		} finally {
			setTestingAi(false);
		}
	};

	const handleGenerateHinglish = async () => {
		if (!selectedQuestion) return;
		setBusyAction("generate-hi");
		try {
			const res = await api.post<ConceptDetailResponse>(
				`/api/admin/academic/qbank/${encodeURIComponent(subjectCode)}/studio/${encodeURIComponent(selectedQuestion.item.conceptId)}/generate-hi`,
				{ targetKey }
			);
			setDetail(res);
			setHiTexts(res.hi?.texts ?? {});
			const blocks =
				targetKey === "common"
					? res.structure?.common?.exam ?? []
					: res.structure?.variants?.[targetKey]?.exam ?? [];
			setDraftBlocks(blocks);
			setPreviewLang("hi");
			await loadSubjectState(subjectCode);
			await loadOverview();
			toast.success("Hinglish draft generated!");
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Generation failed");
		} finally {
			setBusyAction(null);
		}
	};

	const handleSaveDraft = async () => {
		if (!selectedQuestion) return;
		setBusyAction("save-hi");
		try {
			const res = await api.put<ConceptDetailResponse>(
				`/api/admin/academic/qbank/${encodeURIComponent(subjectCode)}/studio/${encodeURIComponent(selectedQuestion.item.conceptId)}/draft`,
				{ targetKey, blocks: draftBlocks, texts: hiTexts, diagrams }
			);
			setDetail(res);
			setDiagrams(res.diagrams ?? diagrams);
			await loadSubjectState(subjectCode);
			toast.success("Hinglish draft saved!");
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Save failed");
		} finally {
			setBusyAction(null);
		}
	};

	const handleApprove = async () => {
		if (!selectedQuestion) return;
		setBusyAction("approve");
		try {
			const res = await api.post<ConceptDetailResponse>(
				`/api/admin/academic/qbank/${encodeURIComponent(subjectCode)}/studio/${encodeURIComponent(selectedQuestion.item.conceptId)}/approve`,
				{}
			);
			setDetail(res);
			await loadSubjectState(subjectCode);
			toast.success("Draft approved!");
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Approve failed");
		} finally {
			setBusyAction(null);
		}
	};

	const handleTranslateEnglish = async () => {
		if (!selectedQuestion) return;
		setBusyAction("translate-en");
		try {
			const res = await api.post<ConceptDetailResponse>(
				`/api/admin/academic/qbank/${encodeURIComponent(subjectCode)}/studio/${encodeURIComponent(selectedQuestion.item.conceptId)}/translate-en`,
				{}
			);
			setDetail(res);
			setEnTexts(res.en?.texts ?? {});
			setPreviewLang("en");
			await loadSubjectState(subjectCode);
			await loadOverview();
			toast.success("Translated to English!");
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Translation failed");
		} finally {
			setBusyAction(null);
		}
	};

	const handleSaveEnglish = async () => {
		if (!selectedQuestion) return;
		setBusyAction("save-en");
		try {
			const res = await api.put<ConceptDetailResponse>(
				`/api/admin/academic/qbank/${encodeURIComponent(subjectCode)}/studio/${encodeURIComponent(selectedQuestion.item.conceptId)}/en`,
				{ texts: enTexts }
			);
			setDetail(res);
			await loadSubjectState(subjectCode);
			toast.success("English texts saved!");
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Save EN failed");
		} finally {
			setBusyAction(null);
		}
	};

	const handleDeleteConceptAnswer = async () => {
		if (!selectedQuestion) return;
		setBusyAction("delete");
		try {
			await api.delete(
				`/api/admin/academic/qbank/${encodeURIComponent(subjectCode)}/studio/${encodeURIComponent(selectedQuestion.item.conceptId)}`
			);
			setDraftBlocks([]);
			setHiTexts({});
			setEnTexts({});
			await loadSubjectState(subjectCode);
			await loadOverview();
			toast.success("Answer deleted.");
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Delete failed");
		} finally {
			setBusyAction(null);
		}
	};

	const addBlock = (type: "heading" | "paragraph" | "code" | "table" | "diagram" | "highlight", afterIndex?: number) => {
		const id = `b_${Date.now().toString(36)}`;
		const prefix = targetKey === "common" ? "common.exam" : `var.${targetKey.slice(-4)}`;
		const key = `${prefix}.${id}`;
		let newBlock: AnswerBlock;

		if (type === "code") {
			newBlock = { id, type: "code", language: "pseudocode", code: "// pseudocode" };
		} else if (type === "table") {
			const h1 = `${key}.th1`;
			const h2 = `${key}.th2`;
			setHiTexts((prev) => ({ ...prev, [h1]: "Step", [h2]: "Value" }));
			newBlock = { id, type: "table", headersKeys: [h1, h2], rows: [[{ raw: "1" }, { raw: "" }]] };
		} else if (type === "diagram") {
			const diagId = `ANS_DIAG_${selectedQuestion?.item.conceptId ?? "Q"}_${id.toUpperCase()}`;
			setDiagrams((prev) => ({
				...prev,
				[diagId]: {
					kind: "graph",
					directed: true,
					weighted: true,
					nodes: [
						{ id: "A", label: "A", x: 25, y: 50 },
						{ id: "B", label: "B", x: 75, y: 50 }
					],
					edges: [{ from: "A", to: "B", weight: "1" }]
				}
			}));
			newBlock = { id, type: "diagram", diagramId: diagId };
		} else {
			newBlock = { id, type, textKey: key };
			setHiTexts((prev) => ({ ...prev, [key]: type === "heading" ? "New Heading" : "" }));
		}

		setDraftBlocks((prev) => {
			if (afterIndex === undefined || afterIndex < 0 || afterIndex >= prev.length) {
				return [...prev, newBlock];
			}
			const next = [...prev];
			next.splice(afterIndex + 1, 0, newBlock);
			return next;
		});
		setSelectedBlockId(id);
	};

	const moveBlock = (idx: number, delta: -1 | 1) => {
		const nextIdx = idx + delta;
		if (nextIdx < 0 || nextIdx >= draftBlocks.length) return;
		setDraftBlocks((prev) => {
			const next = [...prev];
			const [moved] = next.splice(idx, 1);
			next.splice(nextIdx, 0, moved!);
			return next;
		});
	};

	const activeTextsMap = editLang === "hi" ? hiTexts : enTexts;
	const setActiveTextsMap = editLang === "hi" ? setHiTexts : setEnTexts;

	const selectedBlockIndex = draftBlocks.findIndex((b) => b.id === selectedBlockId);
	const activeBlock = selectedBlockIndex >= 0 ? draftBlocks[selectedBlockIndex] : draftBlocks[0] ?? null;
	const activeBlockIndex = selectedBlockIndex >= 0 ? selectedBlockIndex : 0;

	// Live preview sections derived from current editor state when editing, else server sections
	const livePreviewSections = useMemo<SheetAnswerSection[] | null>(() => {
		if (draftBlocks.length === 0) return previewSections;
		const texts = previewLang === "hi" ? hiTexts : enTexts;
		const t = (k?: string) => (k ? texts[k] ?? hiTexts[k] ?? k : "");
		const out: SheetAnswerSection[] = [];
		let cur: SheetAnswerSection = {};
		const flush = () => {
			if (cur.heading || cur.paragraphs?.length || cur.code || cur.diagram || cur.highlight) {
				out.push(cur);
				cur = {};
			}
		};
		for (const blk of draftBlocks) {
			if (blk.type === "heading") {
				flush();
				cur.heading = t(blk.textKey);
				cur.blockIds = { ...(cur.blockIds ?? {}), heading: blk.id };
			} else if (blk.type === "paragraph") {
				cur.paragraphs = cur.paragraphs ?? [];
				cur.paragraphs.push(t(blk.textKey));
				cur.blockIds = { ...(cur.blockIds ?? {}), paragraphs: [...(cur.blockIds?.paragraphs ?? []), blk.id] };
			} else if (blk.type === "code") {
				if (cur.code) flush();
				cur.code = blk.code;
				cur.blockIds = { ...(cur.blockIds ?? {}), code: blk.id };
			} else if (blk.type === "diagram") {
				if (cur.diagram) flush();
				const spec = diagrams[blk.diagramId];
				if (spec) {
					cur.diagram = spec as any;
					cur.blockIds = { ...(cur.blockIds ?? {}), diagram: blk.id };
				}
			} else if (blk.type === "table") {
				if (cur.diagram) flush();
				cur.diagram = {
					kind: "table",
					headers: blk.headersKeys.map((k) => t(k)),
					rows: blk.rows.map((r) => r.map((c) => (c.textKey ? t(c.textKey) : c.raw ?? "")))
				};
				cur.blockIds = { ...(cur.blockIds ?? {}), diagram: blk.id };
			} else if (blk.type === "highlight") {
				cur.highlight = t(blk.textKey);
				cur.blockIds = { ...(cur.blockIds ?? {}), highlight: blk.id };
			}
		}
		flush();
		return out.length > 0 ? out : previewSections;
	}, [draftBlocks, previewLang, hiTexts, enTexts, diagrams, previewSections]);

	const renderInlineSimilar = (item: QBankPaperQuestionItem) => {
		if (inlineSimilarCode !== item.variant.questionCode) return null;
		const concept = concepts.find((c) => c.id === item.conceptId);
		const others = (concept?.variants ?? []).filter((v) => v.questionCode !== item.variant.questionCode);
		if (others.length === 0) return null;
		return (
			<div className="gp-ed-inline-similar">
				<div className="gp-ed-inline-similar-head">
					<strong>{item.conceptTitle} · Other Years ({others.length})</strong>
					<button
						type="button"
						className="gp-ed-remove-btn"
						onClick={() => setInlineSimilarCode(null)}
					>
						Close
					</button>
				</div>
				{others.map((ov) => (
					<div key={ov.questionCode} className="gp-ed-inline-similar-card">
						<div className="gp-ed-inline-similar-meta">
							<strong>
								{ov.session} · Q-{ov.qNum} ({ov.matchType})
							</strong>
							<Button
								size="sm"
								variant="secondary"
								onClick={() => setSelectedQuestionCode(ov.questionCode)}
							>
								Show Answer
							</Button>
						</div>
						<div>{ov.questionText}</div>
					</div>
				))}
			</div>
		);
	};

	return (
		<div className="gp-page gp-ed-studio-page">

			<QBankStudioHeader
				title="Answer Studio"
				programs={programs}
				programCode={programCode}
				onProgramChange={setProgramCode}
				subjects={programSubjects.map((s) => ({
					programCode: s.programCode,
					subjectCode: s.subjectCode,
					label: `${s.subjectCode} ${s.hasConcepts ? `(${s.conceptsCount} concepts)` : "(Needs Concepts)"}`
				}))}
				subjectCode={subjectCode}
				onSubjectChange={setSubjectCode}
				extraSelectors={
					<label className="gp-row gp-ed-select-label">
						<strong>Paper:</strong>
						<select
							className="gp-input gp-ed-select"
							value={activePaper?.id ?? ""}
							onChange={(e) => {
								const pid = e.target.value;
								setSelectedPaperId(pid);
								const p = papers.find((x) => x.id === pid);
								if (p?.items[0]) setSelectedQuestionCode(p.items[0].questionCode);
								setLeftTab("paper");
							}}
						>
							{papers.map((p) => (
								<option key={p.id} value={p.id}>
									{p.session} ({p.items.length} Qs)
								</option>
							))}
						</select>
					</label>
				}
				stats={[
					{ label: "Papers", value: stats.papersCount },
					{ label: "Questions", value: stats.questionsCount },
					{ label: "Concepts", value: hasConcepts ? stats.totalC : "Needs Concepts" },
					{ label: "Missing", value: stats.missing },
					{ label: "HI Draft", value: stats.draft },
					{ label: "Approved", value: stats.approved },
					{ label: "EN Ready", value: `${stats.translated} (${stats.pct}%)` }
				]}
				badgeText={hasConcepts ? "Concepts Ready" : "Metadata Only"}
				badgeTone={hasConcepts ? "ready" : "pending"}
				progressPct={stats.pct}
			/>

			{/* 3. Main 2-Column Split: Left Multi-Tab | Right Student HandwrittenSheet */}
			<div className="gp-ed-studio-grid">
				{/* LEFT PANEL (Multiple Tabs) */}
				<section className="gp-ed-panel">
					<div className="gp-ed-tabs gp-ed-tabs-wrap">
						<button type="button" className={`gp-ed-tab ${leftTab === "overview" ? "active" : ""}`} onClick={() => setLeftTab("overview")}>
							Overview
						</button>
						<button type="button" className={`gp-ed-tab ${leftTab === "paper" ? "active" : ""}`} onClick={() => setLeftTab("paper")}>
							Question Paper ({activePaper?.items.length ?? 0})
						</button>
						<button type="button" className={`gp-ed-tab ${leftTab === "editor" ? "active" : ""}`} onClick={() => setLeftTab("editor")}>
							Editor
						</button>
						<button type="button" className={`gp-ed-tab ${leftTab === "ai" ? "active" : ""}`} onClick={() => setLeftTab("ai")}>
							AI Controls
						</button>
					</div>

					{/* Tab 1: Overview */}
					{leftTab === "overview" && (
						<div className="gp-ed-table-wrap">
							<table className="gp-ed-table">
								<thead>
									<tr>
										<th>Subject</th>
										<th>Papers</th>
										<th>Questions</th>
										<th>Concepts</th>
										<th>HI</th>
										<th>EN</th>
									</tr>
								</thead>
								<tbody>
									{programSubjects.map((s) => (
										<tr
											key={s.subjectCode}
											onClick={() => {
												setSubjectCode(s.subjectCode);
												setLeftTab("paper");
											}}
										>
											<td><strong>{s.subjectCode}</strong></td>
											<td>{s.papersCount}</td>
											<td>{s.questionsCount}</td>
											<td>{s.hasConcepts ? s.conceptsCount : "Pending"}</td>
											<td>{s.hiAnswersCount}</td>
											<td>{s.enAnswersCount}</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					)}

					{/* Tab 2: Question Paper (Reuses Student QBankPaperView) */}
					{leftTab === "paper" && (
						<div className="gp-ed-scroll-pane">
							{loadingSubject ? (
								<p className="gp-muted gp-ed-muted-sm">Loading {subjectCode}...</p>
							) : !activePaper ? (
								<p className="gp-muted gp-ed-muted-sm">No papers found for {subjectCode}.</p>
							) : (
								<QBankPaperView
									paperDefaults={paperDefaults}
									sessionLabel={activePaper.session}
									note={activePaper.note}
									items={activePaperViewItems}
									dualView={
										inlineSimilarCode
											? {
													conceptId:
														activePaperViewItems.find((i) => i.variant.questionCode === inlineSimilarCode)?.conceptId ?? "",
													currentQuestionCode: inlineSimilarCode
												}
											: null
									}
									progressMap={{}}
									hideStudentProgress
									onToggleProgress={() => undefined}
									onOpenAnswer={(target) => setSelectedQuestionCode(target.variant.questionCode)}
									onOpenDualComparison={(_cid, qCode) =>
										setInlineSimilarCode((prev) => (prev === qCode ? null : qCode))
									}
									renderInlineComparison={renderInlineSimilar}
								/>
							)}
						</div>
					)}

					{/* Tab 3: Long-Answer Editor */}
					{leftTab === "editor" && (
						<div className="gp-ed-col">
							{!selectedQuestion ? (
								<p className="gp-muted gp-ed-muted-sm">Select a question from Question Paper first.</p>
							) : (
								<>
									<div className="gp-row gp-ed-actions-bar">
										<div className="gp-row gp-ed-select-label">
											<strong>Scope:</strong>
											<select
												className="gp-input gp-ed-select"
												value={targetKey}
												onChange={(e) => handleSwitchTarget(e.target.value)}
											>
												<option value="common">Common (Shared)</option>
												<option value={selectedQuestion.item.questionCode}>
													This Question (Q.{selectedQuestion.item.qNum})
												</option>
											</select>
										</div>

										<div className="gp-row gp-ed-actions-group">
											<button
												type="button"
												className={`gp-ed-tab gp-ed-tab-sm ${editLang === "hi" ? "active" : ""}`}
												onClick={() => {
													setEditLang("hi");
													setPreviewLang("hi");
												}}
											>
												Hinglish (HI)
											</button>
											<button
												type="button"
												className={`gp-ed-tab gp-ed-tab-sm ${editLang === "en" ? "active" : ""}`}
												onClick={() => {
													setEditLang("en");
													setPreviewLang("en");
												}}
											>
												English (EN)
											</button>
										</div>
									</div>

									<div className="gp-ed-scroll-pane-short">
										{!activeBlock ? (
											<p className="gp-muted gp-ed-muted-sm">
												No answer blocks yet. Click any element on the right Answer Sheet or add a block below.
											</p>
										) : (
											<div className="gp-ed-block-card">
												<div className="gp-row gp-ed-block-head">
													<strong>
														Block #{activeBlockIndex + 1} of {draftBlocks.length} · {activeBlock.type.toUpperCase()}
													</strong>
													<div className="gp-row gp-ed-actions-group">
														<button
															type="button"
															className="gp-ed-tab gp-ed-tab-sm"
															disabled={activeBlockIndex === 0}
															onClick={() => moveBlock(activeBlockIndex, -1)}
														>
															Up
														</button>
														<button
															type="button"
															className="gp-ed-tab gp-ed-tab-sm"
															disabled={activeBlockIndex >= draftBlocks.length - 1}
															onClick={() => moveBlock(activeBlockIndex, 1)}
														>
															Down
														</button>
														<button
															type="button"
															className="gp-ed-remove-btn"
															onClick={() => {
																const remaining = draftBlocks.filter((_, i) => i !== activeBlockIndex);
																setDraftBlocks(remaining);
																setSelectedBlockId(remaining[0]?.id ?? null);
															}}
														>
															Remove
														</button>
													</div>
												</div>

												{(activeBlock.type === "heading" ||
													activeBlock.type === "paragraph" ||
													activeBlock.type === "highlight") && (
													<textarea
														className="gp-input"
														rows={activeBlock.type === "paragraph" ? 6 : 2}
														value={activeTextsMap[activeBlock.textKey] ?? ""}
														onChange={(e) =>
															setActiveTextsMap((prev) => ({ ...prev, [activeBlock.textKey]: e.target.value }))
														}
													/>
												)}

												{activeBlock.type === "code" && (
													<textarea
														className="gp-input gp-ed-code-input"
														rows={9}
														value={activeBlock.code}
														onChange={(e) =>
															setDraftBlocks((prev) =>
																prev.map((b, i) =>
																	i === activeBlockIndex && b.type === "code" ? { ...b, code: e.target.value } : b
																)
															)
														}
													/>
												)}

												{activeBlock.type === "table" && (
													<TableGridEditor
														block={activeBlock as TableBlockData}
														texts={activeTextsMap}
														onChangeBlock={(nextBlk) =>
															setDraftBlocks((prev) => prev.map((b, i) => (i === activeBlockIndex ? nextBlk : b)))
														}
														onChangeText={(k, v) => setActiveTextsMap((prev) => ({ ...prev, [k]: v }))}
													/>
												)}

												{activeBlock.type === "diagram" && (
													<DiagramVisualEditor
														diagramId={activeBlock.diagramId}
														spec={diagrams[activeBlock.diagramId] ?? { kind: "graph", nodes: [], edges: [] }}
														onChangeSpec={(nextSpec) =>
															setDiagrams((prev) => ({ ...prev, [activeBlock.diagramId]: nextSpec }))
														}
													/>
												)}
											</div>
										)}
									</div>

									<div className="gp-row gp-ed-actions-bar">
										<div className="gp-row gp-ed-actions-group">
											<Button size="sm" variant="secondary" onClick={() => addBlock("heading", activeBlockIndex)}>+ Heading</Button>
											<Button size="sm" variant="secondary" onClick={() => addBlock("paragraph", activeBlockIndex)}>+ Para</Button>
											<Button size="sm" variant="secondary" onClick={() => addBlock("code", activeBlockIndex)}>+ Code</Button>
											<Button size="sm" variant="secondary" onClick={() => addBlock("table", activeBlockIndex)}>+ Table</Button>
											<Button size="sm" variant="secondary" onClick={() => addBlock("diagram", activeBlockIndex)}>+ Diagram</Button>
											<Button size="sm" variant="secondary" onClick={() => addBlock("highlight", activeBlockIndex)}>+ Highlight</Button>
										</div>

										<div className="gp-row gp-ed-actions-group">
											{editLang === "hi" ? (
												<>
													<Button size="sm" variant="secondary" disabled={busyAction !== null} onClick={handleSaveDraft}>
														{busyAction === "save-hi" ? "Saving..." : "Save Draft"}
													</Button>
													<Button size="sm" variant="primary" disabled={busyAction !== null || draftBlocks.length === 0} onClick={handleApprove}>
														{busyAction === "approve" ? "Approving..." : "Approve"}
													</Button>
												</>
											) : (
												<Button size="sm" variant="primary" disabled={busyAction !== null} onClick={handleSaveEnglish}>
													{busyAction === "save-en" ? "Saving..." : "Save English"}
												</Button>
											)}
											<Button size="sm" variant="secondary" disabled={busyAction !== null} onClick={handleDeleteConceptAnswer}>
												Delete
											</Button>
										</div>
									</div>
								</>
							)}
						</div>
					)}

					{/* Tab 4: AI Controls (Completely Separate) */}
					{leftTab === "ai" && (
						<div className="gp-ed-col">
							<div className="gp-ed-block-card">
								<div className="gp-row gp-ed-header-row">
									<div>
										<strong>Gemini API</strong>
										<div className="gp-muted gp-ed-muted-sm">
											{aiStatus?.configured ? `${aiStatus.model} · ${aiStatus.rpmLimit} RPM` : "GEMINI_API_KEY missing in root .env"}
										</div>
									</div>
									<Button size="sm" variant="secondary" disabled={testingAi || !aiStatus?.configured} onClick={handleTestGemini}>
										{testingAi ? "Testing..." : "Test Gemini"}
									</Button>
								</div>
							</div>

							<div className="gp-ed-block-card">
								<strong className="gp-ed-preview-title">
									Current Question: {selectedQuestion ? `Q.${selectedQuestion.item.qNum}` : "None"}
								</strong>
								<div className="gp-row gp-ed-actions-group">
									<Button
										size="sm"
										variant="primary"
										disabled={!selectedQuestion || busyAction !== null || !aiStatus?.configured}
										onClick={handleGenerateHinglish}
									>
										{busyAction === "generate-hi" ? "Generating..." : "Generate Hinglish (HI)"}
									</Button>
									<Button
										size="sm"
										variant="secondary"
										disabled={!selectedQuestion || busyAction !== null || !detail?.hi || !aiStatus?.configured}
										onClick={handleTranslateEnglish}
									>
										{busyAction === "translate-en" ? "Translating..." : "Translate HI -> EN"}
									</Button>
								</div>
							</div>

							<div className="gp-ed-block-card">
								<strong className="gp-ed-preview-title">Subject Batch ({subjectCode})</strong>
								<div className="gp-row gp-ed-actions-group">
									<Button
										size="sm"
										variant="primary"
										disabled={!hasConcepts || Boolean(batch?.running) || stats.missing === 0 || !aiStatus?.configured}
										onClick={() =>
											void api
												.post<BatchJobState>(`/api/admin/academic/qbank/${encodeURIComponent(subjectCode)}/studio-batch/start`, { kind: "hinglish" })
												.then(setBatch)
										}
									>
										Generate Missing ({stats.missing})
									</Button>
									<Button
										size="sm"
										variant="secondary"
										disabled={!hasConcepts || Boolean(batch?.running) || stats.approved === 0 || !aiStatus?.configured}
										onClick={() =>
											void api
												.post<BatchJobState>(`/api/admin/academic/qbank/${encodeURIComponent(subjectCode)}/studio-batch/start`, { kind: "translate" })
												.then(setBatch)
										}
									>
										Translate Approved ({stats.approved})
									</Button>
									{batch?.running && (
										<Button
											size="sm"
											variant="secondary"
											onClick={() =>
												void api
													.post<BatchJobState>(`/api/admin/academic/qbank/${encodeURIComponent(subjectCode)}/studio-batch/stop`, {})
													.then(setBatch)
											}
										>
											Stop ({batch.completed}/{batch.total})
										</Button>
									)}
								</div>
								{batch?.running && (
									<div className="gp-muted gp-ed-muted-sm">
										Running {batch.kind}: {batch.completed}/{batch.total} ({batch.failed} failed)
										{batch.currentConceptId ? ` · ${batch.currentConceptId}` : ""}
									</div>
								)}
							</div>
						</div>
					)}
				</section>

				{/* RIGHT PANEL: Reusing Student HandwrittenSheet */}
				<section className="gp-ed-panel">
					<div className="gp-row gp-ed-preview-head">
						<div>
							<strong className="gp-ed-preview-title">
								{selectedQuestion ? `${selectedQuestion.paper.session} · Q.${selectedQuestion.item.qNum}` : "Sheet Preview"}
							</strong>
							{selectedQuestion && (
								<div className="gp-muted gp-ed-muted-sm">
									{selectedQuestion.item.conceptTitle}
								</div>
							)}
						</div>

						<div className="gp-row gp-ed-actions-group">
							<button
								type="button"
								className={`gp-ed-tab gp-ed-tab-sm ${previewLang === "en" ? "active" : ""}`}
								onClick={() => setPreviewLang("en")}
							>
								EN
							</button>
							<button
								type="button"
								className={`gp-ed-tab gp-ed-tab-sm ${previewLang === "hi" ? "active" : ""}`}
								onClick={() => setPreviewLang("hi")}
							>
								HI
							</button>
							<select
								className="gp-input gp-ed-select-sm"
								value={previewStyle}
								onChange={(e) => setPreviewStyle(e.target.value as ReadingStyle)}
							>
								<option value="handwritten">Handwritten</option>
								<option value="clean">Clean</option>
							</select>
							<select
								className="gp-input gp-ed-select-sm"
								value={previewPaper}
								onChange={(e) => setPreviewPaper(e.target.value as SheetPaperStyle)}
							>
								<option value="ruled">Ruled</option>
								<option value="cream">Cream</option>
								<option value="grid">Grid</option>
								<option value="plain">Plain</option>
							</select>
						</div>
					</div>

					<div className="gp-ed-preview-scroll">
						{selectedQuestion ? (
							<HandwrittenSheet
								styleMode={previewStyle}
								paperStyle={previewPaper}
								selectedBlockId={leftTab === "editor" ? activeBlock?.id ?? null : null}
								onSelectBlock={(blockId) => {
									setSelectedBlockId(blockId);
									setLeftTab("editor");
								}}
								doc={{
									subjectCode,
									session: selectedQuestion.paper.session,
									qNum: selectedQuestion.item.qNum,
									marks:
										selectedQuestion.item.marksLabel ??
										(selectedQuestion.item.marks ? String(selectedQuestion.item.marks) : undefined),
									questionText: selectedQuestion.item.questionText,
									questionMedia: selectedQuestion.item.media as Array<{ id: string; spec: any }>,
									answerSections: livePreviewSections
								}}
							/>
						) : (
							<p className="gp-muted gp-ed-empty-msg">
								Select a question to preview its multi-page Answer Sheet.
							</p>
						)}
					</div>
				</section>
			</div>
		</div>
	);
}
