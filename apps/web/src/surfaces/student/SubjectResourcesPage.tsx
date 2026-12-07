import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Badge, Card } from "@gyanpath/shared/ui";
import { studyDataService, type HtmlPaperItem, type LectureItem, type SubjectResourcesData } from "../../core/study-data.service.js";
import { useHtmlPaperDoc } from "../../core/useHtmlPaperDoc.js";
import { PdfResourceCard } from "./PdfResourceCard.js";
import { StudyMaterialSection } from "./StudyMaterialSection.js";
import { VideoLectureWorkspace } from "../../components/VideoLecturePlayer.js";

type SubjectTab = "materials" | "papers-pdf" | "papers-html" | "lectures";

function resolveInitialTab(tabParam: string | null, modeParam: string | null): SubjectTab {
	if (tabParam === "papers-html" || (tabParam === "papers" && modeParam === "html")) return "papers-html";
	if (tabParam === "papers-pdf" || tabParam === "papers") return "papers-pdf";
	if (tabParam === "lectures") return "lectures";
	return "materials";
}

export function SubjectResourcesPage() {
	const { t } = useTranslation();
	const { subjectId } = useParams<{ subjectId: string }>();
	const [searchParams, setSearchParams] = useSearchParams();
	const [data, setData] = useState<SubjectResourcesData | null>(null);
	const [lectures, setLectures] = useState<LectureItem[]>([]);
	const [htmlPapers, setHtmlPapers] = useState<HtmlPaperItem[]>([]);
	const [selectedHtmlPath, setSelectedHtmlPath] = useState<string>("");
	const [selectedSectionId, setSelectedSectionId] = useState<string>("");
	const [htmlFrameHeight, setHtmlFrameHeight] = useState<number>(840);
	const htmlFrameRef = useRef<HTMLIFrameElement | null>(null);
	const { htmlDoc, loading: htmlLoading, error: htmlError } = useHtmlPaperDoc(selectedHtmlPath);
	const [activeTab, setActiveTab] = useState<SubjectTab>(() =>
		resolveInitialTab(searchParams.get("tab"), searchParams.get("mode"))
	);

	function selectTab(tab: SubjectTab) {
		setActiveTab(tab);
		setSearchParams({ tab });
	}

	useEffect(() => {
		if (!subjectId) return;
		studyDataService.getSubjectResources(subjectId, "en").then(setData).catch(() => setData(null));
		studyDataService.getLectures(subjectId).then(setLectures).catch(() => setLectures([]));
		studyDataService.getSubjectHtmlPapers(subjectId).then((list) => {
			setHtmlPapers(list);
			setSelectedHtmlPath(list[0]?.path ?? "");
			setSelectedSectionId(list[0]?.sections[0]?.id ?? "");
		});
	}, [subjectId]);

	if (!data) return <Card title={t("subjectPage.loadingTitle")}>{t("subjectPage.loadingBody")}</Card>;

	const groupedMaterials = data.materials.reduce<Record<string, typeof data.materials>>((acc, item) => {
		const key = item.groupName || "Study Material";
		(acc[key] ??= []).push(item);
		return acc;
	}, {});

	return (
		<>
			<div className="gp-subject-sticky-bar">
				<nav className="gp-breadcrumb" aria-label="Breadcrumb">
					<Link to="/resources" className="gp-breadcrumb__link">
						{t("nav.resources")}
					</Link>
					<span className="gp-breadcrumb__sep" aria-hidden="true">/</span>
					<span className="gp-badge gp-badge--primary">{data.subject.code}</span>
					<span className="gp-breadcrumb__current">{data.subject.title}</span>
				</nav>

				<div className="gp-seg-group gp-seg-group--full" role="tablist" aria-label="Subject resource sections">
					<button
						type="button"
						role="tab"
						aria-selected={activeTab === "materials"}
						className={`gp-seg-group__item ${activeTab === "materials" ? "is-active" : ""}`.trim()}
						onClick={() => selectTab("materials")}
					>
						📚 {t("subjectPage.tabMaterials", { count: data.materials.length })}
					</button>
					<button
						type="button"
						role="tab"
						aria-selected={activeTab === "papers-pdf"}
						className={`gp-seg-group__item ${activeTab === "papers-pdf" ? "is-active" : ""}`.trim()}
						onClick={() => selectTab("papers-pdf")}
					>
						📄 {t("subjectPage.tabPapersPdf", { count: data.papers.length })}
					</button>
					<button
						type="button"
						role="tab"
						aria-selected={activeTab === "papers-html"}
						className={`gp-seg-group__item ${activeTab === "papers-html" ? "is-active" : ""}`.trim()}
						onClick={() => selectTab("papers-html")}
					>
						🌐 {t("subjectPage.tabPapersHtml", { count: htmlPapers.length })}
					</button>
					<button
						type="button"
						role="tab"
						aria-selected={activeTab === "lectures"}
						className={`gp-seg-group__item ${activeTab === "lectures" ? "is-active" : ""}`.trim()}
						onClick={() => selectTab("lectures")}
					>
						▶ {t("subjectPage.tabLectures", { count: lectures.length })}
					</button>

					<Link to={`/question-bank?subjectId=${data.subject.id}`} className="gp-btn gp-btn--primary gp-seg-group__cta">
						🧠 {t("subjectPage.questionBank")}
					</Link>
				</div>
			</div>

			{activeTab === "materials" && <StudyMaterialSection groupedMaterials={groupedMaterials} />}

			{activeTab === "papers-pdf" && (
				<div className="gp-pdf-grid">
					{data.papers.map((p) => (
						<PdfResourceCard
							key={p.id}
							session={p.session}
							availableLanguages={p.availableLanguages}
							variant={p.preferredVariant}
						/>
					))}
				</div>
			)}

			{activeTab === "papers-html" && (
				htmlPapers.length === 0 ? (
					<Card title="Exam Papers HTML">
						<p className="gp-muted">
							No assembled HTML question paper available for {data.subject.code} yet.
						</p>
					</Card>
				) : (
					(() => {
						const activeHtml = htmlPapers.find((hp) => hp.path === selectedHtmlPath) ?? htmlPapers[0]!;
						const sections = activeHtml.sections ?? [];

						function syncFrameHeight() {
							const doc = htmlFrameRef.current?.contentDocument;
							if (!doc) return;
							const h = Math.max(doc.documentElement.scrollHeight, doc.body?.scrollHeight ?? 0, 820);
							setHtmlFrameHeight(h + 24);
						}

						function scrollToSection(sectionId: string) {
							setSelectedSectionId(sectionId);
							const iframe = htmlFrameRef.current;
							const docEl = iframe?.contentDocument?.getElementById(sectionId);
							if (iframe && docEl) {
								const elTop = docEl.getBoundingClientRect().top;
								const pageY = window.scrollY + iframe.getBoundingClientRect().top + elTop - 72;
								window.scrollTo({ top: Math.max(0, pageY), behavior: "smooth" });
								return;
							}
							iframe?.contentWindow?.postMessage(
								{ type: "gyanpath-scroll-section", sectionId },
								"*"
							);
						}

						return (
							<div className="gp-html-viewer">
								{htmlPapers.length > 1 && (
									<div className="gp-seg-group" role="group" aria-label="Select HTML paper set">
										<span className="gp-seg-group__label">Paper Set</span>
										{htmlPapers.map((hp) => (
											<button
												key={hp.id}
												type="button"
												className={`gp-seg-group__item ${selectedHtmlPath === hp.path ? "is-active" : ""}`.trim()}
												onClick={() => {
													setSelectedHtmlPath(hp.path);
													setSelectedSectionId(hp.sections[0]?.id ?? "");
												}}
											>
												{hp.title}
											</button>
										))}
									</div>
								)}
								<nav className="gp-html-floating-nav" aria-label="Paper navigation and fullscreen">
									{sections.length > 0 && (
										<div className="gp-seg-group" role="group" aria-label="Exam year navigation">
											{sections.map((sec) => (
												<button
													key={sec.id}
													type="button"
													className={`gp-seg-group__item ${selectedSectionId === sec.id ? "is-active" : ""}`.trim()}
													onClick={() => scrollToSection(sec.id)}
												>
													{sec.label}
												</button>
											))}
										</div>
									)}
									<Link
										to={`/html-viewer?src=${encodeURIComponent(activeHtml.path)}&subjectId=${encodeURIComponent(data.subject.id)}&subject=${encodeURIComponent(data.subject.code)}`}
										className="gp-btn gp-html-fs-btn"
									>
										⛶ {t("subjectPage.fullscreen")}
									</Link>
								</nav>
								{htmlLoading ? (
									<Card title={t("subjectPage.loadingHtml")}>{t("subjectPage.fetchingHtml")}</Card>
								) : htmlError ? (
									<Card title={t("subjectPage.errorHtml")}>{htmlError}</Card>
								) : (
									<iframe
										ref={htmlFrameRef}
										className="gp-html-paper-frame"
										style={{ height: `${htmlFrameHeight}px` }}
										srcDoc={htmlDoc}
										title={`${data.subject.code} Assembled HTML Question Paper`}
										onLoad={syncFrameHeight}
									/>
								)}
							</div>
						);
					})()
				)
			)}

			{activeTab === "lectures" && (
				<VideoLectureWorkspace lectures={lectures} onLecturesChange={setLectures} />
			)}
		</>
	);
}
