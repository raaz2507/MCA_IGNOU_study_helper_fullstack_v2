import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Badge, Button } from "@gyanpath/shared/ui";
import { useAuth } from "../core/auth-context.js";
import { studyDataService, type LectureItem } from "../core/study-data.service.js";

export const LECTURE_RATING_EMOJIS: Array<{ score: number; emoji: string; label: string }> = [
	{ score: 1, emoji: "😫", label: "Not helpful" },
	{ score: 2, emoji: "😖", label: "Very weak" },
	{ score: 3, emoji: "😕", label: "Confusing" },
	{ score: 4, emoji: "🙁", label: "Below average" },
	{ score: 5, emoji: "😐", label: "Okay" },
	{ score: 6, emoji: "🙂", label: "Decent" },
	{ score: 7, emoji: "😊", label: "Good" },
	{ score: 8, emoji: "😄", label: "Very helpful" },
	{ score: 9, emoji: "🤩", label: "Awesome" },
	{ score: 10, emoji: "🔥", label: "Best lecture" }
];

export function getRatingEmoji(score?: number | null): string {
	if (!score || score < 1) return "⭐";
	const rounded = Math.min(10, Math.max(1, Math.round(score)));
	return LECTURE_RATING_EMOJIS[rounded - 1]?.emoji ?? "⭐";
}

export function extractYoutubeId(rawUrl: string): string | null {
	try {
		const url = new URL(rawUrl.trim());
		const host = url.hostname.toLowerCase();
		if (host === "youtu.be") {
			return url.pathname.replace(/^\/+/, "").split("/")[0] || null;
		}
		if (host === "youtube.com" || host.endsWith(".youtube.com") || host.endsWith(".youtube-nocookie.com")) {
			const v = url.searchParams.get("v");
			if (v) return v;
			const parts = url.pathname.split("/").filter(Boolean);
			if ((parts[0] === "embed" || parts[0] === "shorts" || parts[0] === "live") && parts[1]) {
				return parts[1];
			}
		}
	} catch {
		return null;
	}
	return null;
}

export function VideoLectureCard({
	lecture,
	onPlay
}: {
	lecture: LectureItem;
	onPlay: (lecture: LectureItem) => void;
}) {
	const videoId = extractYoutubeId(lecture.url);
	const thumbUrl = videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : null;

	return (
		<article className="gp-card gp-video-card">
			<button
				type="button"
				className="gp-video-card__thumb"
				onClick={() => onPlay(lecture)}
				aria-label={`Play ${lecture.title}`}
			>
				{thumbUrl ? (
					<img src={thumbUrl} alt={lecture.title} loading="lazy" />
				) : (
					<div className="gp-video-card__thumb-fallback">▶ Video Lecture</div>
				)}
				<span className="gp-video-card__play" aria-hidden="true">
					▶
				</span>
			</button>

			<div className="gp-video-card__body">
				<div className="gp-between" style={{ gap: "0.35rem", flexWrap: "wrap" }}>
					<div className="gp-row">
						{lecture.unit && <Badge>{lecture.unit}</Badge>}
						<Badge tone="primary">{lecture.language.toUpperCase()}</Badge>
					</div>
					{lecture.averageRating !== null && lecture.averageRating !== undefined && (
						<span className="gp-muted" style={{ fontSize: "0.78rem", fontWeight: 700 }}>
							{getRatingEmoji(lecture.averageRating)} {lecture.averageRating}/10
						</span>
					)}
				</div>

				<h3 className="gp-video-card__title">{lecture.title}</h3>
				{lecture.teacher && <p className="gp-video-card__teacher">{lecture.teacher}</p>}
				{lecture.description?.trim() && <p className="gp-video-card__desc">{lecture.description.trim()}</p>}

				<div className="gp-video-card__actions">
					<Button type="button" variant="primary" onClick={() => onPlay(lecture)}>
						▶ Play
					</Button>
					<a href={lecture.url} target="_blank" rel="noreferrer" className="gp-btn">
						YT ↗
					</a>
				</div>
			</div>
		</article>
	);
}

export function VideoPlayerModal({
	lecture,
	onClose,
	onRate
}: {
	lecture: LectureItem | null;
	onClose: () => void;
	onRate?: (lectureId: string, score: number) => Promise<void>;
}) {
	const { user } = useAuth();
	const [ratingBusy, setRatingBusy] = useState(false);

	useEffect(() => {
		if (!lecture) return;
		function onKeyDown(e: KeyboardEvent) {
			if (e.key === "Escape") onClose();
		}
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [lecture, onClose]);

	if (!lecture) return null;
	const videoId = extractYoutubeId(lecture.url);

	async function handleRate(score: number) {
		if (!lecture || !onRate || !user || ratingBusy) return;
		setRatingBusy(true);
		try {
			await onRate(lecture.id, score);
		} finally {
			setRatingBusy(false);
		}
	}

	return (
		<div className="gp-video-modal" role="dialog" aria-modal="true" aria-label={lecture.title} onClick={onClose}>
			<div className="gp-video-modal__dialog" onClick={(e) => e.stopPropagation()}>
				<button type="button" className="gp-video-modal__close" aria-label="Close player" onClick={onClose}>
					✕
				</button>

				<div className="gp-video-modal__player">
					{videoId ? (
						<iframe
							src={`https://www.youtube.com/embed/${videoId}?autoplay=1&rel=0`}
							title={lecture.title}
							allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
							allowFullScreen
						/>
					) : (
						<div className="gp-video-modal__fallback">
							<p>Direct preview unavailable for this link.</p>
							<a href={lecture.url} target="_blank" rel="noreferrer" className="gp-btn gp-btn--primary">
								Open Video ↗
							</a>
						</div>
					)}
				</div>

				<div className="gp-video-modal__meta">
					<div className="gp-between" style={{ flexWrap: "wrap", gap: "0.5rem" }}>
						<div className="gp-row">
							{lecture.unit && <Badge>{lecture.unit}</Badge>}
							<Badge tone="primary">{lecture.language.toUpperCase()}</Badge>
							{lecture.teacher && <span className="gp-muted" style={{ fontSize: "0.85rem" }}>{lecture.teacher}</span>}
						</div>
						<a href={lecture.url} target="_blank" rel="noreferrer" className="gp-btn">
							Open on YouTube ↗
						</a>
					</div>

					<h3>{lecture.title}</h3>

					{onRate && (
						<div className="gp-rating-box">
							<div className="gp-between" style={{ flexWrap: "wrap", gap: "0.4rem" }}>
								<strong style={{ fontSize: "0.9rem" }}>
									{getRatingEmoji(lecture.averageRating)}{" "}
									{lecture.averageRating !== null && lecture.averageRating !== undefined
										? `${lecture.averageRating} / 10`
										: "No ratings yet"}
									{lecture.ratingCount ? ` (${lecture.ratingCount} ${lecture.ratingCount === 1 ? "vote" : "votes"})` : ""}
								</strong>
								{!user && (
									<Link to="/login" className="gp-muted" style={{ fontSize: "0.82rem" }}>
										Sign in to rate →
									</Link>
								)}
							</div>

							<div className="gp-rating-scale" role="group" aria-label="Rate lecture helpfulness out of 10">
								{LECTURE_RATING_EMOJIS.map((item) => {
									const isSelected = lecture.userRating === item.score;
									return (
										<button
											key={item.score}
											type="button"
											className={`gp-rating-btn${isSelected ? " is-active" : ""}`}
											title={`${item.score}/10 — ${item.label}`}
											disabled={!user || ratingBusy}
											onClick={() => void handleRate(item.score)}
										>
											<span className="gp-rating-btn__emoji" aria-hidden="true">
												{item.emoji}
											</span>
											<span className="gp-rating-btn__num">{item.score}</span>
										</button>
									);
								})}
							</div>
						</div>
					)}

					{lecture.description?.trim() && (
						<div className="gp-video-modal__desc">{lecture.description.trim()}</div>
					)}
				</div>
			</div>
		</div>
	);
}

export function VideoLectureWorkspace({
	lectures,
	onLecturesChange
}: {
	lectures: LectureItem[];
	onLecturesChange: (next: LectureItem[]) => void;
}) {
	const [search, setSearch] = useState("");
	const [unitFilter, setUnitFilter] = useState("ALL");
	const [playingId, setPlayingId] = useState<string | null>(null);

	if (lectures.length === 0) {
		return (
			<div className="gp-card">
				<p className="gp-muted" style={{ margin: 0 }}>
					No video lectures added for this subject yet.
				</p>
			</div>
		);
	}

	const units = Array.from(new Set(lectures.map((l) => l.unit?.trim()).filter((u): u is string => Boolean(u))));
	const q = search.trim().toLowerCase();
	const filtered = lectures.filter((l) => {
		if (unitFilter !== "ALL" && (l.unit?.trim() || "") !== unitFilter) return false;
		if (!q) return true;
		return (
			l.title.toLowerCase().includes(q) ||
			(l.unit || "").toLowerCase().includes(q) ||
			(l.teacher || "").toLowerCase().includes(q)
		);
	});

	const playing = playingId ? lectures.find((l) => l.id === playingId) ?? null : null;

	async function handleRate(lectureId: string, score: number) {
		const res = await studyDataService.rateLecture(lectureId, score);
		onLecturesChange(
			lectures.map((item) =>
				item.id === lectureId
					? { ...item, averageRating: res.averageRating, ratingCount: res.ratingCount, userRating: res.userRating }
					: item
			)
		);
	}

	return (
		<div className="gp-stack">
			{(lectures.length > 3 || units.length > 0) && (
				<div className="gp-filter-bar">
					<input
						className="gp-input"
						style={{ flex: "1 1 240px" }}
						placeholder="Search video lectures..."
						value={search}
						onChange={(e) => setSearch(e.target.value)}
					/>
					{units.length > 0 && (
						<select
							className="gp-select"
							aria-label="Filter by unit"
							value={unitFilter}
							onChange={(e) => setUnitFilter(e.target.value)}
						>
							<option value="ALL">All Units ({lectures.length})</option>
							{units.map((u) => (
								<option key={u} value={u}>
									{u}
								</option>
							))}
						</select>
					)}
				</div>
			)}

			<div className="gp-video-grid">
				{filtered.map((lec) => (
					<VideoLectureCard key={lec.id} lecture={lec} onPlay={(item) => setPlayingId(item.id)} />
				))}
			</div>

			{filtered.length === 0 && (
				<div className="gp-card">
					<p className="gp-muted" style={{ margin: 0 }}>
						No video lectures match this filter.
					</p>
				</div>
			)}

			<VideoPlayerModal lecture={playing} onClose={() => setPlayingId(null)} onRate={handleRate} />
		</div>
	);
}
