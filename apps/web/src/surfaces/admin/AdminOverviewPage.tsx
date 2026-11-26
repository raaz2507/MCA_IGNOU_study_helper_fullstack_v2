import { useEffect, useState } from "react";
import { formatDate } from "@gyanpath/shared";
import { Card, DataTable } from "@gyanpath/shared/ui";
import { api } from "../../core/api.js";

interface OverviewResponse {
	counts: Record<string, number>;
}

interface AuditLogRow {
	id: string;
	action: string;
	entityType: string;
	entityId: string | null;
	createdAt: string;
}

export function AdminOverviewPage() {
	const [counts, setCounts] = useState<Record<string, number>>({});
	const [logs, setLogs] = useState<AuditLogRow[]>([]);

	useEffect(() => {
		Promise.all([
			api.get<OverviewResponse>("/api/admin/system/overview"),
			api.get<{ logs: AuditLogRow[] }>("/api/admin/system/audit-logs?limit=15")
		])
			.then(([ov, lg]) => {
				setCounts(ov.counts);
				setLogs(lg.logs);
			})
			.catch(() => undefined);
	}, []);

	return (
		<>
			<div className="gp-grid-fluid">
				{Object.entries(counts).map(([key, value]) => (
					<Card key={key} title={key.toUpperCase()}>
						<strong style={{ fontSize: "1.6rem" }}>{value}</strong>
					</Card>
				))}
			</div>

			<Card title="Recent Audit Logs">
				<DataTable
					rows={logs}
					getRowKey={(r) => r.id}
					columns={[
						{ key: "action", header: "Action", render: (r) => r.action },
						{ key: "entity", header: "Entity", render: (r) => `${r.entityType} ${r.entityId ?? ""}` },
						{ key: "date", header: "Time", render: (r) => formatDate(r.createdAt) }
					]}
				/>
			</Card>
		</>
	);
}
