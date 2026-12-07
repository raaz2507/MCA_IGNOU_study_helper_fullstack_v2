import { useEffect, useState } from "react";

export function useHtmlPaperDoc(paperPath: string) {
	const [htmlDoc, setHtmlDoc] = useState<string>("");
	const [loading, setLoading] = useState<boolean>(false);
	const [error, setError] = useState<string>("");

	useEffect(() => {
		if (!paperPath) {
			setHtmlDoc("");
			setError("");
			return;
		}
		const controller = new AbortController();
		const baseUrl = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/+$/, "");
		const url = `${baseUrl}/api/catalog/html-paper?src=${encodeURIComponent(paperPath)}`;

		setLoading(true);
		setError("");
		fetch(url, { signal: controller.signal })
			.then(async (res) => {
				if (!res.ok) throw new Error(`Failed to load HTML paper (${res.status})`);
				return res.text();
			})
			.then((text) => {
				setHtmlDoc(text);
				setLoading(false);
			})
			.catch((err: unknown) => {
				if (err instanceof DOMException && err.name === "AbortError") return;
				setError(err instanceof Error ? err.message : "Failed to load HTML paper");
				setLoading(false);
			});

		return () => controller.abort();
	}, [paperPath]);

	return { htmlDoc, loading, error };
}
