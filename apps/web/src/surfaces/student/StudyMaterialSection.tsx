import { Link } from "react-router-dom";
import type { LanguageCode, ResourceVariant } from "@gyanpath/shared";

export interface StudyMaterialItem {
	id: string;
	title: string;
	groupName?: string;
	isBlockBundle?: boolean;
	preferredVariant: ResourceVariant | null;
	variants?: Partial<Record<LanguageCode, ResourceVariant>>;
	availableLanguages: LanguageCode[];
}

interface StudyMaterialSectionProps {
	groupedMaterials: Record<string, StudyMaterialItem[]>;
}

const LANGUAGE_ORDER: Record<string, number> = { en: 0, hi: 1, hinglish: 2 };

function splitUnitBadge(title: string, isBlockBundle?: boolean): { unitTag: string; cleanTitle: string; isBlock: boolean } {
	if (isBlockBundle || /^Block[-\s]*\d+/i.test(title)) {
		const blockMatch = title.match(/^(Block[-\s]*\d+)\s*[:\-–]?\s*(.*)$/i);
		return {
			unitTag: "Full Block",
			cleanTitle: blockMatch && blockMatch[2] ? blockMatch[2].trim() : title,
			isBlock: true
		};
	}
	const match = title.match(/^(Unit[-\s]*\d+)\s*[:\-–]?\s*(.*)$/i);
	if (match && match[2]) {
		return {
			unitTag: match[1]!.replace(/-/g, " ").replace(/\s+/g, " "),
			cleanTitle: match[2].trim(),
			isBlock: false
		};
	}
	return { unitTag: "Unit", cleanTitle: title, isBlock: false };
}

function formatBytes(bytes?: number | null): string {
	if (typeof bytes !== "number" || bytes <= 0) return "—";
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function buildViewerHref(
	filePath: string,
	unitTag: string,
	cleanTitle: string,
	variantPaths: Partial<Record<LanguageCode, string>>
): string {
	const params = new URLSearchParams({
		src: filePath,
		title: `${unitTag}: ${cleanTitle}`
	});
	if (Object.keys(variantPaths).length > 1) {
		params.set("variants", JSON.stringify(variantPaths));
	}
	return `/pdf-viewer?${params.toString()}`;
}

function getOrderedLanguages(item: StudyMaterialItem): LanguageCode[] {
	const set = new Set<LanguageCode>(item.availableLanguages);
	if (item.variants) {
		for (const lang of Object.keys(item.variants) as LanguageCode[]) {
			if (item.variants[lang]) set.add(lang);
		}
	}
	if (set.size === 0 && item.preferredVariant) {
		set.add(item.preferredVariant.language);
	}
	return Array.from(set).sort((a, b) => (LANGUAGE_ORDER[a] ?? 99) - (LANGUAGE_ORDER[b] ?? 99));
}

function getVariantPaths(item: StudyMaterialItem): Partial<Record<LanguageCode, string>> {
	const paths: Partial<Record<LanguageCode, string>> = {};
	if (item.variants) {
		for (const [lang, v] of Object.entries(item.variants)) {
			if (v?.path) paths[lang as LanguageCode] = v.path;
		}
	}
	if (item.preferredVariant && !paths[item.preferredVariant.language]) {
		paths[item.preferredVariant.language] = item.preferredVariant.path;
	}
	return paths;
}

export function StudyMaterialSection({ groupedMaterials }: StudyMaterialSectionProps) {
	return (
		<div className="gp-stack">
			{Object.entries(groupedMaterials).map(([groupName, items]) => (
				<section key={groupName} className="gp-material-block">
					<div className="gp-material-block__head">
						<h3>{groupName}</h3>
						<span className="gp-material-block__count">
							{items.filter((i) => !i.isBlockBundle && !/^Block[-\s]*\d+/i.test(i.title)).length} Units
						</span>
					</div>

					<div className="gp-material-grid">
						{items.map((item) => {
							const { unitTag, cleanTitle, isBlock } = splitUnitBadge(item.title, item.isBlockBundle);
							const variant = item.preferredVariant;
							const languages = getOrderedLanguages(item);
							const variantPaths = getVariantPaths(item);
							const viewerHref = variant
								? buildViewerHref(variant.path, unitTag, cleanTitle, variantPaths)
								: null;
							const pagesText =
								typeof variant?.pageCount === "number" && variant.pageCount > 0
									? `${variant.pageCount} Pages`
									: "—";
							const sizeText = formatBytes(variant?.sizeBytes);

							const cardInner = (
								<>
									<div className="gp-unit-card__top">
										<span className={`gp-unit-card__tag ${isBlock ? "is-block" : ""}`.trim()}>{unitTag}</span>
										<div className="gp-unit-card__langs" aria-label="Available languages">
											{(languages.length > 0 ? languages : (["en"] as LanguageCode[])).map((langCode) => (
												<span key={langCode} className="gp-unit-card__lang">
													{langCode.toUpperCase()}
												</span>
											))}
										</div>
									</div>
									<h4 className="gp-unit-card__title">{cleanTitle}</h4>
									<div className="gp-unit-card__foot">
										<span className="gp-unit-card__meta">
											{pagesText} • {sizeText}
										</span>
										<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
											<path d="M9 18l6-6-6-6" />
										</svg>
									</div>
								</>
							);

							const cardClass = `gp-unit-card ${isBlock ? "is-block-card" : ""}`.trim();

							return viewerHref ? (
								<Link key={item.id} to={viewerHref} className={cardClass}>
									{cardInner}
								</Link>
							) : (
								<div key={item.id} className={`${cardClass} is-disabled`}>
									{cardInner}
								</div>
							);
						})}
					</div>
				</section>
			))}
		</div>
	);
}
