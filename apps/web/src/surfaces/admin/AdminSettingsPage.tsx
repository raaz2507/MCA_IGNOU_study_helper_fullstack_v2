import { useEffect, useState, type FormEvent } from "react";
import { Button, Card, Toast } from "@gyanpath/shared/ui";
import { api } from "../../core/api.js";

interface FeatureFlagsState {
	questionBankEnabled: boolean;
	videoLecturesEnabled: boolean;
	emailVerificationRequired: boolean;
	enabledLanguages: string[];
}

interface ShareSettingsState {
	title: string;
	description: string;
	url: string;
}

export function AdminSettingsPage() {
	const [flags, setFlags] = useState<FeatureFlagsState>({
		questionBankEnabled: true,
		videoLecturesEnabled: true,
		emailVerificationRequired: false,
		enabledLanguages: ["en", "hi", "hinglish"]
	});
	const [share, setShare] = useState<ShareSettingsState>({
		title: "Share GyanPath",
		description: "Share GyanPath with fellow IGNOU MCA students.",
		url: ""
	});
	const [syncing, setSyncing] = useState(false);
	const [syncSummary, setSyncSummary] = useState<string | null>(null);
	const [toast, setToast] = useState<string | null>(null);

	useEffect(() => {
		api.get<{ flags: FeatureFlagsState }>("/api/admin/settings/feature-flags")
			.then((res) => setFlags(res.flags))
			.catch(() => undefined);
		api.get<{ settings: ShareSettingsState }>("/api/admin/settings/share")
			.then((res) => setShare(res.settings))
			.catch(() => undefined);
	}, []);

	async function saveFlags(e: FormEvent) {
		e.preventDefault();
		await api.put("/api/admin/settings/feature-flags", flags);
		setToast("Control plane feature flags saved.");
	}

	async function saveShareConfig(e: FormEvent) {
		e.preventDefault();
		try {
			await api.put("/api/admin/settings/share", share);
			setToast("Site Base URL & share settings saved.");
		} catch (err) {
			setToast(err instanceof Error ? err.message : "Failed to save Base URL settings");
		}
	}

	async function downloadBackup() {
		const backup = await api.get<Record<string, unknown>>("/api/admin/system/backup");
		const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
		const url = URL.createObjectURL(blob);
		const a = document.createElement("a");
		a.href = url;
		a.download = `gyanpath-v2-backup-${new Date().toISOString().slice(0, 10)}.json`;
		a.click();
		URL.revokeObjectURL(url);
		setToast("Database backup exported.");
	}

	async function syncAllQBank() {
		setSyncing(true);
		try {
			const res = await api.post<{ results: Array<{ subjectCode: string; syncedConcepts: number; syncedAnswers: number }> }>(
				"/api/admin/academic/qbank-sync-all",
				{}
			);
			const summary = res.results
				.map((r) => `${r.subjectCode}: ${r.syncedConcepts} concepts, ${r.syncedAnswers} answers`)
				.join(" · ");
			setSyncSummary(summary || "No Q-Bank subjects found to sync.");
			setToast("Q-Bank JSON content synced to SQLite.");
		} catch (err) {
			setToast(err instanceof Error ? err.message : "Failed to sync Q-Bank content.");
		} finally {
			setSyncing(false);
		}
	}

	return (
		<>
			<Card title="Admin Control Plane (Feature Flags)">
				<form onSubmit={saveFlags} style={{ display: "grid", gap: "0.75rem" }}>
					<label style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
						<input
							type="checkbox"
							checked={flags.questionBankEnabled}
							onChange={(e) => setFlags((f) => ({ ...f, questionBankEnabled: e.target.checked }))}
						/>
						Enable Question Bank
					</label>
					<label style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
						<input
							type="checkbox"
							checked={flags.videoLecturesEnabled}
							onChange={(e) => setFlags((f) => ({ ...f, videoLecturesEnabled: e.target.checked }))}
						/>
						Enable Video Lectures
					</label>
					<label style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
						<input
							type="checkbox"
							checked={flags.emailVerificationRequired}
							onChange={(e) => setFlags((f) => ({ ...f, emailVerificationRequired: e.target.checked }))}
						/>
						Require Email Verification
					</label>
					<div>
						<Button type="submit" variant="primary">Save Control Plane Flags</Button>
					</div>
				</form>
			</Card>

			<Card title="Site Base URL & Share Config">
				<form onSubmit={saveShareConfig} className="gp-console-form">
					<label className="gp-console-field">
						<span>Public Base URL (used for Share links across the entire site)</span>
						<input
							className="gp-input"
							value={share.url}
							onChange={(e) => setShare((s) => ({ ...s, url: e.target.value }))}
							placeholder="https://gyanpath.in (leave blank to auto-detect current host)"
						/>
					</label>
					<div className="gp-form-grid">
						<label className="gp-console-field">
							<span>Site Share Title</span>
							<input
								className="gp-input"
								value={share.title}
								onChange={(e) => setShare((s) => ({ ...s, title: e.target.value }))}
								required
							/>
						</label>
						<label className="gp-console-field">
							<span>Site Share Description</span>
							<input
								className="gp-input"
								value={share.description}
								onChange={(e) => setShare((s) => ({ ...s, description: e.target.value }))}
								required
							/>
						</label>
					</div>
					<div>
						<Button type="submit" variant="primary">Save Base URL</Button>
					</div>
				</form>
			</Card>

			<Card title="Content Sync &amp; Database Backup">
				<div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem", alignItems: "center" }}>
					<Button type="button" variant="primary" disabled={syncing} onClick={() => void syncAllQBank()}>
						{syncing ? "Syncing Q-Bank..." : "Sync All Q-Bank Content to SQLite"}
					</Button>
					<Button type="button" onClick={() => void downloadBackup()}>
						Export Database JSON Backup
					</Button>
				</div>
				{syncSummary && (
					<p style={{ margin: "0.75rem 0 0 0", fontSize: "0.875rem", color: "#15803d", fontWeight: 600 }}>
						{syncSummary}
					</p>
				)}
			</Card>
			<Toast message={toast} onDismiss={() => setToast(null)} />
		</>
	);
}
