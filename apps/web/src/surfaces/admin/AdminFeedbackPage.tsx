import { useEffect, useMemo, useState } from "react";
import { Badge, Button, Card, DataTable } from "@gyanpath/shared/ui";
import { api } from "../../core/api.js";

interface FeedbackRow {
	id: string;
	mood: string;
	message: string;
	pagePath: string;
	createdAt: string;
}

export function AdminFeedbackPage() {
	const [rows, setRows] = useState<FeedbackRow[]>([]);
	const [search, setSearch] = useState("");
	const [loading, setLoading] = useState(true);

	const loadFeedback = async () => {
		setLoading(true);
		try {
			const res = await api.get<{ feedback: FeedbackRow[] }>("/api/admin/system/feedback?limit=100");
			setRows(res.feedback);
		} catch {
			// keep existing rows
		} finally {
			setLoading(false);
		}
	};

	useEffect(() => {
		void loadFeedback();
	}, []);

	const filtered = useMemo(() => {
		const q = search.trim().toLowerCase();
		if (!q) return rows;
		return rows.filter((r) => `${r.mood} ${r.message} ${r.pagePath}`.toLowerCase().includes(q));
	}, [rows, search]);

	return (
		<Card title={`Student Feedback & Ratings (${filtered.length}${loading ? " · Loading..." : ""})`}>
			<div style={{ display: "flex", gap: "0.65rem", flexWrap: "wrap", alignItems: "center", marginBottom: "0.85rem" }}>
				<input
					className="gp-input"
					style={{ flex: "1 1 240px" }}
					placeholder="Search feedback message or rating..."
					value={search}
					onChange={(e) => setSearch(e.target.value)}
				/>
				<Button type="button" onClick={() => void loadFeedback()}>
					Refresh
				</Button>
			</div>

			<DataTable
				rows={filtered}
				getRowKey={(r) => r.id}
				columns={[
					{ key: "mood", header: "Rating / Type", render: (r) => <Badge tone="primary">{r.mood}</Badge> },
					{ key: "message", header: "Message", render: (r) => r.message },
					{ key: "page", header: "Page", render: (r) => <code>{r.pagePath}</code> },
					{ key: "date", header: "Time", render: (r) => new Date(r.createdAt).toLocaleString() }
				]}
			/>
		</Card>
	);
}
