import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import type { LanguageCode } from "@gyanpath/shared";
import { Card } from "@gyanpath/shared/ui";
import { PdfCanvasViewer } from "../../components/PdfCanvasViewer.js";
import { LANGUAGE_LABELS, PdfViewerHeader } from "../../components/PdfViewerHeader.js";

const LANGUAGE_ORDER: Record<string, number> = { en: 0, hi: 1, hinglish: 2 };

function parsePdfMetaFromSrc(src: string): { fileTitle: string; subjectCode: string | null } {
	const cleaned = decodeURIComponent(src);
	const rawName = cleaned.split("/").pop() || "Study Document";
	const fileTitle = rawName.replace(/\.pdf$/i, "").replace(/[-_]+/g, " ").trim();
	const subMatch = cleaned.match(/\b([A-Z]{2,5})[-_](\d{2,4})\b/i);
	const subjectCode = subMatch ? `${subMatch[1]!.toUpperCase()}-${subMatch[2]}` : null;
	return { fileTitle, subjectCode };
}

function parseVariantsParam(raw: string | null): Partial<Record<LanguageCode, string>> {
	if (!raw) return {};
	try {
		const parsed = JSON.parse(raw) as Record<string, unknown>;
		const result: Partial<Record<LanguageCode, string>> = {};
		for (const [k, v] of Object.entries(parsed)) {
			if (typeof v === "string" && v.trim()) {
				result[k as LanguageCode] = v;
			}
		}
		return result;
	} catch {
		return {};
	}
}

export function PdfViewerPage() {
	const navigate = useNavigate();
	const [params, setSearchParams] = useSearchParams();
	const src = params.get("src") || "";

	const variantsMap = useMemo(() => parseVariantsParam(params.get("variants")), [params]);
	const availableLangs = useMemo(() => {
		const langs = Object.keys(variantsMap) as LanguageCode[];
		return langs.sort((a, b) => (LANGUAGE_ORDER[a] ?? 99) - (LANGUAGE_ORDER[b] ?? 99));
	}, [variantsMap]);

	const activeLang = useMemo<LanguageCode>(() => {
		for (const [lang, path] of Object.entries(variantsMap)) {
			if (path === src) return lang as LanguageCode;
		}
		return availableLangs[0] ?? "en";
	}, [variantsMap, src, availableLangs]);

	const [isCompare, setIsCompare] = useState(false);
	const [leftLang, setLeftLang] = useState<LanguageCode>(activeLang);
	const [rightLang, setRightLang] = useState<LanguageCode>(() => {
		return availableLangs.find((l) => l !== activeLang) ?? activeLang;
	});
	const [syncScroll, setSyncScroll] = useState(true);

	const leftPaneRef = useRef<HTMLDivElement | null>(null);
	const rightPaneRef = useRef<HTMLDivElement | null>(null);
	const syncingFromRef = useRef<"left" | "right" | null>(null);

	useEffect(() => {
		setLeftLang(activeLang);
		setRightLang((prev) => {
			if (prev !== activeLang && variantsMap[prev]) return prev;
			return availableLangs.find((l) => l !== activeLang) ?? activeLang;
		});
	}, [activeLang, availableLangs, variantsMap]);

	function handleBack() {
		if (window.history.length > 1) {
			navigate(-1);
		} else {
			navigate("/resources");
		}
	}

	function handleSingleLangChange(nextLang: LanguageCode) {
		const nextPath = variantsMap[nextLang];
		if (!nextPath) return;
		const next = new URLSearchParams(params);
		next.set("src", nextPath);
		setSearchParams(next, { replace: true });
	}

	function handleSyncedScroll(e: React.UIEvent<HTMLDivElement>) {
		if (!syncScroll || !isCompare) return;
		const leftEl = leftPaneRef.current;
		const rightEl = rightPaneRef.current;
		if (!leftEl || !rightEl) return;

		const source = e.currentTarget;
		const side: "left" | "right" = source === leftEl ? "left" : "right";
		if (syncingFromRef.current && syncingFromRef.current !== side) return;

		const target = side === "left" ? rightEl : leftEl;
		const maxSource = source.scrollHeight - source.clientHeight;
		const maxTarget = target.scrollHeight - target.clientHeight;
		if (maxSource <= 0 || maxTarget <= 0) return;

		syncingFromRef.current = side;
		target.scrollTop = (source.scrollTop / maxSource) * maxTarget;
		requestAnimationFrame(() => {
			syncingFromRef.current = null;
		});
	}

	if (!src) {
		return (
			<Card title="PDF Reader">
				<div className="gp-stack">
					<p className="gp-muted" style={{ margin: 0 }}>No PDF source specified.</p>
					<div>
						<button type="button" className="gp-btn" onClick={handleBack}>← Back</button>
					</div>
				</div>
			</Card>
		);
	}

	const parsed = parsePdfMetaFromSrc(src);
	const displayTitle = params.get("title") || parsed.fileTitle;
	const subjectBadge = params.get("subject") || parsed.subjectCode;

	const baseUrl = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/+$/, "");
	const makeStreamUrl = (path: string) => `${baseUrl}/api/pdf/stream?src=${encodeURIComponent(path)}`;
	const leftSrc = makeStreamUrl(variantsMap[leftLang] ?? src);
	const rightSrc = makeStreamUrl(variantsMap[rightLang] ?? src);

	return (
		<div className="gp-pdf-fullscreen">
			<PdfViewerHeader
				displayTitle={displayTitle}
				subjectBadge={subjectBadge}
				availableLangs={availableLangs}
				activeLang={activeLang}
				isCompare={isCompare}
				leftLang={leftLang}
				rightLang={rightLang}
				syncScroll={syncScroll}
				onBack={handleBack}
				onSingleLangChange={handleSingleLangChange}
				onToggleCompare={setIsCompare}
				onLeftLangChange={setLeftLang}
				onRightLangChange={setRightLang}
				onToggleSyncScroll={setSyncScroll}
			/>

			{!isCompare ? (
				<PdfCanvasViewer src={makeStreamUrl(src)} title={displayTitle} />
			) : (
				<div className="gp-pdf-compare-grid">
					<div className="gp-pdf-compare-pane">
						<div className="gp-pdf-compare-pane__head">
							<span>{LANGUAGE_LABELS[leftLang] ?? leftLang.toUpperCase()}</span>
						</div>
						<PdfCanvasViewer
							src={leftSrc}
							title={`${displayTitle} (${leftLang.toUpperCase()})`}
							paneRef={leftPaneRef}
							onScroll={handleSyncedScroll}
						/>
					</div>
					<div className="gp-pdf-compare-pane">
						<div className="gp-pdf-compare-pane__head">
							<span>{LANGUAGE_LABELS[rightLang] ?? rightLang.toUpperCase()}</span>
						</div>
						<PdfCanvasViewer
							src={rightSrc}
							title={`${displayTitle} (${rightLang.toUpperCase()})`}
							paneRef={rightPaneRef}
							onScroll={handleSyncedScroll}
						/>
					</div>
				</div>
			)}
		</div>
	);
}
