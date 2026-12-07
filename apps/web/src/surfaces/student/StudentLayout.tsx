import { useEffect, useRef, useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { ThemeSwitcher } from "@gyanpath/shared/ui";
import { useAuth } from "../../core/auth-context.js";
import { useProgram } from "../../core/program-context.js";
import { ScrollToTopButton } from "./ScrollToTopButton.js";
import { useTranslation } from "react-i18next";
import { LanguageSwitcher } from "../../components/LanguageSwitcher.js";

const NAV_LINKS = [
	{ to: "/", labelKey: "nav.home", mobileLabelKey: "nav.home", icon: "home" },
	{ to: "/resources", labelKey: "nav.resources", mobileLabelKey: "nav.resources", icon: "resources" },
	{ to: "/progress", labelKey: "nav.progress", mobileLabelKey: "nav.mobileProgress", icon: "progress" },
	{ to: "/backup", labelKey: "nav.backup", mobileLabelKey: "nav.mobileBackup", icon: "backup" },
	{ to: "/about", labelKey: "nav.about", mobileLabelKey: "nav.about", icon: "about" }
];

export function StudentLayout() {
	const { t } = useTranslation();
	const { user, logout } = useAuth();
	const { programs, selectedProgramId, setSelectedProgramId } = useProgram();
	const [headerHidden, setHeaderHidden] = useState(false);
	const [menuOpen, setMenuOpen] = useState(false);
	const menuRef = useRef<HTMLDivElement>(null);
	const lastScrollY = useRef(0);

	useEffect(() => {
		if (!menuOpen) return;
		function onDocClick(e: MouseEvent) {
			if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
				setMenuOpen(false);
			}
		}
		function onKeyDown(e: KeyboardEvent) {
			if (e.key === "Escape") setMenuOpen(false);
		}
		document.addEventListener("mousedown", onDocClick);
		window.addEventListener("keydown", onKeyDown);
		return () => {
			document.removeEventListener("mousedown", onDocClick);
			window.removeEventListener("keydown", onKeyDown);
		};
	}, [menuOpen]);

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
						<div className="gp-header__brand-row">
							<NavLink to="/" className="gp-brand-wordmark" aria-label="GyanPath">
								<img className="gp-brand-logo" src="/images/brand/site-logo.png" alt="Learn & Grow Create" />
								<span className="gp-brand-text">
									<span className="gp-brand-name">
										<span className="gp-brand-gyan">Gyan</span>
										<span className="gp-brand-path">Path</span>
									</span>
									<span className="gp-brand__tag">{t("brand.tagline")}</span>
								</span>
							</NavLink>

							{programs.length > 0 && (
								<select
									className="gp-select gp-header__program-select"
									aria-label="Select academic program"
									value={selectedProgramId}
									onChange={(e) => setSelectedProgramId(e.target.value)}
								>
									{programs.map((p) => (
										<option key={p.id} value={p.id} disabled={p.visibility === "COMING_SOON"}>
											🎓 {p.code}{p.visibility === "COMING_SOON" ? " (Soon)" : ""}
										</option>
									))}
								</select>
							)}
						</div>

						<div className="gp-header__actions">
							<ThemeSwitcher />
							<LanguageSwitcher />
							{user ? (
								<div className="gp-account-menu" ref={menuRef}>
									<button
										type="button"
										className="gp-btn gp-account-menu__trigger"
										aria-expanded={menuOpen}
										aria-haspopup="menu"
										onClick={() => setMenuOpen((o) => !o)}
									>
										<span>👤 {user.username}</span>
										<span aria-hidden="true">▾</span>
									</button>
									{menuOpen && (
										<div className="gp-account-menu__popover" role="menu">
											{!__IS_MOBILE_TARGET__ && (user.role === "ADMIN" || user.role === "EDITOR") && (
												<NavLink
													to="/editor"
													className="gp-account-menu__item"
													role="menuitem"
													onClick={() => setMenuOpen(false)}
												>
													Editor Studio
												</NavLink>
											)}
											{!__IS_MOBILE_TARGET__ && user.role === "ADMIN" && (
												<NavLink
													to="/admin"
													className="gp-account-menu__item"
													role="menuitem"
													onClick={() => setMenuOpen(false)}
												>
													Admin Console
												</NavLink>
											)}
											<button
												type="button"
												className="gp-account-menu__item gp-account-menu__item--danger"
												role="menuitem"
												onClick={() => {
													setMenuOpen(false);
													void logout();
												}}
											>
												{t("nav.logout")}
											</button>
										</div>
									)}
								</div>
							) : (
								<NavLink to="/login" className="gp-btn gp-btn--primary">
									{t("nav.login")}
								</NavLink>
							)}
						</div>
					</div>
				</header>

				<nav className="gp-subnav" aria-label="Main navigation">
					<div className="gp-subnav__inner">
						<NavLink to="/" end className={({ isActive }) => `gp-subnav__desktop-only ${isActive ? "active" : ""}`.trim()}>
							{t("nav.home")}
						</NavLink>

						<div className="gp-subnav__section gp-subnav__section--program">
							{programs.length > 0 && (
								<select
									className="gp-select gp-subnav__program-select"
									aria-label="Select academic program"
									value={selectedProgramId}
									onChange={(e) => setSelectedProgramId(e.target.value)}
								>
									{programs.map((p) => (
										<option key={p.id} value={p.id} disabled={p.visibility === "COMING_SOON"}>
											🎓 {p.code}{p.visibility === "COMING_SOON" ? " (Coming Soon)" : ""}
										</option>
									))}
								</select>
							)}
							<NavLink to="/resources" className={({ isActive }) => (isActive ? "active" : "")}>
								{t("nav.resources")}
							</NavLink>
						</div>

						<div className="gp-subnav__section gp-subnav__section--student gp-subnav__desktop-only">
							<NavLink to="/progress" className={({ isActive }) => (isActive ? "active" : "")}>
								{t("nav.progress")}
							</NavLink>
							<NavLink to="/backup" className={({ isActive }) => (isActive ? "active" : "")}>
								{t("nav.backup")}
							</NavLink>
						</div>

						<div className="gp-subnav__end gp-subnav__desktop-only">
							<NavLink to="/about" className={({ isActive }) => (isActive ? "active" : "")}>
								{t("nav.about")}
							</NavLink>
						</div>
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
						<p>{t("footer.summary")}</p>
						<p className="gp-footer__disclaimer">
							{t("footer.disclaimer")}
						</p>
					</div>

					<div className="gp-share-card">
						<img className="gp-share-card__qr" src="/images/gyanpath-qr.png" alt="GyanPath Share QR Code" />
						<div className="gp-share-card__body">
							<h3>{t("footer.shareTitle")}</h3>
							<p>{t("footer.shareDesc")}</p>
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
								{t(item.labelKey)}
							</NavLink>
						))}
					</nav>
				</div>
				<div className="gp-footer__credit">
					{t("footer.developedByPrefix") && <>{t("footer.developedByPrefix")} </>}
					<strong>Rajaanha</strong>
					{t("footer.developedBySuffix") && <> {t("footer.developedBySuffix")}</>}{" "}
					<span className="gp-heart" aria-hidden="true">❤️</span>
				</div>
			</footer>

			<nav className="gp-bottom-nav" aria-label="Mobile navigation">
				{NAV_LINKS.map((item) => (
					<NavLink
						key={item.to}
						to={item.to}
						end={item.to === "/"}
						data-icon={item.icon}
						className={({ isActive }) => (isActive ? "active" : "")}
					>
						<span>{t(item.mobileLabelKey)}</span>
					</NavLink>
				))}
			</nav>

			<ScrollToTopButton />
		</div>
	);
}
