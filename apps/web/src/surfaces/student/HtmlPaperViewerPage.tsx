import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { studyDataService, type HtmlPaperItem } from "../../core/study-data.service.js";
import { useHtmlPaperDoc } from "../../core/useHtmlPaperDoc.js";

export function HtmlPaperViewerPage() {
	const navigate = useNavigate();
	const [params] = useSearchParams();
	const src = params.get("src") || "";
	const subjectId = params.get("subjectId") || "";
	const subjectCode = params.get("subject") || "";
	const frameRef = useRef<HTMLIFrameElement | null>(null);
	const [sections, setSections] = useState<HtmlPaperItem["sections"]>([]);
	const [activeSectionId, setActiveSectionId] = useState<string>("");
	const [subjectTitle, setSubjectTitle] = useState<string>("");
	const { htmlDoc, loading, error } = useHtmlPaperDoc(src);

	useEffect(() => {
		if (!subjectId) return;
		void studyDataService.getSubjectResources(subjectId, "en").then((res) => {
			setSubjectTitle(res.subject.title || "");
		}).catch(() => {});
	}, [subjectId]);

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
					<button type="button" className="gp-pdf-back-btn" onClick={handleBack} aria-label="Go back" title="Back" />
				</header>
				<div style={{ padding: "1.5rem" }}>No HTML paper specified.</div>
			</div>
		);
	}

	return (
		<div className="gp-pdf-fullscreen">
			<header className="gp-pdf-topbar gp-html-viewer-bar">
				<div className="gp-pdf-topbar__left">
					<button type="button" className="gp-pdf-back-btn" onClick={handleBack} aria-label="Go back" title="Back" />
					{subjectCode && <span className="gp-badge gp-badge--primary">{subjectCode}</span>}
					{subjectTitle && <span className="gp-pdf-topbar__title">{subjectTitle}</span>}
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

			{loading ? (
				<div style={{ padding: "1.5rem" }}>Loading HTML paper...</div>
			) : error ? (
				<div style={{ padding: "1.5rem" }}>{error}</div>
			) : (
				<iframe
					ref={frameRef}
					className="gp-html-frame-full"
					srcDoc={htmlDoc}
					title={subjectCode ? `${subjectCode} HTML Question Paper` : "HTML Question Paper"}
				/>
			)}
		</div>
	);
}
