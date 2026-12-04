import { useEffect, useRef, useState } from "react";
import * as pdfjsLib from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfCanvasViewerProps {
	src: string;
	title?: string;
	paneRef?: React.RefObject<HTMLDivElement | null>;
	onScroll?: (e: React.UIEvent<HTMLDivElement>) => void;
}

interface PageSlot {
	pageNumber: number;
	width: number;
	height: number;
}

const PDF_CACHE_NAME = "gp-pdf-cache-v1";

function buildViewerStreamUrl(src: string): string {
	const separator = src.includes("?") ? "&" : "?";
	return `${src}${separator}viewer=1`;
}

async function loadPdfDocument(src: string): Promise<pdfjsLib.PDFDocumentProxy> {
	const viewerUrl = buildViewerStreamUrl(src);
	if ("caches" in window) {
		try {
			const res = await fetch(viewerUrl, { credentials: "include" });
			if (res.ok) {
				const cache = await caches.open(PDF_CACHE_NAME);
				await cache.put(src, res.clone());
				const buf = await res.arrayBuffer();
				return pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
			}
		} catch {
			// Offline or network error — try local Cache API
		}

		try {
			const cache = await caches.open(PDF_CACHE_NAME);
			const cached = await cache.match(src);
			if (cached) {
				const buf = await cached.arrayBuffer();
				return pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
			}
		} catch {
			// Ignore cache read error
		}

		if (!navigator.onLine) {
			throw new Error("Offline: open this PDF once while online to cache it for offline reading.");
		}
	}

	const res = await fetch(viewerUrl, { credentials: "include" });
	if (!res.ok) {
		throw new Error(`Unexpected server response (${res.status}) while retrieving PDF.`);
	}
	const buf = await res.arrayBuffer();
	return pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
}

export function PdfCanvasViewer({ src, title, paneRef, onScroll }: PdfCanvasViewerProps) {
	const localRef = useRef<HTMLDivElement | null>(null);
	const scrollElRef = paneRef ?? localRef;
	const [pageSlots, setPageSlots] = useState<PageSlot[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [layoutWidth, setLayoutWidth] = useState<number>(0);
	const pdfDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
	const renderedPagesRef = useRef<Set<number>>(new Set());
	const renderTasksRef = useRef<Map<number, pdfjsLib.RenderTask>>(new Map());
	const canvasRefs = useRef<Map<number, HTMLCanvasElement>>(new Map());
	const wrapperRefs = useRef<Map<number, HTMLDivElement>>(new Map());

	useEffect(() => {
		const el = scrollElRef.current;
		if (!el) return;
		const updateWidth = () => {
			const next = Math.max(el.clientWidth - 32, 280);
			setLayoutWidth((prev) => (Math.abs(prev - next) > 8 ? next : prev));
		};
		updateWidth();
		const ro = new ResizeObserver(updateWidth);
		ro.observe(el);
		return () => ro.disconnect();
	}, [scrollElRef]);

	useEffect(() => {
		let cancelled = false;
		setLoading(true);
		setError(null);
		setPageSlots([]);
		renderedPagesRef.current.clear();
		for (const task of renderTasksRef.current.values()) {
			task.cancel();
		}
		renderTasksRef.current.clear();

		loadPdfDocument(src)
			.then(async (doc) => {
				if (cancelled) {
					await doc.cleanup();
					return;
				}
				pdfDocRef.current = doc;
				const containerWidth = layoutWidth || Math.max((scrollElRef.current?.clientWidth ?? 800) - 32, 280);
				const firstPage = await doc.getPage(1);
				if (cancelled) return;
				const baseViewport = firstPage.getViewport({ scale: 1 });
				const fitScale = Math.min(containerWidth / baseViewport.width, 1.8);

				const slots: PageSlot[] = [];
				for (let i = 1; i <= doc.numPages; i++) {
					const p = i === 1 ? firstPage : await doc.getPage(i);
					if (cancelled) return;
					const vp = p.getViewport({ scale: fitScale });
					slots.push({ pageNumber: i, width: vp.width, height: vp.height });
				}
				setPageSlots(slots);
				setLoading(false);
			})
			.catch((err) => {
				if (cancelled) return;
				setError(err instanceof Error ? err.message : "Failed to load PDF");
				setLoading(false);
			});

		return () => {
			cancelled = true;
			if (pdfDocRef.current) {
				pdfDocRef.current.cleanup().catch(() => undefined);
				pdfDocRef.current = null;
			}
		};
	}, [src, scrollElRef]);

	useEffect(() => {
		const doc = pdfDocRef.current;
		if (!doc || !layoutWidth || pageSlots.length === 0) return;
		let cancelled = false;

		(async () => {
			renderedPagesRef.current.clear();
			for (const task of renderTasksRef.current.values()) {
				task.cancel();
			}
			renderTasksRef.current.clear();

			const firstPage = await doc.getPage(1);
			if (cancelled) return;
			const baseViewport = firstPage.getViewport({ scale: 1 });
			const fitScale = Math.min(layoutWidth / baseViewport.width, 1.8);

			const slots: PageSlot[] = [];
			for (let i = 1; i <= doc.numPages; i++) {
				const p = i === 1 ? firstPage : await doc.getPage(i);
				if (cancelled) return;
				const vp = p.getViewport({ scale: fitScale });
				slots.push({ pageNumber: i, width: vp.width, height: vp.height });
			}
			if (!cancelled) setPageSlots(slots);
		})().catch(() => undefined);

		return () => {
			cancelled = true;
		};
	}, [layoutWidth]);

	useEffect(() => {
		const rootEl = scrollElRef.current;
		const doc = pdfDocRef.current;
		if (!rootEl || !doc || pageSlots.length === 0) return;

		const renderPage = async (pageNumber: number) => {
			if (renderedPagesRef.current.has(pageNumber) || !pdfDocRef.current) return;
			const canvas = canvasRefs.current.get(pageNumber);
			if (!canvas) return;
			renderedPagesRef.current.add(pageNumber);

			try {
				const page = await pdfDocRef.current.getPage(pageNumber);
				const slot = pageSlots[pageNumber - 1];
				if (!slot) return;
				const baseVp = page.getViewport({ scale: 1 });
				const scale = slot.width / baseVp.width;
				const dpr = Math.min(window.devicePixelRatio || 1, 2);
				const viewport = page.getViewport({ scale: scale * dpr });

				canvas.width = Math.floor(viewport.width);
				canvas.height = Math.floor(viewport.height);
				canvas.style.width = `${slot.width}px`;
				canvas.style.height = `${slot.height}px`;

				const ctx = canvas.getContext("2d");
				if (!ctx) return;

				const task = page.render({ canvasContext: ctx, viewport, canvas });
				renderTasksRef.current.set(pageNumber, task);
				await task.promise;
				renderTasksRef.current.delete(pageNumber);
			} catch {
				renderedPagesRef.current.delete(pageNumber);
			}
		};

		const observer = new IntersectionObserver(
			(entries) => {
				for (const entry of entries) {
					if (!entry.isIntersecting) continue;
					const pageNum = Number((entry.target as HTMLElement).dataset.pageNumber);
					if (pageNum) renderPage(pageNum);
				}
			},
			{ root: rootEl, rootMargin: "600px 0px" }
		);

		for (const el of wrapperRefs.current.values()) {
			observer.observe(el);
		}

		return () => observer.disconnect();
	}, [pageSlots, scrollElRef]);

	return (
		<div ref={scrollElRef} className="gp-pdf-scroll-pane" onScroll={onScroll} aria-label={title || "PDF document"}>
			{loading && <div className="gp-pdf-status">Loading PDF...</div>}
			{error && <div className="gp-pdf-status gp-pdf-status--error">{error}</div>}
			{!loading && !error && (
				<div className="gp-pdf-pages">
					{pageSlots.map((slot) => (
						<div
							key={slot.pageNumber}
							data-page-number={slot.pageNumber}
							ref={(el) => {
								if (el) wrapperRefs.current.set(slot.pageNumber, el);
								else wrapperRefs.current.delete(slot.pageNumber);
							}}
							className="gp-pdf-page-wrap"
							style={{ width: `${slot.width}px`, height: `${slot.height}px` }}
						>
							<canvas
								ref={(el) => {
									if (el) canvasRefs.current.set(slot.pageNumber, el);
									else canvasRefs.current.delete(slot.pageNumber);
								}}
								className="gp-pdf-page-canvas"
							/>
						</div>
					))}
				</div>
			)}
		</div>
	);
}
