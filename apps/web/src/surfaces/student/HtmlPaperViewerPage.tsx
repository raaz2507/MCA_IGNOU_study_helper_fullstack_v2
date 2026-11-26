import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { studyDataService, type HtmlPaperItem } from "../../core/study-data.service.js";

export function HtmlPaperViewerPage() {
	const navigate = useNavigate();
	const [params] = useSearchParams();
	const src = params.get("src") || "";
	const subjectId = params.get("subjectId") || "";
	const subjectCode = params.get("subject") || "";
	const frameRef = useRef<HTMLIFrameElement | null>(null);
	const [sections, setSections] = useState<HtmlPaperItem["sections"]>([]);
	const [activeSectionId, setActiveSectionId] = useState<string>("");

	useEffect(() => {
		if (!subjectId || !src) return;
		void studyDataService.getSubjectHtmlPapers(subjectId).then((list) => {
			const match = list.find((item) => item.path === src) ?? list[0];
			const listSections = match?.sections ?? [];
			setSections(listSections);
			setActiveSectionId(listSections[0]?.id ?? "");
		});
	}, [subjectId, src]);

	function handleBack() {
		if (window.history.length > 1) {
			navigate(-1);
		} else {
			navigate("/resources");
		}
	}

	function scrollToSection(sectionId: string) {
		setActiveSectionId(sectionId);
		const iframe = frameRef.current;
		const el = iframe?.contentDocument?.getElementById(sectionId);
		if (el) {
			el.scrollIntoView({ behavior: "smooth", block: "start" });
			return;
		}
		iframe?.contentWindow?.postMessage({ type: "gyanpath-scroll-section", sectionId }, "*");
	}

	if (!src) {
		return (
			<div className="gp-pdf-fullscreen">
				<header className="gp-pdf-topbar">
					<button type="button" className="gp-btn" onClick={handleBack}>← Back</button>
				</header>
				<div style={{ padding: "1.5rem" }}>No HTML paper specified.</div>
			</div>
		);
	}

	const baseUrl = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/+$/, "");
	const streamUrl = `${baseUrl}/api/catalog/html-paper?src=${encodeURIComponent(src)}`;

	return (
		<div className="gp-pdf-fullscreen">
			<header className="gp-pdf-topbar gp-html-viewer-bar">
				<div className="gp-row">
					<button type="button" className="gp-btn" onClick={handleBack}>
						← Back
					</button>
					{subjectCode && <span className="gp-badge gp-badge--primary">{subjectCode}</span>}
				</div>

				{sections.length > 0 && (
					<div className="gp-seg-group" role="group" aria-label="Jump to exam year">
						{sections.map((sec) => (
							<button
								key={sec.id}
								type="button"
								className={`gp-seg-group__item ${activeSectionId === sec.id ? "is-active" : ""}`.trim()}
								onClick={() => scrollToSection(sec.id)}
							>
								{sec.label}
							</button>
						))}
					</div>
				)}
			</header>

			<iframe
				ref={frameRef}
				className="gp-html-frame-full"
				src={streamUrl}
				title={subjectCode ? `${subjectCode} HTML Question Paper` : "HTML Question Paper"}
			/>
		</div>
	);
}
