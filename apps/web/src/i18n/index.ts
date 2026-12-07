import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "./locales/en.json";
import hi from "./locales/hi.json";

export const UI_LANG_STORAGE_KEY = "gp_ui_lang";

const savedLang = typeof window !== "undefined" ? window.localStorage.getItem(UI_LANG_STORAGE_KEY) : null;

void i18n.use(initReactI18next).init({
	resources: {
		en: { translation: en },
		hi: { translation: hi }
	},
	lng: savedLang === "hi" ? "hi" : "en",
	fallbackLng: "en",
	interpolation: {
		escapeValue: false
	}
});

export function setAppUiLanguage(lang: "en" | "hi") {
	void i18n.changeLanguage(lang);
	if (typeof window !== "undefined") {
		window.localStorage.setItem(UI_LANG_STORAGE_KEY, lang);
	}
}

export default i18n;