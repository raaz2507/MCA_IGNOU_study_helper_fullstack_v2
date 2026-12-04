import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig(({ mode }) => {
	const isMobile = mode === "mobile";
	return {
		plugins: [react()],
		define: {
			__IS_MOBILE_TARGET__: JSON.stringify(isMobile)
		},
		build: {
			outDir: isMobile ? path.resolve(import.meta.dirname, "../mobile/www") : "dist",
			emptyOutDir: true,
			minify: "esbuild",
			cssMinify: true
		},
		server: {
			port: 5173,
			open: true,
			proxy: {
				"/api": "http://localhost:3000"
			}
		}
	};
});
