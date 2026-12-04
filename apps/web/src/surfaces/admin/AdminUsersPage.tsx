import { useEffect, useMemo, useState } from "react";
import { USER_ROLES, USER_STATUSES, formatDate, type UserRole, type UserStatus } from "@gyanpath/shared";
import { Badge, Card, DataTable, Toast } from "@gyanpath/shared/ui";
import { api } from "../../core/api.js";
import { useAuth } from "../../core/auth-context.js";

interface AdminUserRow {
	id: string;
	username: string;
	displayName: string;
	role: UserRole;
	status: UserStatus;
	createdAt: string;
}

export function AdminUsersPage() {
	const { user: currentUser } = useAuth();
	const [users, setUsers] = useState<AdminUserRow[]>([]);
	const [search, setSearch] = useState("");
	const [roleFilter, setRoleFilter] = useState<"ALL" | UserRole>("ALL");
	const [statusFilter, setStatusFilter] = useState<"ALL" | UserStatus>("ALL");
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

	const filteredUsers = useMemo(() => {
		return users.filter((u) => {
			if (roleFilter !== "ALL" && u.role !== roleFilter) return false;
			if (statusFilter !== "ALL" && u.status !== statusFilter) return false;
			return true;
		});
	}, [users, roleFilter, statusFilter]);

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
			<Card title={`Users & Roles Management (${filteredUsers.length})`}>
				<div style={{ display: "flex", gap: "0.65rem", marginBottom: "0.85rem", flexWrap: "wrap", alignItems: "center" }}>
					<input
						className="gp-input"
						style={{ flex: "1 1 220px" }}
						placeholder="Search username or name..."
						value={search}
						onChange={(e) => {
							setSearch(e.target.value);
							loadUsers(e.target.value);
						}}
					/>

					<div className="gp-seg-group" role="group" aria-label="Filter by Role">
						{(["ALL", ...USER_ROLES] as const).map((r) => (
							<button
								key={r}
								type="button"
								className={`gp-seg-group__item ${roleFilter === r ? "is-active" : ""}`.trim()}
								onClick={() => setRoleFilter(r)}
							>
								{r}
							</button>
						))}
					</div>

					<div className="gp-seg-group" role="group" aria-label="Filter by Status">
						{(["ALL", ...USER_STATUSES] as const).map((s) => (
							<button
								key={s}
								type="button"
								className={`gp-seg-group__item ${statusFilter === s ? "is-active" : ""}`.trim()}
								onClick={() => setStatusFilter(s)}
							>
								{s}
							</button>
						))}
					</div>
				</div>

				<DataTable
					rows={filteredUsers}
					getRowKey={(u) => u.id}
					columns={[
						{
							key: "user",
							header: "User",
							render: (u) => (
								<span>
									<strong>{u.username}</strong>
									{currentUser?.id === u.id && (
										<span style={{ marginLeft: "6px", fontSize: "11px", color: "var(--gp-primary)", fontWeight: 700 }}>
											(You)
										</span>
									)}
								</span>
							)
						},
						{ key: "name", header: "Display Name", render: (u) => u.displayName },
						{
							key: "role",
							header: "Role",
							render: (u) => {
								const isSelf = currentUser?.id === u.id;
								return (
									<select
										className="gp-select"
										value={u.role}
										disabled={isSelf}
										title={isSelf ? "You cannot change your own role" : "Change role"}
										onChange={(e) => void changeRole(u.id, e.target.value as UserRole)}
									>
										{USER_ROLES.map((r) => (
											<option key={r} value={r}>
												{r}
											</option>
										))}
									</select>
								);
							}
						},
						{
							key: "status",
							header: "Status",
							render: (u) => {
								const isSelf = currentUser?.id === u.id;
								return (
									<select
										className="gp-select"
										value={u.status}
										disabled={isSelf}
										title={isSelf ? "You cannot suspend yourself" : "Change status"}
										onChange={(e) => void changeStatus(u.id, e.target.value as UserStatus)}
									>
										{USER_STATUSES.map((s) => (
											<option key={s} value={s}>
												{s}
											</option>
										))}
									</select>
								);
							}
						},
						{ key: "joined", header: "Joined", render: (u) => <Badge>{formatDate(u.createdAt)}</Badge> }
					]}
				/>
			</Card>
			<Toast message={toast} onDismiss={() => setToast(null)} />
		</>
	);
}
