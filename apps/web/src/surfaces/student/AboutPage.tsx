import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Button, Card, Toast } from "@gyanpath/shared/ui";
import { api } from "../../core/api.js";
import "./qbank/qbank.css";

const RATING_FACES = [
	{ score: 1, emoji: "😡", labelKey: "about.rating1" },
	{ score: 2, emoji: "😕", labelKey: "about.rating2" },
	{ score: 3, emoji: "😐", labelKey: "about.rating3" },
	{ score: 4, emoji: "🙂", labelKey: "about.rating4" },
	{ score: 5, emoji: "🤩", labelKey: "about.rating5" }
] as const;

const CATEGORIES = [
	{ id: "Suggestion", labelKey: "about.catSuggestion" },
	{ id: "Bug", labelKey: "about.catBug" },
	{ id: "General", labelKey: "about.catGeneral" }
] as const;

const DEVELOPERS = [
	{
		name: "Raj",
		initials: "R",
		roleKey: "about.dev1Role",
		taglineKey: "about.dev1Tagline",
		bioKey: "about.dev1Bio"
	},
	{
		name: "Rajaanha",
		initials: "RJ",
		roleKey: "about.dev2Role",
		taglineKey: "about.dev2Tagline",
		bioKey: "about.dev2Bio"
	}
] as const;

export function AboutPage() {
	const { t } = useTranslation();
	const [rating, setRating] = useState<number>(5);
	const [category, setCategory] = useState<(typeof CATEGORIES)[number]["id"]>("Suggestion");
	const [message, setMessage] = useState("");
	const [submitting, setSubmitting] = useState(false);
	const [toast, setToast] = useState<string | null>(null);

	async function handleSubmit(e: FormEvent) {
		e.preventDefault();
		if (message.trim().length < 3) {
			setToast(t("about.minChars"));
			return;
		}
		const face = RATING_FACES.find((r) => r.score === rating) ?? RATING_FACES[4];
		setSubmitting(true);
		try {
			await api.post("/api/feedback", {
				mood: `${face.emoji} ${face.score}/5 · ${category}`,
				message: message.trim(),
				pagePath: "/about"
			});
			setMessage("");
			setToast(t("about.thankYou"));
		} catch (err) {
			setToast(err instanceof Error ? err.message : t("about.submitError"));
		} finally {
			setSubmitting(false);
		}
	}

	return (
		<div className="gp-backup-page">
			{/* Section 1: About GyanPath */}
			<Card title={t("about.section1Title")}>
				<div style={{ display: "grid", gap: "0.75rem", fontSize: "14px", lineHeight: 1.65 }}>
					<p style={{ margin: 0 }}>
						{t("about.intro")}
					</p>
					<ul style={{ margin: 0, paddingLeft: "1.2rem", display: "grid", gap: "0.45rem" }}>
						<li>
							<strong>{t("about.feat1Title")}</strong> {t("about.feat1Desc")}
						</li>
						<li>
							<strong>{t("about.feat2Title")}</strong> {t("about.feat2Desc")}
						</li>
						<li>
							<strong>{t("about.feat3Title")}</strong> {t("about.feat3Desc")}
						</li>
					</ul>
				</div>
			</Card>

			{/* Section 2: Developers (2:3 Portrait Cards) */}
			<Card title={t("about.section2Title")}>
				<div className="gp-dev-grid">
					{DEVELOPERS.map((dev) => (
						<article key={dev.name} className="gp-dev-card">
							<div className="gp-dev-avatar" aria-hidden="true">
								{dev.initials}
							</div>
							<div className="gp-dev-meta">
								<h3>{dev.name}</h3>
								<span className="gp-dev-role">{t(dev.roleKey)}</span>
								<p className="gp-dev-tagline">{t(dev.taglineKey)}</p>
							</div>
							<p className="gp-dev-bio">{t(dev.bioKey)}</p>
						</article>
					))}
				</div>
			</Card>

			{/* Section 3: Feedback + Face-Emoji Rating */}
			<Card title={t("about.section3Title")}>
				<form onSubmit={handleSubmit} style={{ display: "grid", gap: "0.9rem" }}>
					<div>
						<div style={{ fontSize: "12.5px", fontWeight: 700, color: "var(--gp-muted)", marginBottom: "6px" }}>
							{t("about.ratingPrompt")}
						</div>
						<div className="gp-emoji-row" role="radiogroup" aria-label="Experience rating">
							{RATING_FACES.map((f) => (
								<button
									key={f.score}
									type="button"
									className={`gp-emoji-btn ${rating === f.score ? "is-active" : ""}`.trim()}
									onClick={() => setRating(f.score)}
								>
									<span className="gp-emoji-face" aria-hidden="true">
										{f.emoji}
									</span>
									<span>{t(f.labelKey)}</span>
								</button>
							))}
						</div>
					</div>

					<div className="gp-seg-group" role="group" aria-label="Feedback Category" style={{ justifySelf: "start" }}>
						{CATEGORIES.map((cat) => (
							<button
								key={cat.id}
								type="button"
								className={`gp-seg-group__item ${category === cat.id ? "is-active" : ""}`.trim()}
								onClick={() => setCategory(cat.id)}
							>
								{t(cat.labelKey)}
							</button>
						))}
					</div>

					<textarea
						className="gp-input"
						rows={4}
						minLength={3}
						maxLength={1000}
						placeholder={t("about.placeholder")}
						value={message}
						onChange={(e) => setMessage(e.target.value)}
						required
					/>

					<div>
						<Button type="submit" variant="primary" disabled={submitting}>
							{submitting ? t("about.sending") : t("about.submit")}
						</Button>
					</div>
				</form>
			</Card>

			{/* Section 4: Official Disclaimer */}
			<section className="gp-disclaimer-box">
				<strong>{t("about.disclaimerTitle")}</strong> {t("about.disclaimerBody")} <code>ignou.ac.in</code>.
			</section>

			<Toast message={toast} onDismiss={() => setToast(null)} />
		</div>
	);
}
