import { Link } from "react-router-dom";
import type { LanguageCode, ResourceVariant } from "@gyanpath/shared";

export interface StudyMaterialItem {
	id: string;
	title: string;
	groupName?: string;
	preferredVariant: ResourceVariant | null;
	availableLanguages: LanguageCode[];
}

interface StudyMaterialSectionProps {
	groupedMaterials: Record<string, StudyMaterialItem[]>;
}

function splitUnitBadge(title: string): { unitTag: string; cleanTitle: string } {
	const match = title.match(/^(Unit[-\s]*\d+)\s*[:\-–]?\s*(.*)$/i);
	if (match && match[2]) {
		return {
			unitTag: match[1]!.replace(/-/g, " ").replace(/\s+/g, " "),
			cleanTitle: match[2].trim()
		};
	}
	return { unitTag: "Unit", cleanTitle: title };
}

function formatBytes(bytes?: number | null): string {
	if (typeof bytes !== "number" || bytes <= 0) return "—";
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function StudyMaterialSection({ groupedMaterials }: StudyMaterialSectionProps) {
	return (
		<div className="gp-stack">
			{Object.entries(groupedMaterials).map(([groupName, items]) => (
				<section key={groupName} className="gp-material-block">
					<div className="gp-material-block__head">
						<h3>{groupName}</h3>
						<span className="gp-material-block__count">{items.length} Units</span>
					</div>

					<div className="gp-material-grid">
						{items.map((item) => {
							const { unitTag, cleanTitle } = splitUnitBadge(item.title);
							const variant = item.preferredVariant;
							const viewerHref = variant
								? `/pdf-viewer?src=${encodeURIComponent(variant.path)}&title=${encodeURIComponent(`${unitTag}: ${cleanTitle}`)}`
								: null;
							const langText = variant
								? variant.language.toUpperCase()
								: item.availableLanguages[0]?.toUpperCase() ?? "EN";
							const pagesText =
								typeof variant?.pageCount === "number" && variant.pageCount > 0
									? `${variant.pageCount} Pages`
									: "—";
							const sizeText = formatBytes(variant?.sizeBytes);

							const cardInner = (
								<>
									<div className="gp-unit-card__top">
										<span className="gp-unit-card__tag">{unitTag}</span>
										<span className="gp-unit-card__lang">{langText}</span>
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

							return viewerHref ? (
								<Link key={item.id} to={viewerHref} className="gp-unit-card">
									{cardInner}
								</Link>
							) : (
								<div key={item.id} className="gp-unit-card is-disabled">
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
