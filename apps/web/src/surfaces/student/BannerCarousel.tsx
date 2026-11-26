import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { studyDataService, type BannerItem } from "../../core/study-data.service.js";

const FALLBACK_BANNERS: Array<BannerItem & { image: string; buttonText: string; buttonUrl: string }> = [
	{
		id: "default-permission",
		category: "PERMISSION",
		title: "Exam Permission & Hall Ticket",
		description: "Check examination permission, hall-ticket and important eligibility notices.",
		image: "/images/banners/banner-permission.svg",
		buttonText: "Browse Resources",
		buttonUrl: "/resources"
	},
	{
		id: "default-datesheet",
		category: "DATESHEET",
		title: "IGNOU Term-End Exam Updates",
		description: "Stay updated with datesheets, assignments and previous-year question papers.",
		image: "/images/banners/banner-datesheet.svg",
		buttonText: "Open Question Bank",
		buttonUrl: "/question-bank"
	}
];

export function BannerCarousel() {
	const [banners, setBanners] = useState<Array<BannerItem & { image?: string | null; buttonText?: string | null; buttonUrl?: string | null }>>([]);
	const [index, setIndex] = useState(0);

	useEffect(() => {
		void studyDataService.getBanners().then((items) => {
			setBanners(items.length > 0 ? items : FALLBACK_BANNERS);
		});
	}, []);

	if (banners.length === 0) return null;
	const current = banners[index % banners.length]!;
	const artSrc = current.image || "/images/banners/banner-permission.svg";

	return (
		<section className="gp-banner" aria-label="Announcements">
			<button
				type="button"
				className="gp-banner__arrow gp-banner__arrow--prev"
				aria-label="Previous announcement"
				onClick={() => setIndex((i) => (i - 1 + banners.length) % banners.length)}
			>
				‹
			</button>

			<div className="gp-banner__content">
				<span className="gp-banner__tag">{current.category.toUpperCase()}</span>
				<h2>{current.title}</h2>
				<p>{current.description}</p>
				<div>
					<Link to={current.buttonUrl || "/resources"} className="gp-btn gp-banner__cta">
						{current.buttonText || "Check Updates"}
					</Link>
				</div>
			</div>

			<img className="gp-banner__art" src={artSrc} alt="" aria-hidden="true" />

			<button
				type="button"
				className="gp-banner__arrow gp-banner__arrow--next"
				aria-label="Next announcement"
				onClick={() => setIndex((i) => (i + 1) % banners.length)}
			>
				›
			</button>

			{banners.length > 1 && (
				<div className="gp-banner__dots" role="tablist" aria-label="Banner slides">
					{banners.map((b, idx) => (
						<button
							key={b.id}
							type="button"
							className={`gp-banner__dot ${idx === index % banners.length ? "is-active" : ""}`.trim()}
							aria-label={`Slide ${idx + 1}`}
							onClick={() => setIndex(idx)}
						/>
					))}
				</div>
			)}
		</section>
	);
}
