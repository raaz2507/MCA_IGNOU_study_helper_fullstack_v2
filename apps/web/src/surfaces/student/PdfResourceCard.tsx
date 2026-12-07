import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import type { LanguageCode, ResourceVariant } from "@gyanpath/shared";

interface PdfResourceCardProps {
	session: string;
	availableLanguages: LanguageCode[];
	variant: ResourceVariant | null;
}

const LANGUAGE_LABELS: Record<LanguageCode, string> = {
	en: "English",
	hi: "Hindi",
	hinglish: "Hinglish"
};

function formatBytes(bytes?: number | null): string {
	if (typeof bytes !== "number" || bytes <= 0) return "—";
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function PdfResourceCard({ session, availableLanguages, variant }: PdfResourceCardProps) {
	const { t } = useTranslation();
	const viewerHref = variant
		? `/pdf-viewer?src=${encodeURIComponent(variant.path)}&title=${encodeURIComponent(`${session} Question Paper`)}`
		: null;
	const langLabel = variant
		? (LANGUAGE_LABELS[variant.language] ?? variant.language.toUpperCase())
		: availableLanguages[0]?.toUpperCase() ?? "EN";
	const pageText = typeof variant?.pageCount === "number" && variant.pageCount > 0 ? t("pdfCard.pagesCount", { count: variant.pageCount }) : "—";
	const sizeText = formatBytes(variant?.sizeBytes);

	const content = (
		<>
			<div className="gp-pdf-card__badges">
				<span className="gp-pdf-card__session">{session}</span>
				<span className="gp-pdf-card__lang">{langLabel}</span>
			</div>

			<span className="gp-pdf-card__hover-pill" aria-hidden="true">
				{t("pdfCard.openReader")}
			</span>

			<div className="gp-pdf-card__meta">
				<div className="gp-pdf-card__meta-cell">
					<span>{t("pdfCard.pages")}</span>
					<strong>{pageText}</strong>
				</div>
				<div className="gp-pdf-card__meta-cell">
					<span>{t("pdfCard.size")}</span>
					<strong>{sizeText}</strong>
				</div>
			</div>
		</>
	);

	if (!viewerHref) {
		return <article className="gp-pdf-card is-disabled">{content}</article>;
	}

	return (
		<Link to={viewerHref} className="gp-pdf-card" aria-label={`Open ${session} ${langLabel} PDF`}>
			{content}
		</Link>
	);
}
