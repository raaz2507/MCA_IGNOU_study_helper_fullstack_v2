import { Route, Routes } from "react-router-dom";
import { UserRole } from "@gyanpath/shared";
import { ConsoleLayout } from "../console/ConsoleLayout.js";
import { AdminFeedbackPage } from "./AdminFeedbackPage.js";
import { AdminOverviewPage } from "./AdminOverviewPage.js";
import { AdminSettingsPage } from "./AdminSettingsPage.js";
import { AdminUsersPage } from "./AdminUsersPage.js";

const ADMIN_NAV = [
	{ to: "/admin", label: "Overview & Logs", end: true },
	{ to: "/admin/users", label: "Users & Roles" },
	{ to: "/admin/feedback", label: "Feedback" },
	{ to: "/admin/settings", label: "Control Plane & Backup" }
];

export default function AdminRoutes() {
	return (
		<Routes>
			<Route element={<ConsoleLayout title="Admin Console" allowedRoles={[UserRole.ADMIN]} navItems={ADMIN_NAV} />}>
				<Route index element={<AdminOverviewPage />} />
				<Route path="users" element={<AdminUsersPage />} />
				<Route path="feedback" element={<AdminFeedbackPage />} />
				<Route path="settings" element={<AdminSettingsPage />} />
			</Route>
		</Routes>
	);
}
