import { useEffect, useState } from "react";
import { USER_ROLES, USER_STATUSES, formatDate, type UserRole, type UserStatus } from "@gyanpath/shared";
import { Badge, Card, DataTable, Toast } from "@gyanpath/shared/ui";
import { api } from "../../core/api.js";

interface AdminUserRow {
	id: string;
	username: string;
	displayName: string;
	role: UserRole;
	status: UserStatus;
	createdAt: string;
}

export function AdminUsersPage() {
	const [users, setUsers] = useState<AdminUserRow[]>([]);
	const [search, setSearch] = useState("");
	const [toast, setToast] = useState<string | null>(null);

	function loadUsers(query = search) {
		const qs = query ? `?search=${encodeURIComponent(query)}` : "";
		api.get<{ users: AdminUserRow[] }>(`/api/admin/users${qs}`)
			.then((res) => setUsers(res.users))
			.catch(() => undefined);
	}

	useEffect(() => {
		loadUsers("");
	}, []);

	async function changeRole(id: string, role: UserRole) {
		await api.patch(`/api/admin/users/${id}/role`, { role });
		setToast("User role updated.");
		loadUsers();
	}

	async function changeStatus(id: string, status: UserStatus) {
		await api.patch(`/api/admin/users/${id}/status`, { status });
		setToast("User status updated.");
		loadUsers();
	}

	return (
		<>
			<Card title="Users & Roles Management">
				<div style={{ display: "flex", gap: "0.5rem", marginBottom: "0.75rem", flexWrap: "wrap" }}>
					<input
						className="gp-input"
						placeholder="Search username or name..."
						value={search}
						onChange={(e) => {
							setSearch(e.target.value);
							loadUsers(e.target.value);
						}}
					/>
				</div>
				<DataTable
					rows={users}
					getRowKey={(u) => u.id}
					columns={[
						{ key: "user", header: "User", render: (u) => <strong>{u.username}</strong> },
						{ key: "name", header: "Display Name", render: (u) => u.displayName },
						{
							key: "role",
							header: "Role",
							render: (u) => (
								<select className="gp-select" value={u.role} onChange={(e) => void changeRole(u.id, e.target.value as UserRole)}>
									{USER_ROLES.map((r) => (
										<option key={r} value={r}>{r}</option>
									))}
								</select>
							)
						},
						{
							key: "status",
							header: "Status",
							render: (u) => (
								<select className="gp-select" value={u.status} onChange={(e) => void changeStatus(u.id, e.target.value as UserStatus)}>
									{USER_STATUSES.map((s) => (
										<option key={s} value={s}>{s}</option>
									))}
								</select>
							)
						},
						{ key: "joined", header: "Joined", render: (u) => <Badge>{formatDate(u.createdAt)}</Badge> }
					]}
				/>
			</Card>
			<Toast message={toast} onDismiss={() => setToast(null)} />
		</>
	);
}
