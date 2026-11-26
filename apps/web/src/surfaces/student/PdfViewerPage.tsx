import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Card } from "@gyanpath/shared/ui";

function parsePdfMetaFromSrc(src: string): { fileTitle: string; subjectCode: string | null } {
	const cleaned = decodeURIComponent(src);
	const rawName = cleaned.split("/").pop() || "Study Document";
	const fileTitle = rawName.replace(/\.pdf$/i, "").replace(/[-_]+/g, " ").trim();
	const subMatch = cleaned.match(/\b([A-Z]{2,5})[-_](\d{2,4})\b/i);
	const subjectCode = subMatch ? `${subMatch[1]!.toUpperCase()}-${subMatch[2]}` : null;
	return { fileTitle, subjectCode };
}

export function PdfViewerPage() {
	const navigate = useNavigate();
	const [params] = useSearchParams();
	const [online, setOnline] = useState(() => navigator.onLine);
	const src = params.get("src") || "";

	useEffect(() => {
		const onOnline = () => setOnline(true);
		const onOffline = () => setOnline(false);
		window.addEventListener("online", onOnline);
		window.addEventListener("offline", onOffline);
		return () => {
			window.removeEventListener("online", onOnline);
			window.removeEventListener("offline", onOffline);
		};
	}, []);

	function handleBack() {
		if (window.history.length > 1) {
			navigate(-1);
		} else {
			navigate("/resources");
		}
	}

	if (!src) {
		return (
			<Card title="PDF Reader">
				<div className="gp-stack">
					<p className="gp-muted" style={{ margin: 0 }}>No PDF source specified.</p>
					<div>
						<button type="button" className="gp-btn" onClick={handleBack}>← Back</button>
					</div>
				</div>
			</Card>
		);
	}

	const parsed = parsePdfMetaFromSrc(src);
	const displayTitle = params.get("title") || parsed.fileTitle;
	const subjectBadge = params.get("subject") || parsed.subjectCode;

	if (!online) {
		return (
			<Card title="Offline — PDF Requires Internet">
				<div className="gp-stack">
					<p style={{ margin: 0 }}>
						PDFs are streamed from the server to keep the app lightweight. Please connect to the internet to view this PDF; Question Bank and Catalog remain available offline.
					</p>
					<div>
						<button type="button" className="gp-btn" onClick={handleBack}>← Back</button>
					</div>
				</div>
			</Card>
		);
	}

	const baseUrl = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/+$/, "");
	const streamUrl = `${baseUrl}/api/pdf/stream?src=${encodeURIComponent(src)}`;

	return (
		<div className="gp-pdf-fullscreen">
			<header className="gp-pdf-topbar">
				<div className="gp-row">
					<button type="button" className="gp-btn" onClick={handleBack}>
						← Back
					</button>
					{subjectBadge && <span className="gp-badge gp-badge--primary">{subjectBadge}</span>}
					<strong className="gp-pdf-topbar__title">{displayTitle}</strong>
				</div>
			</header>
			<iframe className="gp-pdf-frame-full" src={streamUrl} title={displayTitle} />
		</div>
	);
}
