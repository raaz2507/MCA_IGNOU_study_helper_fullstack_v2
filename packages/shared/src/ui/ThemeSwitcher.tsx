import { useEffect, useState } from "react";

export type AppTheme = "light" | "dark" | "sepia" | "pink" | "sky";
const THEMES: Array<{ id: AppTheme; label: string }> = [
	{ id: "light", label: "Light" },
	{ id: "dark", label: "Dark" },
	{ id: "sepia", label: "Sepia" },
	{ id: "pink", label: "Pink" },
	{ id: "sky", label: "Sky Blue" }
];
const STORAGE_KEY = "gyanpath-theme";

export function applyTheme(theme: AppTheme) {
	document.documentElement.dataset.theme = theme;
	localStorage.setItem(STORAGE_KEY, theme);
}

export function ThemeSwitcher() {
	const [theme, setTheme] = useState<AppTheme>(() => {
		const saved = localStorage.getItem(STORAGE_KEY) as AppTheme | null;
		return saved && THEMES.some((t) => t.id === saved) ? saved : "light";
	});

	useEffect(() => {
		applyTheme(theme);
	}, [theme]);

	return (
		<div className="gp-theme-group" role="group" aria-label="Choose theme">
			<span className="gp-theme-group__label">Theme</span>
			{THEMES.map((t) => (
				<button
					key={t.id}
					type="button"
					className={`gp-theme-group__item ${theme === t.id ? "is-active" : ""}`.trim()}
					onClick={() => setTheme(t.id)}
					aria-pressed={theme === t.id}
				>
					{t.label}
				</button>
			))}
		</div>
	);
}
