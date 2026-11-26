import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { UserRole } from "@gyanpath/shared";
import { api, setAccessToken } from "./api.js";

export interface AuthUser {
	id: string;
	username: string;
	displayName: string;
	role: UserRole;
	preferredLanguage?: string;
	selectedProgramId?: string | null;
}

interface AuthContextValue {
	user: AuthUser | null;
	loading: boolean;
	refreshUser: () => Promise<void>;
	logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
	const [user, setUser] = useState<AuthUser | null>(null);
	const [loading, setLoading] = useState(true);

	async function refreshUser() {
		try {
			const res = await api.get<{ user: AuthUser }>("/api/auth/me");
			setUser(res.user);
		} catch {
			setUser(null);
		} finally {
			setLoading(false);
		}
	}

	async function logout() {
		await api.post("/api/auth/logout").catch(() => undefined);
		setAccessToken(null);
		setUser(null);
	}

	useEffect(() => {
		void refreshUser();
	}, []);

	return <AuthContext.Provider value={{ user, loading, refreshUser, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
	const ctx = useContext(AuthContext);
	if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
	return ctx;
}
