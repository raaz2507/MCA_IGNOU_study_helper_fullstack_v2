import { useEffect, useRef, useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { Button, ThemeSwitcher } from "@gyanpath/shared/ui";
import { useAuth } from "../../core/auth-context.js";
import { useProgram } from "../../core/program-context.js";
import { ScrollToTopButton } from "./ScrollToTopButton.js";

const NAV_LINKS = [
	{ to: "/", label: "Home" },
	{ to: "/resources", label: "Resources" }
];

export function StudentLayout() {
	const { user, logout } = useAuth();
	const { programs, selectedProgramId, setSelectedProgramId } = useProgram();
	const [headerHidden, setHeaderHidden] = useState(false);
	const lastScrollY = useRef(0);

	useEffect(() => {
		function onScroll() {
			const currentY = window.scrollY;
			if (currentY <= 80) {
				setHeaderHidden(false);
			} else if (currentY > lastScrollY.current + 6) {
				setHeaderHidden(true);
			} else if (currentY < lastScrollY.current - 6) {
				setHeaderHidden(false);
			}
			lastScrollY.current = currentY;
		}
		window.addEventListener("scroll", onScroll, { passive: true });
		return () => window.removeEventListener("scroll", onScroll);
	}, []);

	return (
		<div className="gp-shell">
			<div className={`gp-top-card${headerHidden ? " is-hidden" : ""}`}>
				<header className="gp-header">
					<div className="gp-header__inner">
						<NavLink to="/" className="gp-brand-wordmark" aria-label="GyanPath">
							<img className="gp-brand-logo" src="/images/brand/site-logo.png" alt="Learn & Grow Create" />
							<span className="gp-brand-text">
								<span className="gp-brand-name">
									<span className="gp-brand-gyan">Gyan</span>
									<span className="gp-brand-path">Path</span>
								</span>
								<span className="gp-brand__tag">Your MCA study companion</span>
							</span>
						</NavLink>

						<div className="gp-header__actions">
							{programs.length > 0 && (
								<select
									className="gp-select"
									aria-label="Select academic program"
									value={selectedProgramId}
									onChange={(e) => setSelectedProgramId(e.target.value)}
								>
									{programs.map((p) => (
										<option key={p.id} value={p.id}>
											🎓 {p.code}
										</option>
									))}
								</select>
							)}
							<ThemeSwitcher />
							{user ? (
								<>
									{!__IS_MOBILE_TARGET__ && (user.role === "ADMIN" || user.role === "EDITOR") && (
										<NavLink to="/editor" className="gp-btn">
											Studio
										</NavLink>
									)}
									{!__IS_MOBILE_TARGET__ && user.role === "ADMIN" && (
										<NavLink to="/admin" className="gp-btn">
											Admin
										</NavLink>
									)}
									<Button type="button" onClick={() => void logout()}>
										Logout ({user.username})
									</Button>
								</>
							) : (
								<NavLink to="/login" className="gp-btn gp-btn--primary">
									Login
								</NavLink>
							)}
						</div>
					</div>
				</header>

				<nav className="gp-subnav" aria-label="Main navigation">
					<div className="gp-subnav__inner">
						{NAV_LINKS.map((item) => (
							<NavLink key={item.to} to={item.to} end={item.to === "/"} className={({ isActive }) => (isActive ? "active" : "")}>
								{item.label}
							</NavLink>
						))}
					</div>
				</nav>
			</div>

			<main className="gp-main">
				<Outlet />
			</main>

			<footer className="gp-footer">
				<div className="gp-footer__inner">
					<div className="gp-footer__brand">
						<strong>GyanPath</strong>
						<p>Question papers, practicals and study material in one place.</p>
						<p className="gp-footer__disclaimer">
							This is an independent study helper, not an official IGNOU application.
						</p>
					</div>

					<div className="gp-share-card">
						<img className="gp-share-card__qr" src="/images/gyanpath-qr.png" alt="GyanPath Share QR Code" />
						<div className="gp-share-card__body">
							<h3>Share GyanPath</h3>
							<p>Share GyanPath with fellow IGNOU MCA students.</p>
							<div className="gp-share-card__actions">
								<a
									className="gp-btn"
									href={`https://wa.me/?text=${encodeURIComponent(`GyanPath - IGNOU MCA study resources ${window.location.origin}`)}`}
									target="_blank"
									rel="noreferrer"
								>
									WhatsApp
								</a>
								<a
									className="gp-btn"
									href={`https://t.me/share/url?url=${encodeURIComponent(window.location.origin)}&text=${encodeURIComponent("GyanPath - IGNOU MCA study resources")}`}
									target="_blank"
									rel="noreferrer"
								>
									Telegram
								</a>
							</div>
						</div>
					</div>

					<nav className="gp-footer__nav" aria-label="Footer navigation">
						{NAV_LINKS.map((item) => (
							<NavLink key={item.to} to={item.to} end={item.to === "/"} className="gp-btn">
								{item.label}
							</NavLink>
						))}
					</nav>
				</div>
				<div className="gp-footer__credit">
					Developed by <strong>Rajaanha</strong> <span className="gp-heart" aria-hidden="true">❤️</span>
				</div>
			</footer>

			<nav className="gp-bottom-nav" aria-label="Mobile navigation">
				{NAV_LINKS.map((item) => (
					<NavLink key={item.to} to={item.to} end={item.to === "/"} className={({ isActive }) => (isActive ? "active" : "")}>
						{item.label}
					</NavLink>
				))}
			</nav>

			<ScrollToTopButton />
		</div>
	);
}
