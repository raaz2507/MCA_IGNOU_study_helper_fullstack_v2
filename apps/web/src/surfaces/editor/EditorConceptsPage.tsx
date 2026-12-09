import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@gyanpath/shared/ui";
import { toast } from "sonner";
import { api } from "../../core/api.js";
import { QBankPaperView } from "../student/qbank/QBankPaperView.js";
import { QBankQuestionPrompt } from "../student/qbank/QBankQuestionPrompt.js";
import { RoughTornQuestionSlip } from "../student/qbank/RoughSketch.js";
import type { QBankConceptItem, QBankDataset, QBankDiagramSpec, QBankPaperQuestionItem } from "../student/qbank/qbank.types.js";
import "../student/qbank/qbank.css";
import { QBankStudioHeader } from "./QBankStudioHeader.js";
import "./editor-qbank.css";

interface QBankSubjectOverview {
	programCode: string;
	subjectCode: string;
	hasConcepts: boolean;
	papersCount: number;
	conceptsCount: number;
	questionsCount: number;
}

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
}

interface StudioPaper {
	id: string;
	year: number;
	session: string;
	note?: string;
	items: StudioPaperQuestion[];
}

interface StudioResponse {
	subjectCode: string;
	paperDefaults?: QBankDataset["paperDefaults"];
	hasConcepts: boolean;
	blocks?: Record<string, string>;
	units?: Record<string, { block: string; name: string }>;
	papers: StudioPaper[];
	concepts: QBankConceptItem[];
}

interface StagedAddItem {
	questionCode: string;
	session: string;
	qNum: string;
	questionText: string;
	media?: Array<{ id: string; spec: QBankDiagramSpec }>;
	matchType: "EXACT" | "SIMILAR" | "UNIQUE";
}

interface StagedUnlinkItem {
	conceptId: string;
	questionCode: string;
	session: string;
	qNum: string;
	questionText: string;
	media?: Array<{ id: string; spec: QBankDiagramSpec }>;
}

type AiDiffStatus = "NEW" | "SAME" | "CONFLICT";

interface AiSuggestedQuestion {
	questionCode: string;
	session: string;
	qNum: string;
	questionText: string;
	matchType: "EXACT" | "SIMILAR" | "UNIQUE";
	diffStatus: AiDiffStatus;
	existingConceptId?: string;
	existingConceptTitle?: string;
}

interface AiSuggestedGroup {
	conceptId: string;
	title: string;
	unitId: string | null;
	unitLabel: string | null;
	difficulty: "EASY" | "MEDIUM" | "HARD" | null;
	tags: string[];
	groupStatus: AiDiffStatus;
	existsInSaved: boolean;
	questions: AiSuggestedQuestion[];
}

interface AiGroupingAudit {
	invalidQuestionCodes: string[];
	duplicateAssignments: string[];
	skippedQuestionCodes: string[];
	invalidUnitAssignments: Array<{ conceptId: string; rawUnitId: string | null }>;
}

interface AiGroupingLogEntry {
	ts: string;
	level: "info" | "warn" | "error";
	message: string;
}

interface AiBatchStatus {
	batchNum: number;
	count: number;
	status: "pending" | "running" | "done" | "error";
	groupsCount?: number;
	error?: string;
}

interface AiGroupingJobState {
	subjectCode: string;
	status: "idle" | "running" | "done" | "error" | "stopped";
	scope: "unmapped" | "missing_unit" | "paper" | "all";
	currentBatch: number;
	totalBatches: number;
	processedQuestions: number;
	totalQuestions: number;
	batches: AiBatchStatus[];
	logs: AiGroupingLogEntry[];
	lastPromptSent: string | null;
	error: string | null;
	result: {
		totalAnalyzed: number;
		groups: AiSuggestedGroup[];
		stats: { newSafe: number; conflicts: number; same: number };
		audit: AiGroupingAudit;
	} | null;
}

const ALL_PAPERS_ID = "__ALL__";
const UNMAPPED_ID = "__UNMAPPED__";
const MISSING_UNIT_ID = "__MISSING_UNIT__";
const CONCEPT_GROUPS_ID = "__GROUPS__";

const DEFAULT_AI_PROMPT =
	"Group repeated or conceptually equivalent IGNOU MCA exam questions into clean Concept Groups. Reuse existing Concept IDs when a question matches an existing topic, pick the best matching Unit ID from the provided list, and assign concise UPPER_SNAKE_CASE IDs for new topics. Keep distinct topics separate even if they share keywords.";

const DEFAULT_PAPER_DEFAULTS: QBankDataset["paperDefaults"] = {
	programTitle: "IGNOU MCA (New)",
	subjectLine: "",
	time: "3 Hours",
	maxMarks: 100
};

function LazyPaperSection({
	sessionLabel,
	eager = false,
	children
}: {
	sessionLabel: string;
	eager?: boolean;
	children: ReactNode;
}) {
	const [visible, setVisible] = useState(eager);
	const ref = useRef<HTMLDivElement | null>(null);

	useEffect(() => {
		if (visible) return;
		const el = ref.current;
		if (!el || typeof IntersectionObserver === "undefined") {
			setVisible(true);
			return;
		}
		const io = new IntersectionObserver(
			(entries) => {
				if (entries.some((e) => e.isIntersecting)) {
					setVisible(true);
					io.disconnect();
				}
			},
			{ rootMargin: "700px 0px" }
		);
		io.observe(el);
		return () => io.disconnect();
	}, [visible]);

	if (visible) return <>{children}</>;
	return (
		<div ref={ref} className="gp-ed-paper-placeholder">
			Loading {sessionLabel}…
		</div>
	);
}

export function EditorConceptsPage() {
	const [overview, setOverview] = useState<QBankSubjectOverview[]>([]);
	const [programCode, setProgramCode] = useState("MCA_NEW");
	const [subjectCode, setSubjectCode] = useState("MCS-212");
	const [viewMode, setViewMode] = useState<"single" | "split">("split");

	const [hasConcepts, setHasConcepts] = useState(false);
	const [paperDefaults, setPaperDefaults] = useState<QBankDataset["paperDefaults"]>(DEFAULT_PAPER_DEFAULTS);
	const [blocks, setBlocks] = useState<Record<string, string>>({});
	const [units, setUnits] = useState<Record<string, { block: string; name: string }>>({});
	const [papers, setPapers] = useState<StudioPaper[]>([]);
	const [concepts, setConcepts] = useState<QBankConceptItem[]>([]);
	const [leftPaperId, setLeftPaperId] = useState("");
	const [rightPaperId, setRightPaperId] = useState("");

	// Basket state
	const [basketAdd, setBasketAdd] = useState<StagedAddItem[]>([]);
	const [basketUnlink, setBasketUnlink] = useState<StagedUnlinkItem[]>([]);
	const [basketExpanded, setBasketExpanded] = useState(false);
	const [targetMode, setTargetMode] = useState<"existing" | "new">("existing");
	const [targetConceptId, setTargetConceptId] = useState("");
	const [newConceptId, setNewConceptId] = useState("");
	const [newConceptTitle, setNewConceptTitle] = useState("");
	const [groupUnitId, setGroupUnitId] = useState("");
	const [groupDifficulty, setGroupDifficulty] = useState<"EASY" | "MEDIUM" | "HARD">("MEDIUM");
	const [groupTagsText, setGroupTagsText] = useState("");
	const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);
	const [savingBasket, setSavingBasket] = useState(false);
	const [expandedItems, setExpandedItems] = useState<Set<string>>(new Set());

	// AI Grouping Studio state
	const [aiScope, setAiScope] = useState<"unmapped" | "missing_unit" | "paper" | "all">("unmapped");
	const [aiLoading, setAiLoading] = useState(false);
	const [aiSaving, setAiSaving] = useState(false);
	const [aiGroups, setAiGroups] = useState<AiSuggestedGroup[]>([]);
	const [aiStats, setAiStats] = useState<{ newSafe: number; conflicts: number; same: number } | null>(null);
	const [aiAudit, setAiAudit] = useState<AiGroupingAudit | null>(null);
	const [aiJob, setAiJob] = useState<AiGroupingJobState | null>(null);
	const [aiLogFilter, setAiLogFilter] = useState<"all" | "info" | "warn" | "error">("all");
	const [aiLogsExpanded, setAiLogsExpanded] = useState(false);
	const [aiPayloadOpen, setAiPayloadOpen] = useState(false);
	const [aiDiffMode, setAiDiffMode] = useState(false);
	const [aiOnlyChanges, setAiOnlyChanges] = useState(true);
	const [aiPromptOpen, setAiPromptOpen] = useState(false);
	const [aiPromptText, setAiPromptText] = useState(DEFAULT_AI_PROMPT);
	const [aiModel, setAiModel] = useState("");
	const [aiAutoRetry, setAiAutoRetry] = useState(true);

	// Merge / Replace / Cancel prompt when clicking an existing group while basket is non-empty
	const [pendingGroupLoad, setPendingGroupLoad] = useState<QBankConceptItem | null>(null);

	const loadOverview = useCallback(async () => {
		try {
			const res = await api.get<{ subjects: QBankSubjectOverview[] }>("/api/admin/academic/qbank/overview");
			setOverview(res.subjects ?? []);
		} catch {
			setOverview([]);
		}
	}, []);

	const loadSubject = useCallback(async (code: string) => {
		try {
			const res = await api.get<StudioResponse>(
				`/api/admin/academic/qbank/${encodeURIComponent(code)}/studio`
			);
			setHasConcepts(res.hasConcepts);
			setPaperDefaults(res.paperDefaults ?? DEFAULT_PAPER_DEFAULTS);
			const nextBlocks = res.blocks ?? {};
			const nextUnits = res.units ?? {};
			setBlocks(nextBlocks);
			setUnits(nextUnits);
			setPapers(res.papers ?? []);
			setConcepts(res.concepts ?? []);
			const nextConcepts = res.concepts ?? [];
			const nextPapers = res.papers ?? [];
			const mappedCodes = new Set<string>();
			for (const c of nextConcepts) {
				for (const v of c.variants) mappedCodes.add(v.questionCode);
			}
			const hasUnmapped = nextPapers.some((p) => p.items.some((it) => !mappedCodes.has(it.questionCode)));
			const isSpecialId = (id: string) =>
				id === ALL_PAPERS_ID ||
				id === UNMAPPED_ID ||
				id === MISSING_UNIT_ID ||
				id === CONCEPT_GROUPS_ID;

			setLeftPaperId((prev) => {
				if (isSpecialId(prev) || (prev && nextPapers.some((p) => p.id === prev))) return prev;
				return nextConcepts.length > 0 && hasUnmapped ? UNMAPPED_ID : ALL_PAPERS_ID;
			});
			setRightPaperId((prev) => {
				if (isSpecialId(prev) || (prev && nextPapers.some((p) => p.id === prev))) return prev;
				return nextConcepts.length > 0 ? CONCEPT_GROUPS_ID : ALL_PAPERS_ID;
			});
			const nextTargetId =
				targetConceptId && res.concepts.some((c) => c.id === targetConceptId)
					? targetConceptId
					: res.concepts[0]?.id ?? "";
			setTargetConceptId(nextTargetId);
			const firstUnitId = Object.keys(nextUnits)[0] ?? "";
			setGroupUnitId((prev) => (prev && nextUnits[prev] ? prev : firstUnitId));
			if (res.concepts.length === 0) setTargetMode("new");
		} catch {
			setBlocks({});
			setUnits({});
			setPapers([]);
			setConcepts([]);
		}
	}, []);

	useEffect(() => {
		void loadOverview();
	}, [loadOverview]);

	const programs = useMemo(() => Array.from(new Set(overview.map((s) => s.programCode))), [overview]);
	const programSubjects = useMemo(
		() => overview.filter((s) => s.programCode === programCode),
		[overview, programCode]
	);

	useEffect(() => {
		if (programSubjects.length > 0 && !programSubjects.some((s) => s.subjectCode === subjectCode)) {
			const mcs212 = programSubjects.find((s) => s.subjectCode === "MCS-212");
			setSubjectCode((mcs212 ?? programSubjects[0]!).subjectCode);
		}
	}, [programSubjects, subjectCode]);

	useEffect(() => {
		if (subjectCode) {
			setBasketAdd([]);
			setBasketUnlink([]);
			setConfirmSaveOpen(false);
			setAiGroups([]);
			setAiStats(null);
			setAiAudit(null);
			setAiJob(null);
			setAiDiffMode(false);
			void loadSubject(subjectCode);
			void api
				.get<AiGroupingJobState>(
					`/api/admin/academic/qbank/${encodeURIComponent(subjectCode)}/concepts/ai-suggest/status`
				)
				.then((st) => {
					if (st.batches.length > 0 || st.logs.length > 0 || st.result) {
						setAiJob(st);
						if (st.status === "running") {
							setAiLoading(true);
						}
						if (st.result) {
							setAiGroups(st.result.groups ?? []);
							setAiStats(st.result.stats ?? { newSafe: 0, conflicts: 0, same: 0 });
							setAiAudit(st.result.audit ?? null);
						}
					}
				})
				.catch(() => undefined);
		}
	}, [subjectCode, loadSubject]);

	useEffect(() => {
		if (!aiLoading || !subjectCode) return;
		const timer = setInterval(async () => {
			try {
				const st = await api.get<AiGroupingJobState>(
					`/api/admin/academic/qbank/${encodeURIComponent(subjectCode)}/concepts/ai-suggest/status`
				);
				setAiJob(st);
				if (st.status !== "running") {
					setAiLoading(false);
					if (st.result) {
						setAiGroups(st.result.groups ?? []);
						setAiStats(st.result.stats ?? { newSafe: 0, conflicts: 0, same: 0 });
						setAiAudit(st.result.audit ?? null);
						if ((st.result.groups ?? []).length > 0 && st.status === "done") {
							setAiDiffMode(true);
						}
					}
					if (st.status === "done" && st.result) {
						toast.success(
							`AI analyzed ${st.result.totalAnalyzed} questions into ${st.result.groups.length} groups.`
						);
					} else if (st.status === "error") {
						toast.error(
							st.result?.groups.length
								? `${st.error || "AI error"} — kept ${st.result.groups.length} partial groups.`
								: st.error || "AI Grouping failed"
						);
					} else if (st.status === "stopped") {
						toast.warning(
							st.result?.groups.length
								? `Stopped — kept ${st.result.groups.length} partial groups.`
								: "AI Grouping stopped."
						);
					}
				}
			} catch {
				// keep polling briefly
			}
		}, 1200);
		return () => clearInterval(timer);
	}, [aiLoading, subjectCode]);

	const toPaperViewItems = useCallback(
		(paper: StudioPaper | null): QBankPaperQuestionItem[] => {
			if (!paper) return [];
			const conceptMap = new Map(concepts.map((c) => [c.id, c]));
			return paper.items.map((it) => {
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
						paperId: paper.id,
						year: paper.year,
						session: paper.session,
						qNum: it.qNum,
						matchType: it.matchType,
						marks: it.marks,
						marksLabel: it.marksLabel,
						questionText: it.questionText,
						media: it.media as Array<{ id: string; spec: any }>
					},
					conceptId: c ? c.id : "",
					conceptTitle: c ? c.title : "",
					blockId: c?.blockId ?? "",
					unitId: c?.unitId ?? "",
					unitName: c?.unitName ?? "",
					repeatCount: c?.repeatCount ?? 1,
					dominantMatchType: c?.dominantMatchType ?? "UNIQUE",
					otherAppearances
				};
			});
		},
		[concepts]
	);

	const paperItemsById = useMemo(() => {
		const map = new Map<string, QBankPaperQuestionItem[]>();
		for (const p of papers) {
			map.set(p.id, toPaperViewItems(p));
		}
		return map;
	}, [papers, toPaperViewItems]);

	const unmappedItems = useMemo(() => {
		const out: QBankPaperQuestionItem[] = [];
		const seen = new Set<string>();
		for (const p of papers) {
			for (const item of paperItemsById.get(p.id) ?? []) {
				if (!item.conceptId && !seen.has(item.variant.questionCode)) {
					seen.add(item.variant.questionCode);
					out.push(item);
				}
			}
		}
		return out;
	}, [papers, paperItemsById]);

	const groupCanonicalItems = useMemo<QBankPaperQuestionItem[]>(() => {
		return concepts
			.filter((c) => c.variants.length > 0)
			.map((c) => {
				const primary = c.variants[0]!;
				return {
					qNum: primary.qNum,
					variant: primary,
					conceptId: c.id,
					conceptTitle: c.title,
					blockId: c.blockId ?? "",
					unitId: c.unitId ?? "",
					unitName: c.unitName ?? "",
					repeatCount: c.repeatCount,
					dominantMatchType: c.dominantMatchType,
					otherAppearances: c.variants.slice(1).map((ov) => ({
						questionCode: ov.questionCode,
						session: ov.session,
						year: ov.year,
						qNum: ov.qNum,
						matchType: ov.matchType
					}))
				};
			});
	}, [concepts]);

	const missingUnitItems = useMemo(
		() => groupCanonicalItems.filter((it) => !it.unitId || !units[it.unitId]),
		[groupCanonicalItems, units]
	);

	const conceptByQuestionCode = useMemo(() => {
		const map = new Map<string, QBankConceptItem>();
		for (const c of concepts) {
			for (const v of c.variants) {
				map.set(v.questionCode, c);
			}
		}
		return map;
	}, [concepts]);

	const handleAddToBasket = (item: QBankPaperQuestionItem) => {
		const qCode = item.variant.questionCode;
		setBasketUnlink((prev) => prev.filter((u) => u.questionCode !== qCode));
		setBasketAdd((prev) => {
			if (prev.some((a) => a.questionCode === qCode)) return prev;
			return [
				...prev,
				{
					questionCode: qCode,
					session: item.variant.session,
					qNum: item.qNum,
					questionText: item.variant.questionText,
					media: item.variant.media,
					matchType: "SIMILAR"
				}
			];
		});
	};

	const handleRemoveOrUnlink = (item: QBankPaperQuestionItem) => {
		const qCode = item.variant.questionCode;
		if (basketAdd.some((a) => a.questionCode === qCode)) {
			setBasketAdd((prev) => prev.filter((a) => a.questionCode !== qCode));
			return;
		}
		const savedConcept = conceptByQuestionCode.get(qCode);
		if (!savedConcept) return;
		setBasketUnlink((prev) =>
			prev.some((u) => u.questionCode === qCode)
				? prev.filter((u) => u.questionCode !== qCode)
				: [
						...prev,
						{
							conceptId: savedConcept.id,
							questionCode: qCode,
							session: item.variant.session,
							qNum: item.qNum,
							questionText: item.variant.questionText,
							media: item.variant.media
						}
					]
		);
	};

	const loadConceptIntoBasket = (concept: QBankConceptItem, mode: "replace" | "merge") => {
		const incoming: StagedAddItem[] = concept.variants.map((v) => ({
			questionCode: v.questionCode,
			session: v.session,
			qNum: v.qNum,
			questionText: v.questionText,
			media: v.media,
			matchType: v.matchType
		}));
		if (mode === "replace") {
			setBasketUnlink([]);
			setBasketAdd(incoming);
			setTargetMode("existing");
			setTargetConceptId(concept.id);
		} else {
			setBasketAdd((prev) => {
				const map = new Map(prev.map((x) => [x.questionCode, x]));
				for (const item of incoming) {
					if (!map.has(item.questionCode)) map.set(item.questionCode, item);
				}
				return Array.from(map.values());
			});
			setTargetMode("existing");
			setTargetConceptId(concept.id);
		}
		setGroupUnitId(concept.unitId || Object.keys(units)[0] || "");
		setGroupDifficulty(concept.difficulty || "MEDIUM");
		setGroupTagsText((concept.tags ?? []).join(", "));
		setBasketExpanded(true);
	};

	const handleClickGroup = (conceptId: string) => {
		const concept = concepts.find((c) => c.id === conceptId);
		if (!concept) return;
		if (basketAdd.length === 0 && basketUnlink.length === 0) {
			loadConceptIntoBasket(concept, "replace");
			toast.info(`Loaded "${concept.title}" (${concept.variants.length} Qs) into Basket.`);
		} else {
			setPendingGroupLoad(concept);
		}
	};

	const clearBasket = () => {
		setBasketAdd([]);
		setBasketUnlink([]);
		setExpandedItems(new Set());
		setConfirmSaveOpen(false);
		setBasketExpanded(false);
	};

	const toggleItemExpand = (qCode: string) => {
		setExpandedItems((prev) => {
			const next = new Set(prev);
			if (next.has(qCode)) next.delete(qCode);
			else next.add(qCode);
			return next;
		});
	};

	const syncExistingGroupMeta = (cid: string) => {
		const found = concepts.find((c) => c.id === cid);
		if (!found) return;
		setGroupUnitId(found.unitId || Object.keys(units)[0] || "");
		setGroupDifficulty(found.difficulty || "MEDIUM");
		setGroupTagsText((found.tags ?? []).join(", "));
	};

	const handleRunAiGrouping = async (mode: "restart" | "resume" | "single_batch" = "restart", batchNumber?: number) => {
		setAiLoading(true);
		setAiLogsExpanded(true);
		if (mode === "restart") {
			setAiAudit(null);
		}
		try {
			const job = await api.post<AiGroupingJobState>(
				`/api/admin/academic/qbank/${encodeURIComponent(subjectCode)}/concepts/ai-suggest/start`,
				{
					scope: aiScope,
					paperId: aiScope === "paper" ? (leftPaperId === ALL_PAPERS_ID ? papers[0]?.id : leftPaperId) : undefined,
					customPrompt: aiPromptText.trim() || undefined,
					model: aiModel || undefined,
					autoRetry: aiAutoRetry,
					mode,
					batchNumber
				}
			);
			setAiJob(job);
		} catch (err) {
			setAiLoading(false);
			toast.error(err instanceof Error ? err.message : "Failed to start AI Grouping");
		}
	};

	const handleStopAiGrouping = async () => {
		try {
			const job = await api.post<AiGroupingJobState>(
				`/api/admin/academic/qbank/${encodeURIComponent(subjectCode)}/concepts/ai-suggest/stop`,
				{}
			);
			setAiJob(job);
		} catch {
			// ignore
		}
	};

	const handleClearAiCache = async () => {
		try {
			await api.delete(`/api/admin/academic/qbank/${encodeURIComponent(subjectCode)}/concepts/ai-suggest/cache`);
			setAiJob(null);
			setAiGroups([]);
			setAiStats(null);
			setAiAudit(null);
			setAiDiffMode(false);
			toast.success(`Cleared AI batch cache for ${subjectCode}.`);
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Failed to clear cache");
		}
	};

	const updateAiGroup = (conceptId: string, patch: Partial<AiSuggestedGroup>) => {
		setAiGroups((prev) => prev.map((g) => (g.conceptId === conceptId ? { ...g, ...patch } : g)));
	};

	const handleAcceptAiGroup = async (group: AiSuggestedGroup) => {
		setAiSaving(true);
		try {
			await api.post(`/api/admin/academic/qbank/${encodeURIComponent(subjectCode)}/concepts/apply-basket`, {
				conceptId: group.conceptId,
				newConceptTitle: group.title,
				unitId: group.unitId ?? undefined,
				difficulty: group.difficulty ?? undefined,
				tags: group.tags,
				addItems: group.questions.map((q) => ({ questionCode: q.questionCode, matchType: q.matchType })),
				unlinkItems: []
			});
			setAiGroups((prev) => prev.filter((g) => g.conceptId !== group.conceptId));
			await loadSubject(subjectCode);
			await loadOverview();
			toast.success(`Saved AI group "${group.title}"!`);
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Failed to save AI group");
		} finally {
			setAiSaving(false);
		}
	};

	const handleAcceptAllSafeAi = async () => {
		const safeGroups = aiGroups.filter((g) => g.groupStatus === "NEW" && g.unitId !== null);
		if (safeGroups.length === 0) {
			toast.warning("No non-conflicting NEW AI groups with a valid Unit to auto-save.");
			return;
		}
		setAiSaving(true);
		try {
			for (const g of safeGroups) {
				const safeQs = g.questions.filter((q) => q.diffStatus === "NEW");
				const itemsToSave = safeQs.length > 0 ? safeQs : g.questions;
				if (itemsToSave.length === 0) continue;
				await api.post(`/api/admin/academic/qbank/${encodeURIComponent(subjectCode)}/concepts/apply-basket`, {
					conceptId: g.conceptId,
					newConceptTitle: g.title,
					unitId: g.unitId ?? undefined,
					difficulty: g.difficulty ?? undefined,
					tags: g.tags,
					addItems: itemsToSave.map((q) => ({ questionCode: q.questionCode, matchType: q.matchType })),
					unlinkItems: []
				});
			}
			const savedIds = new Set(safeGroups.map((g) => g.conceptId));
			setAiGroups((prev) => prev.filter((g) => !savedIds.has(g.conceptId)));
			await loadSubject(subjectCode);
			await loadOverview();
			toast.success(`Saved ${safeGroups.length} safe AI group(s)!`);
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Failed to save safe AI groups");
		} finally {
			setAiSaving(false);
		}
	};

	const handleLoadAiGroupToBasket = (group: AiSuggestedGroup) => {
		setBasketUnlink([]);
		setBasketAdd(
			group.questions.map((q) => ({
				questionCode: q.questionCode,
				session: q.session,
				qNum: q.qNum,
				questionText: q.questionText,
				matchType: q.matchType
			}))
		);
		if (group.existsInSaved) {
			setTargetMode("existing");
			setTargetConceptId(group.conceptId);
		} else {
			setTargetMode("new");
			setNewConceptId(group.conceptId);
			setNewConceptTitle(group.title);
		}
		setGroupUnitId(group.unitId ?? "");
		setGroupDifficulty(group.difficulty ?? "MEDIUM");
		setGroupTagsText(group.tags.join(", "));
		setAiDiffMode(false);
		setBasketExpanded(true);
		toast.info(`Loaded AI suggestion "${group.title}" into Basket for editing.`);
	};

	const handleConfirmSaveBasket = async () => {
		const finalConceptId = targetMode === "new" ? newConceptId.trim() : targetConceptId;
		if (basketAdd.length > 0 && !finalConceptId) {
			toast.error("Select an existing group or enter a new Concept ID.");
			return;
		}
		setSavingBasket(true);
		try {
			const parsedTags = groupTagsText
				.split(",")
				.map((t) => t.trim())
				.filter(Boolean);
			await api.post(`/api/admin/academic/qbank/${encodeURIComponent(subjectCode)}/concepts/apply-basket`, {
				conceptId: finalConceptId || "UNLINK_ONLY",
				newConceptTitle: targetMode === "new" ? newConceptTitle.trim() : undefined,
				unitId: groupUnitId || undefined,
				difficulty: groupDifficulty,
				tags: parsedTags,
				addItems: basketAdd.map((a) => ({ questionCode: a.questionCode, matchType: a.matchType })),
				unlinkItems: basketUnlink.map((u) => ({ conceptId: u.conceptId, questionCode: u.questionCode }))
			});
			await loadSubject(subjectCode);
			await loadOverview();
			clearBasket();
			setNewConceptId("");
			setNewConceptTitle("");
			setGroupTagsText("");
			toast.success("Saved grouping changes to concepts.json!");
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Failed to save basket");
		} finally {
			setSavingBasket(false);
		}
	};

	const renderLeftControls = (item: QBankPaperQuestionItem) => {
		const qCode = item.variant.questionCode;
		const isAdded = basketAdd.some((a) => a.questionCode === qCode);
		const isUnlink = basketUnlink.some((u) => u.questionCode === qCode);
		return (
			<>
				<button
					type="button"
					className={`gp-qnum-btn gp-qnum-btn--add ${isAdded ? "is-active" : ""}`}
					title="Add question to basket (+)"
					aria-label={`Add ${item.qNum}`}
					onClick={() => handleAddToBasket(item)}
				>
					+
				</button>
				<button
					type="button"
					className={`gp-qnum-btn gp-qnum-btn--remove ${isUnlink ? "is-active" : ""}`}
					title={isAdded ? "Remove from basket (-)" : "Mark question to unlink (-)"}
					aria-label={`Remove ${item.qNum}`}
					onClick={() => handleRemoveOrUnlink(item)}
				>
					−
				</button>
			</>
		);
	};

	const getQuestionStateClass = (item: QBankPaperQuestionItem) => {
		const qCode = item.variant.questionCode;
		if (basketAdd.some((a) => a.questionCode === qCode)) return "gp-paper-qsection--in-basket";
		if (basketUnlink.some((u) => u.questionCode === qCode)) return "gp-paper-qsection--unlink";
		return "";
	};

	const activeOverview = programSubjects.find((s) => s.subjectCode === subjectCode);
	const groupedCount = concepts.reduce((sum, c) => sum + c.variants.length, 0);
	const totalQ = activeOverview?.questionsCount ?? papers.reduce((sum, p) => sum + p.items.length, 0);
	const unmappedCount = Math.max(0, totalQ - groupedCount);
	const pct = totalQ > 0 ? Math.round((groupedCount / totalQ) * 100) : 0;
	const totalBasketActions = basketAdd.length + basketUnlink.length;

	const renderPaperPane = (
		label: string,
		selectedPaperId: string,
		onChangePaperId: (id: string) => void
	) => {
		const isSpecial =
			selectedPaperId === UNMAPPED_ID ||
			selectedPaperId === MISSING_UNIT_ID ||
			selectedPaperId === CONCEPT_GROUPS_ID;
		const specialItems =
			selectedPaperId === UNMAPPED_ID
				? unmappedItems
				: selectedPaperId === MISSING_UNIT_ID
					? missingUnitItems
					: groupCanonicalItems;
		const specialLabel =
			selectedPaperId === UNMAPPED_ID
				? `Unmapped Questions (${unmappedItems.length})`
				: selectedPaperId === MISSING_UNIT_ID
					? `Missing Unit Groups (${missingUnitItems.length})`
					: `Concept Groups (${groupCanonicalItems.length} Topics)`;
		const selectedPapers =
			selectedPaperId === ALL_PAPERS_ID ? papers : papers.filter((p) => p.id === selectedPaperId);

		return (
			<section className="gp-ed-panel">
				<div className="gp-row gp-ed-header-row">
					<strong className="gp-ed-preview-title">{label}</strong>
					<select
						className="gp-input gp-ed-select"
						value={selectedPaperId}
						onChange={(e) => onChangePaperId(e.target.value)}
					>
						<option value={UNMAPPED_ID}>Unmapped Only ({unmappedItems.length})</option>
						<option value={MISSING_UNIT_ID}>Missing Unit ({missingUnitItems.length})</option>
						<option value={CONCEPT_GROUPS_ID}>Concept Groups ({groupCanonicalItems.length})</option>
						<option value={ALL_PAPERS_ID}>All Years ({papers.length} Papers)</option>
						{papers.map((p) => (
							<option key={p.id} value={p.id}>
								{p.session} ({p.items.length} Qs)
							</option>
						))}
					</select>
				</div>

				<div className="gp-ed-scroll-pane">
					{isSpecial ? (
						specialItems.length === 0 ? (
							<p className="gp-muted gp-ed-muted-sm">No items in "{specialLabel}" for {subjectCode}.</p>
						) : (
							<QBankPaperView
								paperDefaults={paperDefaults}
								sessionLabel={specialLabel}
								items={specialItems}
								dualView={null}
								progressMap={{}}
								hideStudentProgress
								compactHeader
								renderLeftControls={renderLeftControls}
								getQuestionStateClass={getQuestionStateClass}
								onToggleProgress={() => undefined}
								onOpenAnswer={(target) => handleClickGroup(target.conceptId)}
								onOpenDualComparison={(cid) => handleClickGroup(cid)}
							/>
						)
					) : selectedPapers.length === 0 ? (
						<p className="gp-muted gp-ed-muted-sm">No papers found for {subjectCode}.</p>
					) : (
						<div className="gp-stack-sm">
							{selectedPapers.map((p, idx) => (
								<LazyPaperSection key={p.id} sessionLabel={p.session} eager={idx < 2}>
									<QBankPaperView
										paperDefaults={paperDefaults}
										sessionLabel={p.session}
										note={p.note}
										items={paperItemsById.get(p.id) ?? []}
										dualView={null}
										progressMap={{}}
										hideStudentProgress
										compactHeader
										renderLeftControls={renderLeftControls}
										getQuestionStateClass={getQuestionStateClass}
										onToggleProgress={() => undefined}
										onOpenAnswer={(target) => handleClickGroup(target.conceptId)}
										onOpenDualComparison={(cid) => handleClickGroup(cid)}
									/>
								</LazyPaperSection>
							))}
						</div>
					)}
				</div>
			</section>
		);
	};

	return (
		<div className="gp-page gp-ed-studio-page gp-ed-concepts-wrap">

			<QBankStudioHeader
				title="Question Grouping"
				programs={programs}
				programCode={programCode}
				onProgramChange={setProgramCode}
				subjects={programSubjects.map((s) => ({
					programCode: s.programCode,
					subjectCode: s.subjectCode,
					label: `${s.subjectCode} ${s.hasConcepts ? `(${s.conceptsCount} groups)` : "(Needs Init)"}`
				}))}
				subjectCode={subjectCode}
				onSubjectChange={setSubjectCode}
				extraSelectors={
					<div className="gp-seg-group" role="radiogroup" aria-label="Paper View Mode">
						<button
							type="button"
							role="radio"
							aria-checked={!aiDiffMode && viewMode === "single"}
							aria-label="Single Paper View"
							title="Single Paper View (A)"
							className={`gp-seg-group__item gp-seg-icon-btn ${!aiDiffMode && viewMode === "single" ? "is-active" : ""}`.trim()}
							onClick={() => {
								setAiDiffMode(false);
								setViewMode("single");
							}}
						>
							<svg width="22" height="18" viewBox="0 0 22 18" aria-hidden="true">
								<rect x="1" y="1" width="20" height="16" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" />
								<text x="11" y="12.5" textAnchor="middle" fontSize="10" fontWeight="700" fill="currentColor">
									A
								</text>
							</svg>
						</button>
						<button
							type="button"
							role="radio"
							aria-checked={!aiDiffMode && viewMode === "split"}
							aria-label="Side-by-Side View"
							title="Side-by-Side Paper View (A | B)"
							className={`gp-seg-group__item gp-seg-icon-btn ${!aiDiffMode && viewMode === "split" ? "is-active" : ""}`.trim()}
							onClick={() => {
								setAiDiffMode(false);
								setViewMode("split");
							}}
						>
							<svg width="34" height="18" viewBox="0 0 34 18" aria-hidden="true">
								<rect x="1" y="1" width="16" height="16" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
								<rect x="17" y="1" width="16" height="16" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
								<text x="9" y="12.5" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="currentColor">
									A
								</text>
								<text x="25" y="12.5" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="currentColor">
									B
								</text>
							</svg>
						</button>
						<button
							type="button"
							role="radio"
							aria-checked={aiDiffMode}
							aria-label="AI Diff View"
							title={aiGroups.length === 0 ? "Run AI Grouping first to compare (A | AI)" : `AI Diff View (${aiGroups.length})`}
							disabled={aiGroups.length === 0}
							className={`gp-seg-group__item gp-seg-icon-btn ${aiDiffMode ? "is-active" : ""}`.trim()}
							onClick={() => setAiDiffMode(true)}
						>
							<svg width="36" height="18" viewBox="0 0 36 18" aria-hidden="true">
								<rect x="1" y="1" width="15" height="16" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
								<rect x="16" y="1" width="19" height="16" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
								<text x="8.5" y="12.5" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="currentColor">
									A
								</text>
								<text x="25.5" y="12.5" textAnchor="middle" fontSize="9" fontWeight="700" fill="currentColor">
									AI
								</text>
							</svg>
							{aiGroups.length > 0 && <span>({aiGroups.length})</span>}
						</button>
					</div>
				}
				stats={[
					{ label: "Papers", value: activeOverview?.papersCount ?? papers.length },
					{ label: "Questions", value: totalQ },
					{ label: "Groups", value: concepts.length },
					{ label: "Grouped", value: `${groupedCount} (${pct}%)` },
					{ label: "Unmapped", value: unmappedCount }
				]}
				badgeText={hasConcepts ? "concepts.json Ready" : "Not Initialized"}
				badgeTone={hasConcepts ? "ready" : "pending"}
				progressPct={pct}
			/>

			{/* Dedicated AI Grouping Section (3 Structured Sub-Sections) */}
			<section className="gp-ed-panel gp-ai-section" aria-label="AI Question Grouping">
				{/* Sub-Section 1: Setup & Run Controls */}
				<div className="gp-ai-sub">
					<div className="gp-row gp-ed-stats-row">
						<div className="gp-row gp-ed-actions-group">
							<strong>1. AI Setup &amp; Run:</strong>
							<div className="gp-seg-group" role="radiogroup" aria-label="AI Grouping Scope">
								<button
									type="button"
									role="radio"
									aria-checked={aiScope === "unmapped"}
									className={`gp-seg-group__item ${aiScope === "unmapped" ? "is-active" : ""}`.trim()}
									disabled={aiLoading}
									onClick={() => setAiScope("unmapped")}
								>
									Unmapped ({unmappedItems.length})
								</button>
								<button
									type="button"
									role="radio"
									aria-checked={aiScope === "missing_unit"}
									className={`gp-seg-group__item ${aiScope === "missing_unit" ? "is-active" : ""}`.trim()}
									disabled={aiLoading}
									onClick={() => setAiScope("missing_unit")}
								>
									Missing Unit ({missingUnitItems.length})
								</button>
								<button
									type="button"
									role="radio"
									aria-checked={aiScope === "paper"}
									className={`gp-seg-group__item ${aiScope === "paper" ? "is-active" : ""}`.trim()}
									disabled={aiLoading}
									onClick={() => setAiScope("paper")}
								>
									Paper A
								</button>
								<button
									type="button"
									role="radio"
									aria-checked={aiScope === "all"}
									className={`gp-seg-group__item ${aiScope === "all" ? "is-active" : ""}`.trim()}
									disabled={aiLoading}
									onClick={() => setAiScope("all")}
								>
									All ({totalQ})
								</button>
							</div>
							<select
								className="gp-input gp-ed-select-sm"
								aria-label="Gemini Model"
								value={aiModel}
								disabled={aiLoading}
								onChange={(e) => setAiModel(e.target.value)}
							>
								<option value="">Model: Default (.env)</option>
								<option value="gemini-2.5-flash">gemini-2.5-flash</option>
								<option value="gemini-2.5-flash-lite">gemini-2.5-flash-lite</option>
								<option value="gemini-2.5-pro">gemini-2.5-pro</option>
							</select>
							<label className="gp-row gp-ed-select-label" title="Automatically retry on 503/429 or malformed JSON">
								<input
									type="checkbox"
									checked={aiAutoRetry}
									disabled={aiLoading}
									onChange={(e) => setAiAutoRetry(e.target.checked)}
								/>
								Auto-Retry
							</label>
							<Button size="sm" variant="secondary" onClick={() => setAiPromptOpen((v) => !v)}>
								{aiPromptOpen ? "Hide Prompt ▴" : "Prompt ▾"}
							</Button>
						</div>

						<div className="gp-row gp-ed-actions-group">
							<Button
								size="sm"
								variant="primary"
								disabled={aiLoading || totalQ === 0}
								onClick={() => handleRunAiGrouping("restart")}
							>
								{aiJob ? "Full Restart (0)" : "✨ Run AI Grouping"}
							</Button>
							<Button
								size="sm"
								variant="secondary"
								disabled={aiLoading || !(aiJob?.batches.some((b) => b.status === "pending" || b.status === "error"))}
								onClick={() => handleRunAiGrouping("resume")}
							>
								Resume Remaining
							</Button>
							<Button size="sm" variant="secondary" disabled={!aiLoading} onClick={handleStopAiGrouping}>
								Stop {aiLoading ? `(${aiJob?.currentBatch ?? 0}/${aiJob?.totalBatches ?? "?"})` : ""}
							</Button>
						</div>
					</div>

					{aiPromptOpen && (
						<div className="gp-stack-sm">
							<div className="gp-row gp-ed-actions-bar">
								<span className="gp-ed-muted-sm">
									<strong>AI Prompt Instruction</strong> (sent to Gemini with your Units, known groups &amp; questions):
								</span>
								<Button size="sm" variant="secondary" onClick={() => setAiPromptText(DEFAULT_AI_PROMPT)}>
									Reset Default
								</Button>
							</div>
							<textarea
								className="gp-input gp-ai-prompt-box"
								value={aiPromptText}
								onChange={(e) => setAiPromptText(e.target.value)}
								aria-label="AI Grouping Prompt"
							/>
						</div>
					)}
				</div>

				{/* Sub-Section 2: Batch Status & Result Actions */}
				<div className="gp-ai-sub">
					<div className="gp-row gp-ed-stats-row">
						<div className="gp-ai-batch-pills">
							<strong className="gp-ed-muted-sm">2. Batches &amp; Results:</strong>
							{!aiJob || aiJob.batches.length === 0 ? (
								<span className="gp-ed-muted-sm">No run yet</span>
							) : (
								aiJob.batches.map((b) => {
									const cls =
										b.status === "done"
											? "gp-ai-batch-pill--done"
											: b.status === "error"
												? "gp-ai-batch-pill--error"
												: b.status === "running"
													? "gp-ai-batch-pill--running"
													: "";
									const icon =
										b.status === "done" ? "✓" : b.status === "error" ? "✕" : b.status === "running" ? "⏳" : "○";
									return (
										<button
											key={b.batchNum}
											type="button"
											disabled={aiLoading}
											className={`gp-ai-batch-pill ${cls}`.trim()}
											title={
												b.error
													? `Batch ${b.batchNum} failed: ${b.error} — click to retry`
													: `Batch ${b.batchNum} (${b.count} Qs) — click to re-run this batch`
											}
											onClick={() => handleRunAiGrouping("single_batch", b.batchNum)}
										>
											B{b.batchNum} {icon}
										</button>
									);
								})
							)}
						</div>

						<div className="gp-row gp-ed-actions-group">
							<span className="gp-ed-badge gp-ai-badge--new">🟢 {aiStats?.newSafe ?? 0} New Safe</span>
							<span className="gp-ed-badge gp-ai-badge--conflict">🟡 {aiStats?.conflicts ?? 0} Conflicts</span>
							<span className="gp-ed-badge gp-ai-badge--same">⚪ {aiStats?.same ?? 0} Same</span>
							<Button
								size="sm"
								variant="primary"
								disabled={aiSaving || aiLoading || !(aiStats && aiStats.newSafe > 0)}
								onClick={handleAcceptAllSafeAi}
							>
								{aiSaving ? "Saving..." : `Accept All Safe (${aiStats?.newSafe ?? 0})`}
							</Button>
							<Button
								size="sm"
								variant="secondary"
								disabled={aiLoading || aiGroups.length === 0}
								onClick={() => {
									setAiGroups([]);
									setAiStats(null);
									setAiAudit(null);
									setAiDiffMode(false);
								}}
							>
								Discard AI
							</Button>
							<Button
								size="sm"
								variant="secondary"
								disabled={aiLoading || !aiJob}
								onClick={handleClearAiCache}
							>
								Clear Cache
							</Button>
						</div>
					</div>
				</div>

				{/* Sub-Section 3: Collapsible Execution Logs & Sent Payload */}
				<div className="gp-ai-sub">
					<div className="gp-row gp-ed-actions-bar">
						<div className="gp-row gp-ed-actions-group">
							<strong className="gp-ed-muted-sm">3. Execution Logs:</strong>
							<span className="gp-ed-muted-sm">
								Status: {(aiJob?.status ?? "idle").toUpperCase()} · Batch {aiJob?.currentBatch ?? 0}/
								{aiJob?.totalBatches ?? 0} · {aiJob?.processedQuestions ?? 0}/{aiJob?.totalQuestions ?? 0} Qs
							</span>
						</div>
						<div className="gp-row gp-ed-actions-group">
							<div className="gp-seg-group" role="radiogroup" aria-label="Filter AI Logs">
								{(["all", "info", "warn", "error"] as const).map((lvl) => (
									<button
										key={lvl}
										type="button"
										role="radio"
										aria-checked={aiLogFilter === lvl}
										className={`gp-seg-group__item ${aiLogFilter === lvl ? "is-active" : ""}`.trim()}
										onClick={() => setAiLogFilter(lvl)}
									>
										{lvl.toUpperCase()}
									</button>
								))}
							</div>
							<Button
								size="sm"
								variant="secondary"
								disabled={!aiJob || aiJob.logs.length === 0}
								onClick={() => {
									const lines = (aiJob?.logs ?? [])
										.filter((l) => aiLogFilter === "all" || l.level === aiLogFilter)
										.map((l) => `[${l.ts}] [${l.level.toUpperCase()}] ${l.message}`)
										.join("\n");
									void navigator.clipboard?.writeText(lines);
									toast.success("Copied logs to clipboard!");
								}}
							>
								Copy Logs
							</Button>
							<Button
								size="sm"
								variant="secondary"
								disabled={!aiJob?.lastPromptSent}
								onClick={() => setAiPayloadOpen((v) => !v)}
							>
								{aiPayloadOpen ? "Hide Payload ▴" : "Sent Payload ▾"}
							</Button>
							<Button
								size="sm"
								variant="secondary"
								disabled={!aiJob?.lastPromptSent}
								onClick={() => {
									if (aiJob?.lastPromptSent) {
										void navigator.clipboard?.writeText(aiJob.lastPromptSent);
										toast.success("Copied sent payload to clipboard!");
									}
								}}
							>
								Copy Payload
							</Button>
							<Button size="sm" variant="secondary" onClick={() => setAiLogsExpanded((v) => !v)}>
								{aiLogsExpanded ? "Collapse ▴" : `Expand (${aiJob?.logs.length ?? 0}) ▾`}
							</Button>
						</div>
					</div>

					{aiLogsExpanded && (
						<div className="gp-ai-log-box" role="log" aria-label="AI Execution Logs">
							{!aiJob || aiJob.logs.length === 0 ? (
								<div>Ready — click Run AI Grouping to see live batch logs.</div>
							) : (
								aiJob.logs
									.filter((l) => aiLogFilter === "all" || l.level === aiLogFilter)
									.map((l, idx) => (
										<div
											key={idx}
											className={
												l.level === "error"
													? "gp-ai-log-line--error"
													: l.level === "warn"
														? "gp-ai-log-line--warn"
														: undefined
											}
										>
											[{l.ts}] {l.message}
										</div>
									))
							)}
						</div>
					)}

					{aiPayloadOpen && aiJob?.lastPromptSent && (
						<pre className="gp-ai-payload-pre">{aiJob.lastPromptSent}</pre>
					)}
				</div>
			</section>

			{aiDiffMode && aiGroups.length > 0 ? (
				<div className="gp-ai-diff-list">
					<div className="gp-row gp-ed-actions-bar">
						<span className="gp-ed-muted-sm">
							Comparing <strong>Saved concepts.json (Left)</strong> vs <strong>AI Proposed (Right)</strong> — either side can have mistakes; choose <strong>Keep Saved</strong>, <strong>Use AI &amp; Save</strong>, or <strong>Load to Basket</strong>.
						</span>
						<label className="gp-row gp-ed-select-label">
							<input
								type="checkbox"
								checked={aiOnlyChanges}
								onChange={(e) => setAiOnlyChanges(e.target.checked)}
							/>
							Only Changes &amp; Conflicts
						</label>
					</div>

					{aiAudit &&
						(aiAudit.invalidQuestionCodes.length > 0 ||
							aiAudit.duplicateAssignments.length > 0 ||
							aiAudit.skippedQuestionCodes.length > 0 ||
							aiAudit.invalidUnitAssignments.length > 0) && (
							<div className="gp-ai-audit-banner" role="status">
								<strong>AI Validation Audit (No Silent Fallbacks):</strong>
								{aiAudit.invalidUnitAssignments.length > 0 && (
									<div>
										• <strong>{aiAudit.invalidUnitAssignments.length}</strong> group(s) got{" "}
										<code>unitId = null</code> (AI returned unknown/missing unit):{" "}
										{aiAudit.invalidUnitAssignments.map((u) => `${u.conceptId} (${u.rawUnitId ?? "null"})`).join(", ")}
									</div>
								)}
								{aiAudit.skippedQuestionCodes.length > 0 && (
									<div>
										• <strong>{aiAudit.skippedQuestionCodes.length}</strong> question(s) skipped by AI:{" "}
										{aiAudit.skippedQuestionCodes.join(", ")}
									</div>
								)}
								{aiAudit.invalidQuestionCodes.length > 0 && (
									<div>
										• <strong>{aiAudit.invalidQuestionCodes.length}</strong> invalid questionCode(s) dropped:{" "}
										{aiAudit.invalidQuestionCodes.join(", ")}
									</div>
								)}
								{aiAudit.duplicateAssignments.length > 0 && (
									<div>
										• <strong>{aiAudit.duplicateAssignments.length}</strong> duplicate assignment(s) blocked:{" "}
										{aiAudit.duplicateAssignments.join(", ")}
									</div>
								)}
							</div>
						)}

					{aiGroups
						.filter((g) => !aiOnlyChanges || g.groupStatus !== "SAME" || g.unitId === null)
						.map((g) => (
							<section key={g.conceptId} className="gp-ed-panel gp-ai-diff-card">
								<div className="gp-row gp-ed-header-row">
									<div className="gp-row gp-ed-actions-group">
										<strong>{g.title}</strong>
										<span className="gp-ed-muted-sm">({g.conceptId})</span>
										<span
											className={`gp-ed-badge ${
												g.groupStatus === "CONFLICT"
													? "gp-ai-badge--conflict"
													: g.groupStatus === "NEW"
														? "gp-ai-badge--new"
														: "gp-ai-badge--same"
											}`}
										>
											{g.groupStatus}
										</span>
									</div>
									<div className="gp-row gp-ed-actions-group">
										<Button size="sm" variant="secondary" onClick={() => handleLoadAiGroupToBasket(g)}>
											Load to Basket
										</Button>
										<Button size="sm" variant="primary" disabled={aiSaving} onClick={() => handleAcceptAiGroup(g)}>
											Use AI &amp; Save
										</Button>
										<Button
											size="sm"
											variant="secondary"
											onClick={() => setAiGroups((prev) => prev.filter((x) => x.conceptId !== g.conceptId))}
										>
											Keep Saved
										</Button>
									</div>
								</div>

								<div className="gp-ai-diff-grid">
									<div className="gp-ai-col">
										<strong>Saved concepts.json (Current)</strong>
										{g.questions.map((q) => (
											<div key={q.questionCode} className="gp-ai-qrow">
												<div className="gp-row gp-ed-actions-bar">
													<strong>
														{q.session} · Q.{q.qNum}
													</strong>
													<span className="gp-ed-muted-sm">
														{q.existingConceptId
															? `In: ${q.existingConceptTitle ?? q.existingConceptId} (${q.existingConceptId})`
															: "Unmapped"}
													</span>
												</div>
												<QBankQuestionPrompt
													questionText={q.questionText}
													className="gp-paper-qtext gp-basket-qtext"
												/>
											</div>
										))}
									</div>

									<div className="gp-ai-col gp-ai-col--proposed">
										<div className="gp-row gp-ed-actions-bar">
											<strong>AI Proposed</strong>
											{g.tags.length > 0 && <span className="gp-ed-muted-sm">Tags: {g.tags.join(", ")}</span>}
										</div>
										<div className="gp-row gp-ed-actions-bar">
											<input
												className="gp-input gp-ed-select gp-ed-input-grow"
												aria-label="Topic Title"
												placeholder="Topic Title"
												value={g.title}
												onChange={(e) => updateAiGroup(g.conceptId, { title: e.target.value })}
											/>
											<select
												className="gp-input gp-ed-select"
												aria-label="Block and Unit"
												value={g.unitId ?? ""}
												onChange={(e) => {
													const uid = e.target.value || null;
													const uObj = uid ? units[uid] : undefined;
													updateAiGroup(g.conceptId, {
														unitId: uid,
														unitLabel: uObj ? `${uObj.block} · ${uObj.name}` : null
													});
												}}
											>
												<option value="">-- Unit: null (Select Unit) --</option>
												{Object.entries(units).map(([uid, u]) => (
													<option key={uid} value={uid}>
														{u.block} · {u.name}
													</option>
												))}
											</select>
											<select
												className="gp-input gp-ed-select-sm"
												aria-label="Difficulty"
												value={g.difficulty ?? ""}
												onChange={(e) =>
													updateAiGroup(g.conceptId, {
														difficulty: (e.target.value || null) as "EASY" | "MEDIUM" | "HARD" | null
													})
												}
											>
												<option value="">Diff: null</option>
												<option value="EASY">EASY</option>
												<option value="MEDIUM">MEDIUM</option>
												<option value="HARD">HARD</option>
											</select>
										</div>
										{g.questions.map((q) => (
											<div key={q.questionCode} className="gp-ai-qrow">
												<div className="gp-row gp-ed-actions-bar">
													<strong>
														{q.session} · Q.{q.qNum} [{q.matchType}]
													</strong>
													<div className="gp-row gp-ed-actions-group">
														<span
															className={`gp-ed-badge ${
																q.diffStatus === "CONFLICT"
																	? "gp-ai-badge--conflict"
																	: q.diffStatus === "NEW"
																		? "gp-ai-badge--new"
																		: "gp-ai-badge--same"
															}`}
														>
															{q.diffStatus}
														</span>
														{g.questions.length > 1 && (
															<button
																type="button"
																className="gp-qnum-btn gp-qnum-btn--remove"
																title="Remove this question from AI group"
																onClick={() =>
																	updateAiGroup(g.conceptId, {
																		questions: g.questions.filter((x) => x.questionCode !== q.questionCode)
																	})
																}
															>
																−
															</button>
														)}
													</div>
												</div>
												<QBankQuestionPrompt
													questionText={q.questionText}
													className="gp-paper-qtext gp-basket-qtext"
												/>
											</div>
										))}
									</div>
								</div>
							</section>
						))}
				</div>
			) : (
				<div className={viewMode === "split" ? "gp-ed-studio-grid" : "gp-stack-sm"}>
					{renderPaperPane(
						viewMode === "split" ? "Paper A" : "Question Paper",
						leftPaperId,
						setLeftPaperId
					)}
					{viewMode === "split" && renderPaperPane("Paper B", rightPaperId, setRightPaperId)}
				</div>
			)}

			{/* Bottom Floating Basket Panel */}
			{totalBasketActions > 0 && (
				<aside className="gp-basket-dock" aria-label="Grouping Basket">
					<div className="gp-row gp-ed-header-row">
						<div className="gp-row gp-ed-actions-group">
							<strong>Basket:</strong>
							<span className="gp-ed-badge gp-ed-badge--translated">+{basketAdd.length} Added</span>
							{basketUnlink.length > 0 && (
								<span className="gp-ed-badge gp-ed-badge--draft">−{basketUnlink.length} Unlink</span>
							)}
						</div>

						<div className="gp-row gp-ed-actions-group">
							<Button size="sm" variant="secondary" onClick={() => setBasketExpanded((v) => !v)}>
								{basketExpanded ? "Collapse ▾" : "Expand ▴"}
							</Button>
							<Button size="sm" variant="secondary" onClick={clearBasket}>
								Clear
							</Button>
							<Button
								size="sm"
								variant="primary"
								onClick={() => {
									setBasketExpanded(true);
									setConfirmSaveOpen(true);
								}}
							>
								Save Changes
							</Button>
						</div>
					</div>

					{basketExpanded && (
						<>
							{basketAdd.length > 0 && (
								<>
									<div className="gp-row gp-ed-actions-bar">
										<div className="gp-row gp-ed-actions-group">
											<button
												type="button"
												className={`gp-ed-tab gp-ed-tab-sm ${targetMode === "existing" ? "active" : ""}`}
												disabled={concepts.length === 0}
												onClick={() => {
													setTargetMode("existing");
													syncExistingGroupMeta(targetConceptId);
												}}
											>
												Existing Group
											</button>
											<button
												type="button"
												className={`gp-ed-tab gp-ed-tab-sm ${targetMode === "new" ? "active" : ""}`}
												onClick={() => setTargetMode("new")}
											>
												New Group
											</button>
										</div>

										{targetMode === "existing" ? (
											<select
												className="gp-input gp-ed-select"
												value={targetConceptId}
												onChange={(e) => {
													setTargetConceptId(e.target.value);
													syncExistingGroupMeta(e.target.value);
												}}
											>
												{concepts.map((c) => (
													<option key={c.id} value={c.id}>
														{c.title} ({c.variants.length} Qs)
													</option>
												))}
											</select>
										) : (
											<div className="gp-row gp-ed-actions-group">
												<input
													className="gp-input gp-ed-select"
													placeholder="Concept ID (e.g. MCS212_TRUTH_TABLE)"
													value={newConceptId}
													onChange={(e) => setNewConceptId(e.target.value)}
												/>
												<input
													className="gp-input gp-ed-select"
													placeholder="Group Title"
													value={newConceptTitle}
													onChange={(e) => setNewConceptTitle(e.target.value)}
												/>
											</div>
										)}
									</div>

									<div className="gp-row gp-ed-actions-bar">
										<select
											className="gp-input gp-ed-select"
											aria-label="Block and Unit"
											value={groupUnitId}
											onChange={(e) => setGroupUnitId(e.target.value)}
										>
											{Object.keys(units).length === 0 ? (
												<option value="">No Units found in /resources</option>
											) : (
												Object.entries(units).map(([uid, u]) => (
													<option key={uid} value={uid}>
														{u.block} · {u.name}
													</option>
												))
											)}
										</select>

										<select
											className="gp-input gp-ed-select-sm"
											aria-label="Difficulty"
											value={groupDifficulty}
											onChange={(e) => setGroupDifficulty(e.target.value as "EASY" | "MEDIUM" | "HARD")}
										>
											<option value="EASY">EASY</option>
											<option value="MEDIUM">MEDIUM</option>
											<option value="HARD">HARD</option>
										</select>

										<input
											className="gp-input gp-ed-select gp-ed-input-grow"
											placeholder="Tags (comma-separated, e.g. truth-table, logic)"
											value={groupTagsText}
											onChange={(e) => setGroupTagsText(e.target.value)}
										/>
									</div>
								</>
							)}

							<div className="gp-basket-list">
								{basketAdd.map((item) => {
									const hasMedia = Boolean(item.media?.length);
									const isLong = hasMedia || item.questionText.length > 130 || item.questionText.includes("\n");
									const isOpen = expandedItems.has(item.questionCode);
									return (
										<RoughTornQuestionSlip key={item.questionCode} tone="paper">
											<div className="gp-row gp-ed-actions-bar">
												<strong>
													+ {item.session} · Q.{item.qNum}
												</strong>
												<div className="gp-row gp-ed-actions-group">
													{isLong && (
														<button
															type="button"
															className="gp-basket-expand-btn"
															onClick={() => toggleItemExpand(item.questionCode)}
														>
															{isOpen ? "Compact ▴" : hasMedia ? "Expand + Diagram ▾" : "Expand ▾"}
														</button>
													)}
													<select
														className="gp-input gp-ed-select-sm"
														value={item.matchType}
														onChange={(e) =>
															setBasketAdd((prev) =>
																prev.map((a) =>
																	a.questionCode === item.questionCode
																		? { ...a, matchType: e.target.value as "EXACT" | "SIMILAR" | "UNIQUE" }
																		: a
																)
															)
														}
													>
														<option value="EXACT">EXACT</option>
														<option value="SIMILAR">SIMILAR</option>
														<option value="UNIQUE">UNIQUE</option>
													</select>
													<button
														type="button"
														className="gp-qnum-btn gp-qnum-btn--remove"
														title="Remove from basket"
														onClick={() =>
															setBasketAdd((prev) => prev.filter((a) => a.questionCode !== item.questionCode))
														}
													>
														−
													</button>
												</div>
											</div>
											<div className={isLong && !isOpen ? "gp-basket-qbody--clamped" : undefined}>
												<QBankQuestionPrompt
													questionText={item.questionText}
													media={item.media}
													showMedia={isOpen}
													className="gp-paper-qtext gp-basket-qtext"
												/>
											</div>
											{hasMedia && !isOpen && (
												<span className="gp-basket-diag-hint">Diagram attached — click Expand to view</span>
											)}
										</RoughTornQuestionSlip>
									);
								})}

								{basketUnlink.map((u) => {
									const hasMedia = Boolean(u.media?.length);
									const isLong = hasMedia || u.questionText.length > 130 || u.questionText.includes("\n");
									const isOpen = expandedItems.has(u.questionCode);
									return (
										<RoughTornQuestionSlip key={u.questionCode} tone="unlink">
											<div className="gp-row gp-ed-actions-bar">
												<strong>
													− Unlink: {u.session} · Q.{u.qNum} (from {u.conceptId})
												</strong>
												<div className="gp-row gp-ed-actions-group">
													{isLong && (
														<button
															type="button"
															className="gp-basket-expand-btn"
															onClick={() => toggleItemExpand(u.questionCode)}
														>
															{isOpen ? "Compact ▴" : "Expand ▾"}
														</button>
													)}
													<button
														type="button"
														className="gp-ed-tab gp-ed-tab-sm"
														onClick={() =>
															setBasketUnlink((prev) => prev.filter((x) => x.questionCode !== u.questionCode))
														}
													>
														Undo
													</button>
												</div>
											</div>
											<div className={isLong && !isOpen ? "gp-basket-qbody--clamped" : undefined}>
												<QBankQuestionPrompt
													questionText={u.questionText}
													media={u.media}
													showMedia={isOpen}
													className="gp-paper-qtext gp-basket-qtext"
												/>
											</div>
										</RoughTornQuestionSlip>
									);
								})}
							</div>

							{confirmSaveOpen && (
								<div className="gp-basket-confirm gp-row gp-ed-actions-bar">
									<span className="gp-ed-muted-sm">
										<strong>Confirm:</strong> Save +{basketAdd.length} link(s) and −{basketUnlink.length} unlink(s) to{" "}
										<code>concepts.json</code>?
									</span>
									<div className="gp-row gp-ed-actions-group">
										<Button size="sm" variant="secondary" disabled={savingBasket} onClick={() => setConfirmSaveOpen(false)}>
											Discard / Cancel
										</Button>
										<Button size="sm" variant="primary" disabled={savingBasket} onClick={handleConfirmSaveBasket}>
											{savingBasket ? "Saving..." : "Confirm Save"}
										</Button>
									</div>
								</div>
							)}
						</>
					)}
				</aside>
			)}

			{/* Merge / Replace / Cancel Modal when loading an existing group while basket has items */}
			{pendingGroupLoad && (
				<div className="gp-basket-modal-backdrop" role="dialog" aria-modal="true" aria-label="Load Group Options">
					<div className="gp-basket-modal">
						<h3 className="gp-m-0">Basket already has {totalBasketActions} item(s)</h3>
						<p className="gp-muted gp-ed-muted-sm gp-m-0">
							How would you like to handle <strong>{pendingGroupLoad.title}</strong> ({pendingGroupLoad.variants.length} Qs)?
						</p>
						<div className="gp-row gp-ed-actions-group">
							<Button
								size="sm"
								variant="primary"
								onClick={() => {
									loadConceptIntoBasket(pendingGroupLoad, "merge");
									setPendingGroupLoad(null);
								}}
							>
								Merge with Basket
							</Button>
							<Button
								size="sm"
								variant="secondary"
								onClick={() => {
									loadConceptIntoBasket(pendingGroupLoad, "replace");
									setPendingGroupLoad(null);
								}}
							>
								Clear &amp; Load This
							</Button>
							<Button size="sm" variant="secondary" onClick={() => setPendingGroupLoad(null)}>
								Cancel
							</Button>
						</div>
					</div>
				</div>
			)}
		</div>
	);
}
