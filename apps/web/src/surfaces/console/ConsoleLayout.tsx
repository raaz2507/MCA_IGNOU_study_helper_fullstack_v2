import "../../styles/console-layout.css";
import { NavLink, Navigate, Outlet, useLocation } from "react-router-dom";
import { UserRole } from "@gyanpath/shared";
import { Badge, Button, ThemeSwitcher } from "@gyanpath/shared/ui";
import { useAuth } from "../../core/auth-context.js";

export interface ConsoleNavItem {
	to: string;
	label: string;
	end?: boolean;
	section?: string;
}

function groupNavSections(items: ConsoleNavItem[]): Array<{ key: string; items: ConsoleNavItem[] }> {
	const groups: Array<{ key: string; items: ConsoleNavItem[] }> = [];
	const byKey = new Map<string, ConsoleNavItem[]>();

	for (const item of items) {
		const key = item.section || "__default";
		let list = byKey.get(key);
		if (!list) {
			list = [];
			byKey.set(key, list);
			groups.push({ key, items: list });
		}
		list.push(item);
	}
	return groups;
}

export interface ConsoleLayoutProps {
	title: string;
	allowedRoles: UserRole[];
	navItems: ConsoleNavItem[];
}

export function ConsoleLayout({ title, allowedRoles, navItems }: ConsoleLayoutProps) {
	const { user, loading, logout } = useAuth();
	const location = useLocation();

	if (loading) return <div className="gp-main">Checking permissions...</div>;
	if (!user || !allowedRoles.includes(user.role)) {
		return <Navigate to="/login" replace />;
	}

	const isEditor = location.pathname.startsWith("/editor");
	const isAdmin = location.pathname.startsWith("/admin");

	return (
		<div className="gp-console">
			<div className="gp-console__top-card">
				<header className="gp-console__topbar">
					<div className="gp-console__brand">
						<img className="gp-console__logo" src="/images/brand/site-logo.png" alt="GyanPath" />
						<div className="gp-console__title-group">
							<strong>{title}</strong>
							<span className="gp-console__subtitle">{user.displayName}</span>
						</div>
						<Badge tone="primary">{user.role}</Badge>
					</div>

					<nav className="gp-seg-group gp-console__switcher" aria-label="Switch workspace">
						<NavLink to="/" className="gp-seg-group__item">
							Student Site
						</NavLink>
						<NavLink to="/editor" className={`gp-seg-group__item ${isEditor ? "is-active" : ""}`.trim()}>
							Editor Studio
						</NavLink>
						{user.role === UserRole.ADMIN && (
							<NavLink to="/admin" className={`gp-seg-group__item ${isAdmin ? "is-active" : ""}`.trim()}>
								Admin Console
							</NavLink>
						)}
					</nav>

					<div className="gp-console__actions">
						<ThemeSwitcher />
						<Button type="button" onClick={() => void logout()}>
							Logout
						</Button>
					</div>
				</header>

				<nav className="gp-subnav" aria-label={title}>
					<div className="gp-subnav__inner">
						{groupNavSections(navItems).map((group) => (
							<div key={group.key} className="gp-subnav__section">
								{group.items.map((item) => (
									<NavLink
										key={item.to}
										to={item.to}
										end={item.end}
										className={({ isActive }) => (isActive ? "active" : "")}
									>
										{item.label}
									</NavLink>
								))}
							</div>
						))}
					</div>
				</nav>
			</div>

			<main className="gp-console__main">
				<Outlet />
			</main>
		</div>
	);
}
