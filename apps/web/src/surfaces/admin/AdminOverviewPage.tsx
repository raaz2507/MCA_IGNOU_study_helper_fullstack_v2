import { useEffect, useMemo, useState } from "react";
import { Badge, Button, Card, DataTable } from "@gyanpath/shared/ui";
import { api } from "../../core/api.js";

interface OverviewResponse {
	counts: Record<string, number>;
}

interface PageTrafficRow {
	pagePath: string;
	totalVisits: number;
	uniqueVisitors: number;
	guestVisits: number;
	loggedInVisits: number;
	lastVisitedAt: string;
}

interface TrafficResponse {
	uniqueVisitors: number;
	totalVisits: number;
	pages: PageTrafficRow[];
}

type TrafficSort = "visits" | "unique" | "latest";

interface AuditLogRow {
	id: string;
	actorId?: string | null;
	actorUsername?: string | null;
	actorName?: string | null;
	action: string;
	entityType: string;
	entityId: string | null;
	details?: Record<string, unknown> | null;
	createdAt: string;
}

function formatAuditDetails(row: AuditLogRow): string {
	if (row.details && typeof row.details === "object") {
		const parts = Object.entries(row.details)
			.filter(([, v]) => v !== null && v !== undefined && v !== "")
			.slice(0, 4)
			.map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`);
		if (parts.length > 0) return parts.join(" · ");
	}
	return row.entityId ? `ID: ${row.entityId.slice(0, 12)}...` : "—";
}

const KPI_LABELS: Record<string, string> = {
	users: "Users",
	programs: "Programs",
	subjects: "Subjects",
	studyMaterials: "Materials",
	papers: "Papers",
	questions: "Questions",
	visits: "Page Visits",
	feedback: "Feedback"
};

export function AdminOverviewPage() {
	const [counts, setCounts] = useState<Record<string, number>>({});
	const [traffic, setTraffic] = useState<TrafficResponse>({ uniqueVisitors: 0, totalVisits: 0, pages: [] });
	const [trafficSearch, setTrafficSearch] = useState("");
	const [trafficSort, setTrafficSort] = useState<TrafficSort>("visits");
	const [logs, setLogs] = useState<AuditLogRow[]>([]);
	const [limit, setLimit] = useState<15 | 50 | 100>(50);
	const [entityFilter, setEntityFilter] = useState("ALL");
	const [search, setSearch] = useState("");
	const [loading, setLoading] = useState(true);
	const [exporting, setExporting] = useState(false);

	const handleExportReport = async () => {
		setExporting(true);
		try {
			const report = await api.get<{
				generatedAt: string;
				overview: Record<string, number>;
				subjectCoverage: Array<{
					code: string;
					title: string;
					semester: number;
					type: string;
					status: string;
					questionBankEnabled: boolean;
					materialsCount: number;
					papersCount: number;
					lecturesCount: number;
					questionsCount: number;
				}>;
				repeatedQuestions: Array<{
					subjectCode: string;
					title: string;
					marks: number | null;
					appearanceCount: number;
					sessions: string[];
				}>;
			}>("/api/admin/system/report");
			const payload = {
				reportType: "GYANPATH_ACADEMIC_SUMMARY_REPORT",
				version: "2.0.0",
				...report
			};
			const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8;" });
			const url = URL.createObjectURL(blob);
			const a = document.createElement("a");
			a.href = url;
			a.download = `gyanpath-academic-report-${new Date().toISOString().slice(0, 10)}.json`;
			a.click();
			URL.revokeObjectURL(url);
		} finally {
			setExporting(false);
		}
	};

	const loadData = async (nextLimit = limit) => {
		setLoading(true);
		try {
			const [ov, tr, lg] = await Promise.all([
				api.get<OverviewResponse>("/api/admin/system/overview"),
				api.get<TrafficResponse>("/api/admin/system/traffic"),
				api.get<{ logs: AuditLogRow[] }>(`/api/admin/system/audit-logs?limit=${nextLimit}`)
			]);
			setCounts(ov.counts);
			setTraffic(tr);
			setLogs(lg.logs);
		} catch {
			// keep previous state on transient error
		} finally {
			setLoading(false);
		}
	};

	useEffect(() => {
		void loadData(limit);
	}, [limit]);

	const entityTypes = useMemo(() => {
		const set = new Set<string>();
		for (const row of logs) {
			if (row.entityType) set.add(row.entityType.toUpperCase());
		}
		return ["ALL", ...Array.from(set).sort()];
	}, [logs]);

	const filteredLogs = useMemo(() => {
		const q = search.trim().toLowerCase();
		return logs.filter((r) => {
			if (entityFilter !== "ALL" && r.entityType.toUpperCase() !== entityFilter) return false;
			if (q) {
				const hay = `${r.action} ${r.entityType} ${r.entityId ?? ""} ${r.actorUsername ?? ""} ${r.actorName ?? ""} ${JSON.stringify(r.details ?? "")}`.toLowerCase();
				if (!hay.includes(q)) return false;
			}
			return true;
		});
	}, [logs, entityFilter, search]);

	const sortedPages = useMemo(() => {
		const q = trafficSearch.trim().toLowerCase();
		const list = traffic.pages.filter((p) => !q || p.pagePath.toLowerCase().includes(q));
		return [...list].sort((a, b) => {
			if (trafficSort === "unique") return b.uniqueVisitors - a.uniqueVisitors || b.totalVisits - a.totalVisits;
			if (trafficSort === "latest") return b.lastVisitedAt.localeCompare(a.lastVisitedAt);
			return b.totalVisits - a.totalVisits;
		});
	}, [traffic.pages, trafficSearch, trafficSort]);

	return (
		<>
			<div className="gp-console-kpi-grid">
				<div className="gp-console-kpi">
					<span>Unique Visitors</span>
					<strong>{traffic.uniqueVisitors}</strong>
				</div>
				{Object.entries(counts).map(([key, value]) => (
					<div key={key} className="gp-console-kpi">
						<span>{KPI_LABELS[key] ?? key.toUpperCase()}</span>
						<strong>{value}</strong>
					</div>
				))}
			</div>

			<Card title={`Visited Pages (${sortedPages.length} pages · ${traffic.totalVisits} total visits)`}>
				<div style={{ display: "flex", flexWrap: "wrap", gap: "0.65rem", alignItems: "center", marginBottom: "0.85rem" }}>
					<input
						className="gp-input"
						style={{ flex: "1 1 220px" }}
						placeholder="Filter by page path (e.g. /question-bank, /progress)..."
						value={trafficSearch}
						onChange={(e) => setTrafficSearch(e.target.value)}
					/>
					<div className="gp-seg-group" role="group" aria-label="Sort Visited Pages">
						{(
							[
								["visits", "Most Visited"],
								["unique", "Unique Users"],
								["latest", "Latest"]
							] as const
						).map(([key, label]) => (
							<button
								key={key}
								type="button"
								className={`gp-seg-group__item ${trafficSort === key ? "is-active" : ""}`.trim()}
								onClick={() => setTrafficSort(key)}
							>
								{label}
							</button>
						))}
					</div>
				</div>

				<DataTable
					rows={sortedPages}
					getRowKey={(p) => p.pagePath}
					columns={[
						{ key: "path", header: "Page Path", render: (p) => <code>{p.pagePath}</code> },
						{ key: "visits", header: "Total Visits", render: (p) => <strong>{p.totalVisits}</strong> },
						{ key: "unique", header: "Unique Visitors", render: (p) => p.uniqueVisitors },
						{ key: "guest", header: "Guest (No Login)", render: (p) => p.guestVisits },
						{ key: "auth", header: "Logged-in", render: (p) => p.loggedInVisits },
						{ key: "last", header: "Last Visit", render: (p) => new Date(p.lastVisitedAt).toLocaleString() }
					]}
				/>
			</Card>

			<Card title={`Audit Logs (${filteredLogs.length}${loading ? " · Loading..." : ""})`}>
				<div style={{ display: "flex", flexWrap: "wrap", gap: "0.65rem", alignItems: "center", marginBottom: "0.85rem" }}>
					<input
						className="gp-input"
						style={{ flex: "1 1 220px" }}
						placeholder="Search action, entity, or ID..."
						value={search}
						onChange={(e) => setSearch(e.target.value)}
					/>

					<div className="gp-seg-group" role="group" aria-label="Filter by Entity">
						{entityTypes.map((et) => (
							<button
								key={et}
								type="button"
								className={`gp-seg-group__item ${entityFilter === et ? "is-active" : ""}`.trim()}
								onClick={() => setEntityFilter(et)}
							>
								{et}
							</button>
						))}
					</div>

					<div className="gp-seg-group" role="group" aria-label="Log Limit">
						{([15, 50, 100] as const).map((n) => (
							<button
								key={n}
								type="button"
								className={`gp-seg-group__item ${limit === n ? "is-active" : ""}`.trim()}
								onClick={() => setLimit(n)}
							>
								{n}
							</button>
						))}
					</div>

					<Button type="button" onClick={() => void loadData(limit)}>
						Refresh
					</Button>
					<Button type="button" onClick={() => void handleExportReport()} disabled={exporting}>
						{exporting ? "Exporting..." : "Export Academic Report (JSON)"}
					</Button>
				</div>

				<DataTable
					rows={filteredLogs}
					getRowKey={(r) => r.id}
					columns={[
						{ key: "action", header: "Action", render: (r) => <Badge tone="primary">{r.action}</Badge> },
						{
							key: "actor",
							header: "By",
							render: (r) => (
								<span>
									<strong>{r.actorName ?? r.actorUsername ?? "System"}</strong>
									{r.actorUsername ? <span style={{ color: "var(--gp-text-muted)", fontSize: "12px" }}> (@{r.actorUsername})</span> : null}
								</span>
							)
						},
						{
							key: "details",
							header: "What Changed",
							render: (r) => (
								<span>
									<strong>{r.entityType}:</strong> {formatAuditDetails(r)}
								</span>
							)
						},
						{ key: "date", header: "Time", render: (r) => new Date(r.createdAt).toLocaleString() }
					]}
				/>
			</Card>
		</>
	);
}
