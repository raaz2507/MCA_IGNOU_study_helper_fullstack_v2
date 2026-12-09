import { Route, Routes } from "react-router-dom";
import { UserRole } from "@gyanpath/shared";
import { ConsoleLayout } from "../console/ConsoleLayout.js";
import { EditorBannersPage } from "./EditorBannersPage.js";
import { EditorCatalogPage } from "./EditorCatalogPage.js";
import { EditorConceptsPage } from "./EditorConceptsPage.js";
import { EditorLecturesPage } from "./EditorLecturesPage.js";
import { EditorMaterialsPage } from "./EditorMaterialsPage.js";
import { EditorQuestionsPage } from "./EditorQuestionsPage.js";

const EDITOR_NAV = [
	{ to: "/editor/catalog", label: "Programs & Subjects", section: "Catalog" },
	{ to: "/editor/concepts", label: "Question Grouping", section: "Content" },
	{ to: "/editor/questions", label: "Answer Studio", section: "Content" },
	{ to: "/editor/lectures", label: "Video Lectures", section: "Content" },
	{ to: "/editor", label: "Books PDF & PYQ", end: true, section: "Content" },
	{ to: "/editor/banners", label: "Banners & Notices", section: "Notices" }
];

export default function EditorRoutes() {
	return (
		<Routes>
			<Route element={<ConsoleLayout title="Editor Studio" allowedRoles={[UserRole.EDITOR, UserRole.ADMIN]} navItems={EDITOR_NAV} />}>
				<Route index element={<EditorMaterialsPage />} />
				<Route path="catalog" element={<EditorCatalogPage />} />
				<Route path="concepts" element={<EditorConceptsPage />} />
				<Route path="banners" element={<EditorBannersPage />} />
				<Route path="questions" element={<EditorQuestionsPage />} />
				<Route path="lectures" element={<EditorLecturesPage />} />
			</Route>
		</Routes>
	);
}
