import { Suspense, lazy } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Toaster } from "sonner";
import { AuthProvider } from "./core/auth-context.js";
import { ProgramProvider } from "./core/program-context.js";
import { RouteVisitTracker } from "./core/RouteVisitTracker.js";
import { AboutPage } from "./surfaces/student/AboutPage.js";
import { BackupRestorePage } from "./surfaces/student/BackupRestorePage.js";
import { HomePage } from "./surfaces/student/HomePage.js";
import { HtmlPaperViewerPage } from "./surfaces/student/HtmlPaperViewerPage.js";
import { LecturesPage } from "./surfaces/student/LecturesPage.js";
import { LoginPage } from "./surfaces/student/LoginPage.js";
import { PdfViewerPage } from "./surfaces/student/PdfViewerPage.js";
import { QuestionBankPage } from "./surfaces/student/QuestionBankPage.js";
import { ResourcesPage } from "./surfaces/student/ResourcesPage.js";
import { StudentLayout } from "./surfaces/student/StudentLayout.js";
import { StudentProgressPage } from "./surfaces/student/StudentProgressPage.js";
import { SubjectResourcesPage } from "./surfaces/student/SubjectResourcesPage.js";

const EditorRoutes = !__IS_MOBILE_TARGET__ ? lazy(() => import("./surfaces/editor/EditorRoutes.js")) : null;
const AdminRoutes = !__IS_MOBILE_TARGET__ ? lazy(() => import("./surfaces/admin/AdminRoutes.js")) : null;

export function App() {
	return (
		<AuthProvider>
			<ProgramProvider>
				<BrowserRouter>
					<Toaster position="bottom-right" richColors closeButton />
					<RouteVisitTracker />
					<Suspense fallback={<div className="gp-main">Loading...</div>}>
						<Routes>
							<Route element={<StudentLayout />}>
								<Route path="/" element={<HomePage />} />
								<Route path="/resources" element={<ResourcesPage />} />
								<Route path="/subjects/:subjectId" element={<SubjectResourcesPage />} />
								<Route path="/question-bank" element={<QuestionBankPage />} />
								<Route path="/progress" element={<StudentProgressPage />} />
								<Route path="/backup" element={<BackupRestorePage />} />
								<Route path="/about" element={<AboutPage />} />
								<Route path="/lectures" element={<LecturesPage />} />
								<Route path="/pdf-viewer" element={<PdfViewerPage />} />
								<Route path="/login" element={<LoginPage />} />
							</Route>

							<Route path="/html-viewer" element={<HtmlPaperViewerPage />} />

							{EditorRoutes && <Route path="/editor/*" element={<EditorRoutes />} />}
							{AdminRoutes && <Route path="/admin/*" element={<AdminRoutes />} />}

							<Route path="*" element={<Navigate to="/" replace />} />
						</Routes>
					</Suspense>
				</BrowserRouter>
			</ProgramProvider>
		</AuthProvider>
	);
}
