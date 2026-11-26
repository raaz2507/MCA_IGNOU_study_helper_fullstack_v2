import { Route, Routes } from "react-router-dom";
import { UserRole } from "@gyanpath/shared";
import { ConsoleLayout } from "../console/ConsoleLayout.js";
import { EditorLecturesPage } from "./EditorLecturesPage.js";
import { EditorMaterialsPage } from "./EditorMaterialsPage.js";
import { EditorQuestionsPage } from "./EditorQuestionsPage.js";

const EDITOR_NAV = [
	{ to: "/editor", label: "Study Materials", end: true },
	{ to: "/editor/questions", label: "Question Bank" },
	{ to: "/editor/lectures", label: "Video Lectures" }
];

export default function EditorRoutes() {
	return (
		<Routes>
			<Route element={<ConsoleLayout title="Editor Studio" allowedRoles={[UserRole.EDITOR, UserRole.ADMIN]} navItems={EDITOR_NAV} />}>
				<Route index element={<EditorMaterialsPage />} />
				<Route path="questions" element={<EditorQuestionsPage />} />
				<Route path="lectures" element={<EditorLecturesPage />} />
			</Route>
		</Routes>
	);
}
