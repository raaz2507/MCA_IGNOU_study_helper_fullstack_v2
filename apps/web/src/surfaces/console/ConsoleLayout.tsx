import "../../styles/console-layout.css";
import { NavLink, Navigate, Outlet } from "react-router-dom";
import type { UserRole } from "@gyanpath/shared";
import { Badge, Button, ThemeSwitcher } from "@gyanpath/shared/ui";
import { useAuth } from "../../core/auth-context.js";

export interface ConsoleNavItem {
	to: string;
	label: string;
	end?: boolean;
}

export interface ConsoleLayoutProps {
	title: string;
	allowedRoles: UserRole[];
	navItems: ConsoleNavItem[];
}

export function ConsoleLayout({ title, allowedRoles, navItems }: ConsoleLayoutProps) {
	const { user, loading, logout } = useAuth();

	if (loading) return <div className="gp-main">Checking permissions...</div>;
	if (!user || !allowedRoles.includes(user.role)) {
		return <Navigate to="/login" replace />;
	}

	return (
		<div className="gp-console">
			<header className="gp-console__topbar">
				<div style={{ display: "flex", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
					<strong>{title}</strong>
					<Badge tone="primary">{user.role}</Badge>
					<NavLink to="/" className="gp-btn">
						← Student Site
					</NavLink>
				</div>
				<div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
					<ThemeSwitcher />
					<Button type="button" onClick={() => void logout()}>
						Logout
					</Button>
				</div>
			</header>

			<div className="gp-console__body">
				<aside className="gp-console__sidebar" aria-label={title}>
					{navItems.map((item) => (
						<NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => (isActive ? "active" : "")}>
							{item.label}
						</NavLink>
					))}
				</aside>
				<main className="gp-console__main">
					<Outlet />
				</main>
			</div>
		</div>
	);
}
