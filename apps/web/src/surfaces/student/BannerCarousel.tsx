import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { studyDataService, type BannerItem } from "../../core/study-data.service.js";

const FALLBACK_BANNERS: BannerItem[] = [
	{
		id: "default-permission",
		category: "PERMISSION",
		title: "Exam Permission & Hall Ticket",
		description: "Check examination permission, hall-ticket and important eligibility notices.",
		image: "/images/banners/banner-permission.svg",
		buttonText: null,
		buttonUrl: null
	},
	{
		id: "default-datesheet",
		category: "DATESHEET",
		title: "IGNOU Term-End Exam Updates",
		description: "Stay updated with datesheets, assignments and previous-year question papers.",
		image: "/images/banners/banner-datesheet.svg",
		buttonText: null,
		buttonUrl: null
	}
];

function isExternalUrl(url: string): boolean {
	return /^https?:\/\//i.test(url.trim());
}

function formatBannerDateTime(raw?: string | null): string | null {
	if (!raw) return null;
	const trimmed = raw.trim();
	const parsed = new Date(trimmed);
	if (Number.isNaN(parsed.getTime())) return trimmed;
	if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
		return parsed.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
	}
	return parsed.toLocaleString("en-IN", {
		day: "2-digit",
		month: "short",
		year: "numeric",
		hour: "2-digit",
		minute: "2-digit",
		hour12: true
	});
}

function BannerActionLink({ url, label, className }: { url?: string | null; label?: string | null; className: string }) {
	const target = url?.trim();
	if (!target) return null;
	const text = label?.trim() || "Open Link";
	if (isExternalUrl(target)) {
		return (
			<a href={target} target="_blank" rel="noreferrer" className={className} onClick={(e) => e.stopPropagation()}>
				{text} ↗
			</a>
		);
	}
	return (
		<Link to={target} className={className} onClick={(e) => e.stopPropagation()}>
			{text}
		</Link>
	);
}

function renderDetailContent(raw: string) {
	const lines = raw
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter(Boolean);
	const isBulletList = lines.length > 1 || lines.some((l) => /^[-*•]\s+/.test(l));
	if (isBulletList) {
		return (
			<ul className="gp-banner-lightbox__bullets">
				{lines.map((line, i) => (
					<li key={i}>{line.replace(/^[-*•]\s+/, "")}</li>
				))}
			</ul>
		);
	}
	return <p className="gp-banner-lightbox__detail-text">{lines[0]}</p>;
}

export function BannerCarousel() {
	const [searchParams, setSearchParams] = useSearchParams();
	const [banners, setBanners] = useState<BannerItem[]>([]);
	const [index, setIndex] = useState(0);
	const [direction, setDirection] = useState<"next" | "prev">("next");
	const [paused, setPaused] = useState(false);
	const [selectedBanner, setSelectedBanner] = useState<BannerItem | null>(null);
	const [publicBaseUrl, setPublicBaseUrl] = useState(() => (typeof window !== "undefined" ? window.location.origin : ""));
	const [copied, setCopied] = useState(false);

	useEffect(() => {
		void studyDataService.getPublicBaseUrl().then(setPublicBaseUrl);
		void studyDataService.getBanners().then((items) => {
			const list = items.length > 0 ? items : FALLBACK_BANNERS;
			setBanners(list);
			const deepId = searchParams.get("banner");
			if (deepId) {
				const foundIndex = list.findIndex((b) => b.id === deepId);
				if (foundIndex >= 0) {
					setIndex(foundIndex);
					setSelectedBanner(list[foundIndex]!);
				}
			}
		});
	}, []);

	function goToIndex(nextIdx: number, dir?: "next" | "prev") {
		if (banners.length === 0) return;
		const wrapped = ((nextIdx % banners.length) + banners.length) % banners.length;
		const resolvedDir = dir ?? (wrapped >= index ? "next" : "prev");
		setDirection(resolvedDir);
		setIndex(wrapped);
		if (selectedBanner) {
			const nextBanner = banners[wrapped]!;
			setCopied(false);
			setSelectedBanner(nextBanner);
			const next = new URLSearchParams(searchParams);
			next.set("banner", nextBanner.id);
			setSearchParams(next, { replace: true });
		}
	}

	useEffect(() => {
		if (banners.length <= 1 || paused || selectedBanner) return;
		const timer = window.setInterval(() => {
			setDirection("next");
			setIndex((i) => (i + 1) % banners.length);
		}, 6000);
		return () => window.clearInterval(timer);
	}, [banners.length, paused, selectedBanner]);

	useEffect(() => {
		if (!selectedBanner) return;
		function onKeyDown(e: KeyboardEvent) {
			if (e.key === "Escape") closeDetails();
			else if (e.key === "ArrowLeft" && banners.length > 1) goToIndex(index - 1, "prev");
			else if (e.key === "ArrowRight" && banners.length > 1) goToIndex(index + 1, "next");
		}
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [selectedBanner, banners, index]);

	function openDetails(banner: BannerItem) {
		setCopied(false);
		setSelectedBanner(banner);
		const next = new URLSearchParams(searchParams);
		next.set("banner", banner.id);
		setSearchParams(next, { replace: true });
	}

	function closeDetails() {
		setSelectedBanner(null);
		if (searchParams.has("banner")) {
			const next = new URLSearchParams(searchParams);
			next.delete("banner");
			setSearchParams(next, { replace: true });
		}
	}

	function copyShareLink(url: string) {
		void navigator.clipboard.writeText(url);
		setCopied(true);
		window.setTimeout(() => setCopied(false), 2000);
	}

	if (banners.length === 0) return null;
	const current = banners[index % banners.length]!;
	const artSrc = current.image || "/images/banners/banner-permission.svg";
	const shareUrl = selectedBanner ? `${publicBaseUrl}/?banner=${encodeURIComponent(selectedBanner.id)}` : "";

	return (
		<>
			<section
				className="gp-banner"
				aria-label="Announcements"
				onMouseEnter={() => setPaused(true)}
				onMouseLeave={() => setPaused(false)}
				onClick={() => openDetails(current)}
				style={{ cursor: "pointer" }}
			>
				{banners.length > 1 && (
					<button
						type="button"
						className="gp-banner__arrow gp-banner__arrow--prev"
						aria-label="Previous announcement"
						onClick={(e) => {
							e.stopPropagation();
							goToIndex(index - 1, "prev");
						}}
					>
						‹
					</button>
				)}

				<div key={`${current.id}-content`} className="gp-banner__content gp-banner-slide" data-dir={direction}>
					<span className="gp-banner__tag">{current.category.toUpperCase()}</span>
					<h2>{current.title}</h2>
					<p>{current.description}</p>
					{current.buttonUrl?.trim() && (
						<div className="gp-row">
							<BannerActionLink url={current.buttonUrl} label={current.buttonText} className="gp-btn gp-banner__cta" />
						</div>
					)}
				</div>

				<img key={`${current.id}-art`} className="gp-banner__art gp-banner-slide" data-dir={direction} src={artSrc} alt="" aria-hidden="true" />

				{banners.length > 1 && (
					<button
						type="button"
						className="gp-banner__arrow gp-banner__arrow--next"
						aria-label="Next announcement"
						onClick={(e) => {
							e.stopPropagation();
							goToIndex(index + 1, "next");
						}}
					>
						›
					</button>
				)}

				{banners.length > 1 && (
					<div className="gp-banner__dots" role="tablist" aria-label="Banner slides">
						{banners.map((b, idx) => (
							<button
								key={b.id}
								type="button"
								className={`gp-banner__dot ${idx === index % banners.length ? "is-active" : ""}`.trim()}
								aria-label={`Slide ${idx + 1}`}
								onClick={(e) => {
									e.stopPropagation();
									goToIndex(idx);
								}}
							/>
						))}
					</div>
				)}
			</section>

			{selectedBanner && (
				<div
					className="gp-banner-lightbox"
					role="dialog"
					aria-modal="true"
					aria-label={selectedBanner.title}
					onClick={closeDetails}
				>
					{banners.length > 1 && (
						<button
							type="button"
							className="gp-banner-lightbox__nav gp-banner-lightbox__nav--prev"
							aria-label="Previous announcement"
							onClick={(e) => {
								e.stopPropagation();
								goToIndex(index - 1, "prev");
							}}
						>
							‹
						</button>
					)}

					<div className="gp-banner-lightbox__stage" onClick={(e) => e.stopPropagation()}>
						<button
							type="button"
							className="gp-banner-lightbox__close"
							aria-label="Close announcement"
							onClick={closeDetails}
						>
							✕
						</button>

						<img
							key={`${selectedBanner.id}-lb-art`}
							className="gp-banner-lightbox__art gp-banner-slide"
							data-dir={direction}
							src={selectedBanner.image || "/images/banners/banner-permission.svg"}
							alt={selectedBanner.title}
						/>

						<div key={`${selectedBanner.id}-lb-card`} className="gp-banner-lightbox__card gp-banner-slide" data-dir={direction}>
							<div className="gp-banner-lightbox__sec0">
								<span className="gp-banner__tag">{selectedBanner.category.toUpperCase()}</span>
								{(selectedBanner.startDate || selectedBanner.endDate) && (
									<div className="gp-banner-lightbox__dates">
										{selectedBanner.startDate && (
											<span>Starts: <strong>{formatBannerDateTime(selectedBanner.startDate)}</strong></span>
										)}
										{selectedBanner.endDate && (
											<span>Expires: <strong>{formatBannerDateTime(selectedBanner.endDate)}</strong></span>
										)}
									</div>
								)}
							</div>

							<div className="gp-banner-lightbox__sec1">
								<div className="gp-banner-lightbox__head-copy">
									<h3>{selectedBanner.title}</h3>
									<p>{selectedBanner.description}</p>
								</div>
								{selectedBanner.buttonUrl?.trim() && (
									<BannerActionLink
										url={selectedBanner.buttonUrl}
										label={selectedBanner.buttonText}
										className="gp-btn gp-banner-lightbox__cta"
									/>
								)}
							</div>

							{(selectedBanner.detailContent?.trim() || selectedBanner.detailImage?.trim()) && (
								<div className="gp-banner-lightbox__sec2">
									{selectedBanner.detailContent?.trim() && renderDetailContent(selectedBanner.detailContent)}
									{selectedBanner.detailImage?.trim() && (
										<img
											className="gp-banner-lightbox__detail-img"
											src={selectedBanner.detailImage.trim()}
											alt={`${selectedBanner.title} details`}
										/>
									)}
								</div>
							)}

							<div className="gp-banner-lightbox__sec3">
								<span className="gp-banner-lightbox__share-label">Share:</span>
								<div className="gp-banner-lightbox__actions">
									<button type="button" className="gp-btn" onClick={() => copyShareLink(shareUrl)}>
										{copied ? "Copied!" : "Copy Link"}
									</button>
									<a
										className="gp-btn"
										href={`https://wa.me/?text=${encodeURIComponent(`${selectedBanner.title} — ${shareUrl}`)}`}
										target="_blank"
										rel="noreferrer"
									>
										WhatsApp
									</a>
									<a
										className="gp-btn"
										href={`https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(selectedBanner.title)}`}
										target="_blank"
										rel="noreferrer"
									>
										Telegram
									</a>
								</div>
							</div>
						</div>

						{banners.length > 1 && (
							<div className="gp-banner-lightbox__dots" role="tablist" aria-label="Lightbox banner slides">
								{banners.map((b, idx) => (
									<button
										key={b.id}
										type="button"
										className={`gp-banner__dot ${idx === index % banners.length ? "is-active" : ""}`.trim()}
										aria-label={`Slide ${idx + 1}`}
										onClick={() => goToIndex(idx)}
									/>
								))}
							</div>
						)}
					</div>

					{banners.length > 1 && (
						<button
							type="button"
							className="gp-banner-lightbox__nav gp-banner-lightbox__nav--next"
							aria-label="Next announcement"
							onClick={(e) => {
								e.stopPropagation();
								goToIndex(index + 1, "next");
							}}
						>
							›
						</button>
					)}
				</div>
			)}
		</>
	);
}
