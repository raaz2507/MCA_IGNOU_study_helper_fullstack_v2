import { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../../core/auth-context.js";
import {
	downloadAllProgressBackup,
	loadAllProgress,
	restoreProgressFromFile,
	type ConceptProgressEntry
} from "./qbank/qbank-progress.js";
import "./qbank/qbank.css";

export function BackupRestorePage() {
	const { user } = useAuth();
	const [items, setItems] = useState<ConceptProgressEntry[]>([]);
	const [loading, setLoading] = useState(true);
	const [statusMsg, setStatusMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
	const fileInputRef = useRef<HTMLInputElement | null>(null);

	const refresh = async () => {
		setLoading(true);
		try {
			const list = await loadAllProgress();
			setItems(list);
		} finally {
			setLoading(false);
		}
	};

	useEffect(() => {
		void refresh();
	}, [user?.id]);

	const summaryBySubject = useMemo(() => {
		const map = new Map<string, { subjectCode: string; revised: number; bookmarked: number; lastUpdated: string }>();
		for (const it of items) {
			const cur = map.get(it.subjectCode) ?? {
				subjectCode: it.subjectCode,
				revised: 0,
				bookmarked: 0,
				lastUpdated: it.updatedAt
			};
			if (it.revised) cur.revised += 1;
			if (it.bookmarked) cur.bookmarked += 1;
			if (it.updatedAt > cur.lastUpdated) cur.lastUpdated = it.updatedAt;
			map.set(it.subjectCode, cur);
		}
		return Array.from(map.values()).sort((a, b) => a.subjectCode.localeCompare(b.subjectCode));
	}, [items]);

	const totalRevised = useMemo(() => items.filter((i) => i.revised).length, [items]);
	const totalSaved = useMemo(() => items.filter((i) => i.bookmarked).length, [items]);

	return (
		<div className="gp-backup-page">
			<header className="gp-backup-hero">
				<h1>Backup &amp; Restore Progress</h1>
				<p>
					Export your Revised &amp; Bookmarked Question Bank progress as a portable JSON file, or restore a previous backup across devices.
				</p>
			</header>

			<div className="gp-stat-grid">
				<div className="gp-stat-card">
					<span className="gp-stat-label">Subjects Tracked</span>
					<strong className="gp-stat-value">{summaryBySubject.length}</strong>
					<span className="gp-stat-sub">With saved or revised topics</span>
				</div>
				<div className="gp-stat-card">
					<span className="gp-stat-label">Total Revised</span>
					<strong className="gp-stat-value">{totalRevised}</strong>
					<span className="gp-stat-sub">Concepts marked as revised</span>
				</div>
				<div className="gp-stat-card">
					<span className="gp-stat-label">Total Saved</span>
					<strong className="gp-stat-value">{totalSaved}</strong>
					<span className="gp-stat-sub">Bookmarked for quick review</span>
				</div>
				<div className="gp-stat-card">
					<span className="gp-stat-label">Sync Mode</span>
					<strong className="gp-stat-value" style={{ fontSize: "18px", paddingTop: "6px" }}>
						{user ? "Cloud SQLite + Local" : "Browser Local"}
					</strong>
					<span className="gp-stat-sub">
						{user ? `Signed in as ${user.username}` : "Sign in to sync across devices"}
					</span>
				</div>
			</div>

			{statusMsg && (
				<div className={`gp-backup-alert ${statusMsg.type === "err" ? "is-error" : "is-success"}`}>
					{statusMsg.text}
				</div>
			)}

			<div className="gp-chart-grid-2">
				<section className="gp-chart-card">
					<div className="gp-chart-head">
						<h3>Export Backup (.json)</h3>
						<span>Downloads all subjects</span>
					</div>
					<p style={{ margin: 0, fontSize: "13.5px", color: "var(--gp-muted)", lineHeight: 1.6 }}>
						Creates a lightweight JSON snapshot of all your Revised and Bookmarked concepts so you never lose your study progress even if you clear browser data.
					</p>
					<div>
						<button
							type="button"
							className="gp-btn gp-btn-primary"
							disabled={loading || items.length === 0}
							onClick={() => {
								downloadAllProgressBackup(items);
								setStatusMsg({ type: "ok", text: `Exported ${items.length} progress record(s) to JSON.` });
							}}
						>
							⬇ Download Backup JSON ({items.length})
						</button>
					</div>
				</section>

				<section className="gp-chart-card">
					<div className="gp-chart-head">
						<h3>Restore from Backup</h3>
						<span>Merges into local {user ? "& SQLite DB" : "storage"}</span>
					</div>
					<p style={{ margin: 0, fontSize: "13.5px", color: "var(--gp-muted)", lineHeight: 1.6 }}>
						Select a previously exported <code>.json</code> backup file. All valid Revised and Bookmark entries will be restored immediately.
					</p>
					<div>
						<button
							type="button"
							className="gp-btn"
							onClick={() => fileInputRef.current?.click()}
						>
							⬆ Select Backup File &amp; Restore
						</button>
						<input
							ref={fileInputRef}
							type="file"
							accept="application/json,.json"
							style={{ display: "none" }}
							onChange={async (e) => {
								const file = e.target.files?.[0];
								e.target.value = "";
								if (!file) return;
								try {
									const { restoredCount, subjectCount } = await restoreProgressFromFile(file);
									await refresh();
									setStatusMsg({
										type: "ok",
										text: `Restored ${restoredCount} item(s) across ${subjectCount} subject(s).`
									});
								} catch (err) {
									setStatusMsg({
										type: "err",
										text: err instanceof Error ? err.message : "Failed to restore backup file."
									});
								}
							}}
						/>
					</div>
				</section>
			</div>

			<section className="gp-chart-card">
				<div className="gp-chart-head">
					<h3>Subject-wise Stored Progress</h3>
					<span>{loading ? "Loading..." : `${summaryBySubject.length} subject(s)`}</span>
				</div>
				{summaryBySubject.length === 0 ? (
					<p style={{ margin: 0, fontSize: "13.5px", color: "var(--gp-muted)" }}>
						No revised or bookmarked concepts recorded yet. Open any Question Bank paper to start tracking your progress.
					</p>
				) : (
					<div className="gp-analytics-table-wrap">
						<table className="gp-analytics-table">
							<thead>
								<tr>
									<th>Subject</th>
									<th>Revised</th>
									<th>Saved / Bookmarked</th>
									<th>Last Updated</th>
								</tr>
							</thead>
							<tbody>
								{summaryBySubject.map((row) => (
									<tr key={row.subjectCode} style={{ cursor: "default" }}>
										<td style={{ fontWeight: 700 }}>{row.subjectCode}</td>
										<td>{row.revised}</td>
										<td>{row.bookmarked}</td>
										<td style={{ fontSize: "12px", color: "var(--gp-muted)" }}>
											{new Date(row.lastUpdated).toLocaleString()}
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				)}
			</section>
		</div>
	);
}
