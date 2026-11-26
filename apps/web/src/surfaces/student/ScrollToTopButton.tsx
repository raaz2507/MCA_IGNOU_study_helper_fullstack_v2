import { useEffect, useState, type CSSProperties } from "react";

export function ScrollToTopButton() {
	const [progress, setProgress] = useState(0);
	const [visible, setVisible] = useState(false);

	useEffect(() => {
		function onScroll() {
			const scrollTop = window.scrollY || document.documentElement.scrollTop;
			const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
			const pct = maxScroll > 0 ? Math.min(100, Math.max(0, (scrollTop / maxScroll) * 100)) : 0;
			setProgress(pct);
			setVisible(scrollTop > 180);
		}
		onScroll();
		window.addEventListener("scroll", onScroll, { passive: true });
		return () => window.removeEventListener("scroll", onScroll);
	}, []);

	if (!visible) return null;

	return (
		<button
			type="button"
			className="gp-scroll-top"
			style={{ "--scroll-progress": `${progress.toFixed(1)}%` } as CSSProperties}
			onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
			aria-label="Back to top"
			title="Back to top"
		>
			<span className="gp-scroll-top__inner">
				<img src="/images/icons/arrow-up.svg" alt="" width="18" height="18" />
			</span>
		</button>
	);
}
