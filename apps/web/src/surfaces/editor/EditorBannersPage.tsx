import { useEffect, useState, type FormEvent } from "react";
import { Badge, Button, Card, Toast } from "@gyanpath/shared/ui";
import { api } from "../../core/api.js";

interface AdminBanner {
	id: string;
	title: string;
	description: string;
	category: string;
	image?: string | null;
	detailContent?: string | null;
	detailImage?: string | null;
	buttonText?: string | null;
	buttonUrl?: string | null;
	startDate?: string | null;
	endDate?: string | null;
	priority: number;
	active: boolean;
}

const IMAGE_PRESETS = [
	{ label: "Permission / Hall Ticket", value: "/images/banners/banner-permission.svg" },
	{ label: "Datesheet / Schedule", value: "/images/banners/banner-datesheet.svg" },
	{ label: "Exam / Notice", value: "/images/banners/banner-exam.svg" }
];

const EMPTY_FORM = {
	id: "",
	title: "",
	description: "",
	category: "ANNOUNCEMENT",
	image: "/images/banners/banner-permission.svg",
	detailContent: "",
	detailImage: "",
	buttonText: "",
	buttonUrl: "",
	startDate: "",
	endDate: "",
	priority: 10,
	active: true
};

function toDateTimeLocal(raw?: string | null, defaultTime = "00:00"): string {
	if (!raw) return "";
	const trimmed = raw.trim();
	if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return `${trimmed}T${defaultTime}`;
	if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(trimmed)) return trimmed.slice(0, 16);
	return "";
}

export function EditorBannersPage() {
	const [banners, setBanners] = useState<AdminBanner[]>([]);
	const [form, setForm] = useState(EMPTY_FORM);
	const [toast, setToast] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);

	async function loadBanners(selectFirstIfEmpty = false) {
		const res = await api.get<{ banners: AdminBanner[] }>("/api/admin/academic/banners");
		setBanners(res.banners);
		if (selectFirstIfEmpty && res.banners.length > 0) {
			selectForEdit(res.banners[0]!);
		}
	}

	useEffect(() => {
		void loadBanners(true);
	}, []);

	function selectForEdit(item: AdminBanner) {
		setForm({
			id: item.id,
			title: item.title,
			description: item.description,
			category: item.category,
			image: item.image || "/images/banners/banner-permission.svg",
			detailContent: item.detailContent || "",
			detailImage: item.detailImage || "",
			buttonText: item.buttonText || "",
			buttonUrl: item.buttonUrl || "",
			startDate: toDateTimeLocal(item.startDate, "00:00"),
			endDate: toDateTimeLocal(item.endDate, "23:59"),
			priority: item.priority,
			active: item.active
		});
	}

	async function handleSave(e: FormEvent) {
		e.preventDefault();
		setSaving(true);
		try {
			const saved = await api.post<{ id: string }>("/api/admin/academic/banners", {
				id: form.id || undefined,
				title: form.title,
				description: form.description,
				category: form.category,
				image: form.image || null,
				detailContent: form.detailContent || null,
				detailImage: form.detailImage || null,
				buttonText: form.buttonText || null,
				buttonUrl: form.buttonUrl || null,
				startDate: form.startDate || null,
				endDate: form.endDate || null,
				priority: Number(form.priority) || 0,
				active: form.active
			});
			setToast(form.id ? "Banner updated!" : "Banner created!");
			setForm((prev) => ({ ...prev, id: saved.id }));
			await loadBanners();
		} catch (err) {
			setToast(err instanceof Error ? err.message : "Failed to save banner");
		} finally {
			setSaving(false);
		}
	}

	async function handleToggleActive(item: AdminBanner) {
		await api.post("/api/admin/academic/banners", {
			...item,
			active: !item.active
		});
		setToast(item.active ? "Banner paused" : "Banner activated");
		await loadBanners();
	}

	async function handleDelete(id: string) {
		if (!window.confirm("Delete this announcement banner?")) return;
		await api.delete(`/api/admin/academic/banners/${encodeURIComponent(id)}`);
		if (form.id === id) setForm(EMPTY_FORM);
		setToast("Banner deleted");
		await loadBanners();
	}

	return (
		<div className="gp-console-split">
			<Card title={`Announcements & Banners (${banners.length})`}>
				<div className="gp-stack">
					<div className="gp-between">
						<span className="gp-muted" style={{ fontSize: "0.86rem" }}>
							Shown in the Home page carousel when Active and within dates.
						</span>
						<Button type="button" onClick={() => setForm(EMPTY_FORM)}>
							+ New Banner
						</Button>
					</div>

					<div className="gp-console-list">
						{banners.map((b) => (
							<div
								key={b.id}
								className={`gp-console-list-item${form.id === b.id ? " is-active" : ""}`}
								onClick={() => selectForEdit(b)}
								role="button"
								tabIndex={0}
								onKeyDown={(e) => {
									if (e.key === "Enter" || e.key === " ") {
										e.preventDefault();
										selectForEdit(b);
									}
								}}
							>
								<div style={{ minWidth: 0 }}>
									<div className="gp-row" style={{ marginBottom: "0.25rem" }}>
										<Badge tone="primary">{b.category}</Badge>
										<Badge tone={b.active ? "success" : "neutral"}>{b.active ? "Active" : "Paused"}</Badge>
										{form.id === b.id && <Badge tone="warning">Editing</Badge>}
										<span className="gp-muted" style={{ fontSize: "0.78rem" }}>Priority: {b.priority}</span>
									</div>
									<strong style={{ display: "block" }}>{b.title}</strong>
									{(b.startDate || b.endDate) && (
										<span className="gp-muted" style={{ fontSize: "0.78rem" }}>
											{b.startDate || "Now"} → {b.endDate || "No expiry"}
										</span>
									)}
								</div>
								<div className="gp-row" onClick={(e) => e.stopPropagation()}>
									<Button type="button" onClick={() => void handleToggleActive(b)}>
										{b.active ? "Pause" : "Activate"}
									</Button>
									<Button type="button" variant="danger" onClick={() => void handleDelete(b.id)}>
										Delete
									</Button>
								</div>
							</div>
						))}
						{banners.length === 0 && <p className="gp-muted">No banners yet. Create one on the right.</p>}
					</div>
				</div>
			</Card>

			<Card title={form.id ? `Editing: ${form.title || "Selected Banner"}` : "Create New Banner"}>
				<form onSubmit={handleSave} className="gp-console-form">
					<div className="gp-form-section gp-form-section--blue">
						<span className="gp-form-section__title">Section 1 — Header &amp; Main Banner</span>
						<div className="gp-form-grid">
							<label className="gp-console-field">
								<span>Category</span>
								<input
									className="gp-input"
									value={form.category}
									onChange={(e) => setForm({ ...form, category: e.target.value.toUpperCase() })}
									placeholder="ANNOUNCEMENT / DATESHEET"
									required
								/>
							</label>
							<label className="gp-console-field">
								<span>Priority (Higher first)</span>
								<input
									className="gp-input"
									type="number"
									value={form.priority}
									onChange={(e) => setForm({ ...form, priority: Number(e.target.value) })}
								/>
							</label>
						</div>

						<label className="gp-console-field">
							<span>Title</span>
							<input
								className="gp-input"
								value={form.title}
								onChange={(e) => setForm({ ...form, title: e.target.value })}
								placeholder="e.g. June 2026 Exam Form Live"
								required
							/>
						</label>

						<label className="gp-console-field">
							<span>One-liner Summary</span>
							<textarea
								className="gp-input"
								rows={2}
								value={form.description}
								onChange={(e) => setForm({ ...form, description: e.target.value })}
								placeholder="Short one-line summary for Home banner & popup..."
								required
							/>
						</label>

						<div className="gp-form-grid">
							<label className="gp-console-field">
								<span>Illustration Preset</span>
								<select
									className="gp-select"
									value={IMAGE_PRESETS.some((p) => p.value === form.image) ? form.image : ""}
									onChange={(e) => setForm({ ...form, image: e.target.value })}
								>
									{IMAGE_PRESETS.map((p) => (
										<option key={p.value} value={p.value}>
											{p.label}
										</option>
									))}
									<option value="">Custom Image URL</option>
								</select>
							</label>

							<label className="gp-console-field">
								<span>Main Image Path / URL</span>
								<input
									className="gp-input"
									value={form.image}
									onChange={(e) => setForm({ ...form, image: e.target.value })}
									placeholder="/images/banners/banner-permission.svg"
								/>
							</label>
						</div>
					</div>

					<div className="gp-form-section gp-form-section--purple">
						<span className="gp-form-section__title">Section 2 — Popup Detail Info (Optional)</span>
						<label className="gp-console-field">
							<span>Detail Text (Plain text or &quot;- &quot; bullet points)</span>
							<textarea
								className="gp-input"
								rows={4}
								value={form.detailContent}
								onChange={(e) => setForm({ ...form, detailContent: e.target.value })}
								placeholder={"- Point 1\n- Point 2\nOr write a detailed paragraph..."}
							/>
						</label>

						<label className="gp-console-field">
							<span>Detail Image URL (Extra notice/datesheet image)</span>
							<input
								className="gp-input"
								value={form.detailImage}
								onChange={(e) => setForm({ ...form, detailImage: e.target.value })}
								placeholder="https://... or /images/..."
							/>
						</label>
					</div>

					<div className="gp-form-section gp-form-section--amber">
						<span className="gp-form-section__title">Section 0 &amp; CTA — Schedule &amp; Link (Optional)</span>
						<div className="gp-form-grid">
							<label className="gp-console-field">
								<span>Button Text</span>
								<input
									className="gp-input"
									value={form.buttonText}
									onChange={(e) => setForm({ ...form, buttonText: e.target.value })}
									placeholder="Leave blank if none"
								/>
							</label>
							<label className="gp-console-field">
								<span>Button URL</span>
								<input
									className="gp-input"
									value={form.buttonUrl}
									onChange={(e) => setForm({ ...form, buttonUrl: e.target.value })}
									placeholder="https://ignou.ac.in or /path"
								/>
							</label>
						</div>

						<label className="gp-console-field">
							<span>Start Date &amp; Time</span>
							<input
								className="gp-input"
								type="datetime-local"
								value={form.startDate}
								onChange={(e) => setForm({ ...form, startDate: e.target.value })}
							/>
						</label>
						<label className="gp-console-field">
							<span>End Date &amp; Time (Expiry)</span>
							<input
								className="gp-input"
								type="datetime-local"
								value={form.endDate}
								onChange={(e) => setForm({ ...form, endDate: e.target.value })}
							/>
						</label>
					</div>

					<div className="gp-form-section gp-form-section--green">
						<label className="gp-row" style={{ cursor: "pointer" }}>
							<input
								type="checkbox"
								checked={Boolean(form.active)}
								onChange={(e) => setForm({ ...form, active: e.target.checked })}
							/>
							<span>Active (visible on Home page)</span>
						</label>

						<div className="gp-row">
							<Button type="submit" variant="primary" disabled={saving}>
								{saving ? "Saving..." : form.id ? "Update Banner" : "Create Banner"}
							</Button>
							{form.id && (
								<Button type="button" onClick={() => setForm(EMPTY_FORM)}>
									Cancel Edit
								</Button>
							)}
						</div>
					</div>
				</form>
			</Card>

			<Toast message={toast} onDismiss={() => setToast(null)} />
		</div>
	);
}
