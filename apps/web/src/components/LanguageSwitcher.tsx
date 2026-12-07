import { useTranslation } from "react-i18next";
import { setAppUiLanguage } from "../i18n/index.js";

export function LanguageSwitcher() {
	const { i18n } = useTranslation();
	const current = i18n.language === "hi" ? "hi" : "en";

	return (
		<div className="gp-seg-group" role="group" aria-label="App UI Language">
			<button
				type="button"
				className={`gp-seg-group__item ${current === "en" ? "is-active" : ""}`.trim()}
				onClick={() => setAppUiLanguage("en")}
				aria-pressed={current === "en"}
			>
				EN
			</button>
			<button
				type="button"
				className={`gp-seg-group__item ${current === "hi" ? "is-active" : ""}`.trim()}
				onClick={() => setAppUiLanguage("hi")}
				aria-pressed={current === "hi"}
			>
				हिं
			</button>
		</div>
	);
}