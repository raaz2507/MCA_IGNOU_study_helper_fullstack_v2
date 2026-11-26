import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button, Card } from "@gyanpath/shared/ui";
import { api, setAccessToken } from "../../core/api.js";
import { useAuth } from "../../core/auth-context.js";
import { useProgram } from "../../core/program-context.js";

type AuthMode = "login" | "signup" | "forgot";

export function LoginPage() {
	const navigate = useNavigate();
	const { refreshUser } = useAuth();
	const { selectedProgramId } = useProgram();
	const [mode, setMode] = useState<AuthMode>("login");
	const [showPassword, setShowPassword] = useState(false);

	// Shared / Login state
	const [identifier, setIdentifier] = useState("");
	const [password, setPassword] = useState("");

	// Sign Up state
	const [displayName, setDisplayName] = useState("");
	const [username, setUsername] = useState("");
	const [email, setEmail] = useState("");

	// Forgot Password state
	const [resetRequested, setResetRequested] = useState(false);
	const [resetCode, setResetCode] = useState("");
	const [newPassword, setNewPassword] = useState("");

	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	function switchMode(next: AuthMode) {
		setMode(next);
		setError(null);
		setNotice(null);
		setShowPassword(false);
	}

	async function handleLogin(e: FormEvent) {
		e.preventDefault();
		setError(null);
		setNotice(null);
		setBusy(true);
		try {
			const res = await api.post<{ accessToken: string }>("/api/auth/login", { identifier, password });
			setAccessToken(res.accessToken);
			await refreshUser();
			navigate("/");
		} catch (err) {
			setError(err instanceof Error ? err.message : "Login failed");
		} finally {
			setBusy(false);
		}
	}

	async function handleSignUp(e: FormEvent) {
		e.preventDefault();
		setError(null);
		setNotice(null);
		setBusy(true);
		try {
			await api.post("/api/auth/register", {
				displayName,
				username,
				email: email.trim() || undefined,
				password,
				selectedProgramId: selectedProgramId || undefined
			});
			const res = await api.post<{ accessToken: string }>("/api/auth/login", {
				identifier: username,
				password
			});
			setAccessToken(res.accessToken);
			await refreshUser();
			navigate("/");
		} catch (err) {
			setError(err instanceof Error ? err.message : "Sign up failed");
		} finally {
			setBusy(false);
		}
	}

	async function handleForgotSubmit(e: FormEvent) {
		e.preventDefault();
		setError(null);
		setNotice(null);
		setBusy(true);
		try {
			if (!resetRequested) {
				const res = await api.post<{ ok: boolean; message: string; devResetCode?: string }>(
					"/api/auth/forgot-password",
					{ identifier }
				);
				setResetRequested(true);
				setNotice(
					res.devResetCode
						? `${res.message} (Dev Reset Code: ${res.devResetCode})`
						: res.message
				);
			} else {
				await api.post("/api/auth/reset-password", {
					identifier,
					code: resetCode,
					newPassword
				});
				setResetRequested(false);
				setResetCode("");
				setNewPassword("");
				setPassword("");
				setMode("login");
				setNotice("Password reset successful. Please sign in with your new password.");
			}
		} catch (err) {
			setError(err instanceof Error ? err.message : "Password reset failed");
		} finally {
			setBusy(false);
		}
	}

	return (
		<div className="gp-auth-shell">
			<Card>
				<div className="gp-auth-card">
					<div className="gp-auth-card__head">
						<h2>
							{mode === "login" && "Sign in to GyanPath"}
							{mode === "signup" && "Create Student Account"}
							{mode === "forgot" && "Reset Password"}
						</h2>
						<p className="gp-muted">
							Sync your study progress across devices, or browse anytime as a guest.
						</p>
					</div>

					<div className="gp-seg-group gp-auth-tabs" role="tablist" aria-label="Authentication options">
						<button
							type="button"
							role="tab"
							aria-selected={mode === "login"}
							className={`gp-seg-group__item ${mode === "login" ? "is-active" : ""}`.trim()}
							onClick={() => switchMode("login")}
						>
							Login
						</button>
						<button
							type="button"
							role="tab"
							aria-selected={mode === "signup"}
							className={`gp-seg-group__item ${mode === "signup" ? "is-active" : ""}`.trim()}
							onClick={() => switchMode("signup")}
						>
							Sign Up
						</button>
						<button
							type="button"
							role="tab"
							aria-selected={mode === "forgot"}
							className={`gp-seg-group__item ${mode === "forgot" ? "is-active" : ""}`.trim()}
							onClick={() => switchMode("forgot")}
						>
							Forgot Password
						</button>
					</div>

					{notice && <p className="gp-auth-notice">{notice}</p>}
					{error && <p className="gp-auth-error">{error}</p>}

					{mode === "login" && (
						<form onSubmit={handleLogin} className="gp-auth-form">
							<label className="gp-auth-field">
								<span>Username or Email</span>
								<input
									className="gp-input"
									placeholder="Enter username or email"
									value={identifier}
									onChange={(e) => setIdentifier(e.target.value)}
									required
								/>
							</label>
							<label className="gp-auth-field">
								<span>Password</span>
								<div className="gp-password-wrap">
									<input
										className="gp-input"
										type={showPassword ? "text" : "password"}
										placeholder="Enter password"
										value={password}
										onChange={(e) => setPassword(e.target.value)}
										required
									/>
									<button
										type="button"
										className="gp-password-toggle"
										onClick={() => setShowPassword((v) => !v)}
										aria-label={showPassword ? "Hide password" : "Show password"}
									>
										{showPassword ? "Hide" : "Show"}
									</button>
								</div>
							</label>
							<Button type="submit" variant="primary" disabled={busy}>
								{busy ? "Signing In..." : "Sign In"}
							</Button>
						</form>
					)}

					{mode === "signup" && (
						<form onSubmit={handleSignUp} className="gp-auth-form">
							<label className="gp-auth-field">
								<span>Full Name</span>
								<input
									className="gp-input"
									placeholder="e.g. Rahul Sharma"
									value={displayName}
									onChange={(e) => setDisplayName(e.target.value)}
									minLength={2}
									required
								/>
							</label>
							<label className="gp-auth-field">
								<span>Username</span>
								<input
									className="gp-input"
									placeholder="e.g. rahul_mca"
									value={username}
									onChange={(e) => setUsername(e.target.value)}
									minLength={3}
									required
								/>
							</label>
							<label className="gp-auth-field">
								<span>Email (Optional)</span>
								<input
									className="gp-input"
									type="email"
									placeholder="student@example.com"
									value={email}
									onChange={(e) => setEmail(e.target.value)}
								/>
							</label>
							<label className="gp-auth-field">
								<span>Password (min 8 chars)</span>
								<div className="gp-password-wrap">
									<input
										className="gp-input"
										type={showPassword ? "text" : "password"}
										placeholder="Create a strong password"
										value={password}
										onChange={(e) => setPassword(e.target.value)}
										minLength={8}
										required
									/>
									<button
										type="button"
										className="gp-password-toggle"
										onClick={() => setShowPassword((v) => !v)}
										aria-label={showPassword ? "Hide password" : "Show password"}
									>
										{showPassword ? "Hide" : "Show"}
									</button>
								</div>
							</label>
							<Button type="submit" variant="primary" disabled={busy}>
								{busy ? "Creating Account..." : "Create Account"}
							</Button>
						</form>
					)}

					{mode === "forgot" && (
						<form onSubmit={handleForgotSubmit} className="gp-auth-form">
							<label className="gp-auth-field">
								<span>Username or Email</span>
								<input
									className="gp-input"
									placeholder="Enter your username or email"
									value={identifier}
									onChange={(e) => setIdentifier(e.target.value)}
									required
								/>
							</label>
							{resetRequested && (
								<>
									<label className="gp-auth-field">
										<span>6-Digit Reset Code</span>
										<input
											className="gp-input"
											placeholder="Enter reset code"
											value={resetCode}
											onChange={(e) => setResetCode(e.target.value)}
											required
										/>
									</label>
									<label className="gp-auth-field">
										<span>New Password (min 8 chars)</span>
										<input
											className="gp-input"
											type={showPassword ? "text" : "password"}
											placeholder="Enter new password"
											value={newPassword}
											onChange={(e) => setNewPassword(e.target.value)}
											minLength={8}
											required
										/>
									</label>
								</>
							)}
							<Button type="submit" variant="primary" disabled={busy}>
								{busy
									? "Please wait..."
									: resetRequested
										? "Reset Password"
										: "Send Reset Code"}
							</Button>
						</form>
					)}

					<div className="gp-auth-footer">
						<Link to="/resources" className="gp-auth-guest">
							Continue as Guest →
						</Link>
					</div>
				</div>
			</Card>
		</div>
	);
}
