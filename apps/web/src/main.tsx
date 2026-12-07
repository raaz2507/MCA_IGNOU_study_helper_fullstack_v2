import "./i18n/index.js";
import "@gyanpath/shared/styles/tokens.css";
import "@gyanpath/shared/styles/ui.css";
import "./styles/student-layout.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.js";

createRoot(document.getElementById("root")!).render(
	<StrictMode>
		<App />
	</StrictMode>
);
