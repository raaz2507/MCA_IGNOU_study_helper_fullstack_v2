import { useState, type FormEvent } from "react";
import { Button, Card, Toast } from "@gyanpath/shared/ui";
import { api } from "../../core/api.js";
import "./qbank/qbank.css";

const RATING_FACES = [
	{ score: 1, emoji: "😡", label: "Poor" },
	{ score: 2, emoji: "😕", label: "Fair" },
	{ score: 3, emoji: "😐", label: "Okay" },
	{ score: 4, emoji: "🙂", label: "Good" },
	{ score: 5, emoji: "🤩", label: "Love it" }
] as const;

const CATEGORIES = ["Suggestion", "Bug", "General"] as const;

const DEVELOPERS = [
	{
		name: "Raj",
		initials: "R",
		role: "Creator & Full-Stack Developer",
		tagline: "MCA Student · Architecture, Handwriting Engine & Q-Bank System",
		bio: "Focused on building clean, fast, exam-oriented study tools that feel like real IGNOU notebooks without clutter."
	},
	{
		name: "Rajaanha",
		initials: "RJ",
		role: "Co-Creator & Content Architect",
		tagline: "Syllabus Mapping, PYQ Curation & UI Experience",
		bio: "Designing structured concept classification, bilingual clarity, and student-first workflows across semesters."
	}
] as const;

export function AboutPage() {
	const [rating, setRating] = useState<number>(5);
	const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("Suggestion");
	const [message, setMessage] = useState("");
	const [submitting, setSubmitting] = useState(false);
	const [toast, setToast] = useState<string | null>(null);

	async function handleSubmit(e: FormEvent) {
		e.preventDefault();
		if (message.trim().length < 3) {
			setToast("Please enter at least 3 characters.");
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
			setToast("Thank you! Your rating and feedback have been submitted.");
		} catch (err) {
			setToast(err instanceof Error ? err.message : "Failed to submit feedback.");
		} finally {
			setSubmitting(false);
		}
	}

	return (
		<div className="gp-backup-page">
			{/* Section 1: About GyanPath */}
			<Card title="1. About GyanPath">
				<div style={{ display: "grid", gap: "0.75rem", fontSize: "14px", lineHeight: 1.65 }}>
					<p style={{ margin: 0 }}>
						<strong>GyanPath</strong> is a student-first IGNOU MCA / BCA study companion built to turn scattered previous-year question papers into a structured, exam-ready workspace.
					</p>
					<ul style={{ margin: 0, paddingLeft: "1.2rem", display: "grid", gap: "0.45rem" }}>
						<li>
							<strong>Canonical Question Bank:</strong> Groups repeated PYQs into <code>EXACT</code>, <code>SIMILAR</code>, and <code>UNIQUE</code> patterns with side-by-side year comparison.
						</li>
						<li>
							<strong>Handwritten Answer Sheets:</strong> Multi-page A4 notebook layout with <code>rough.js</code> diagrams, tables, and English/Hindi switching.
						</li>
						<li>
							<strong>Analytics, Progress &amp; Backup:</strong> Block/Unit marks weightage charts, personal syllabus tracking, and portable JSON Backup &amp; Restore.
						</li>
					</ul>
				</div>
			</Card>

			{/* Section 2: Developers (2:3 Portrait Cards) */}
			<Card title="2. Developers">
				<div className="gp-dev-grid">
					{DEVELOPERS.map((dev) => (
						<article key={dev.name} className="gp-dev-card">
							<div className="gp-dev-avatar" aria-hidden="true">
								{dev.initials}
							</div>
							<div className="gp-dev-meta">
								<h3>{dev.name}</h3>
								<span className="gp-dev-role">{dev.role}</span>
								<p className="gp-dev-tagline">{dev.tagline}</p>
							</div>
							<p className="gp-dev-bio">{dev.bio}</p>
						</article>
					))}
				</div>
			</Card>

			{/* Section 3: Feedback + Face-Emoji Rating */}
			<Card title="3. Feedback &amp; Experience Rating">
				<form onSubmit={handleSubmit} style={{ display: "grid", gap: "0.9rem" }}>
					<div>
						<div style={{ fontSize: "12.5px", fontWeight: 700, color: "var(--gp-muted)", marginBottom: "6px" }}>
							How is your experience with GyanPath?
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
									<span>{f.label}</span>
								</button>
							))}
						</div>
					</div>

					<div className="gp-seg-group" role="group" aria-label="Feedback Category" style={{ justifySelf: "start" }}>
						{CATEGORIES.map((cat) => (
							<button
								key={cat}
								type="button"
								className={`gp-seg-group__item ${category === cat ? "is-active" : ""}`.trim()}
								onClick={() => setCategory(cat)}
							>
								{cat}
							</button>
						))}
					</div>

					<textarea
						className="gp-input"
						rows={4}
						minLength={3}
						maxLength={1000}
						placeholder="Share a suggestion, missing question paper, or bug report..."
						value={message}
						onChange={(e) => setMessage(e.target.value)}
						required
					/>

					<div>
						<Button type="submit" variant="primary" disabled={submitting}>
							{submitting ? "Sending..." : "Submit Feedback"}
						</Button>
					</div>
				</form>
			</Card>

			{/* Section 4: Official Disclaimer */}
			<section className="gp-disclaimer-box">
				<strong>Official Disclaimer:</strong> GyanPath is an independent student-helper project and is not officially affiliated with IGNOU. Please always verify final exam schedules, syllabi, and official notices at <code>ignou.ac.in</code>.
			</section>

			<Toast message={toast} onDismiss={() => setToast(null)} />
		</div>
	);
}
