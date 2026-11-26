import { useEffect, useState, type FormEvent } from "react";
import { Button, Card, Toast } from "@gyanpath/shared/ui";
import { api } from "../../core/api.js";

interface FeatureFlagsState {
	questionBankEnabled: boolean;
	videoLecturesEnabled: boolean;
	emailVerificationRequired: boolean;
	enabledLanguages: string[];
}

export function AdminSettingsPage() {
	const [flags, setFlags] = useState<FeatureFlagsState>({
		questionBankEnabled: true,
		videoLecturesEnabled: true,
		emailVerificationRequired: false,
		enabledLanguages: ["en", "hi", "hinglish"]
	});
	const [toast, setToast] = useState<string | null>(null);

	useEffect(() => {
		api.get<{ flags: FeatureFlagsState }>("/api/admin/settings/feature-flags")
			.then((res) => setFlags(res.flags))
			.catch(() => undefined);
	}, []);

	async function saveFlags(e: FormEvent) {
		e.preventDefault();
		await api.put("/api/admin/settings/feature-flags", flags);
		setToast("Control plane feature flags saved.");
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

			<Card title="Database Backup (JSON Export)">
				<Button type="button" onClick={() => void downloadBackup()}>
					Export JSON Backup
				</Button>
			</Card>
			<Toast message={toast} onDismiss={() => setToast(null)} />
		</>
	);
}
