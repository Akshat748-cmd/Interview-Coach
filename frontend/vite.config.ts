/// <reference types="vitest" />
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  // API_PROXY_TARGET (e.g. in frontend/.env.local) points the dev proxy at another backend port.
  const env = loadEnv(mode, ".", "");
  return {
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      // /api/v1/* -> FastAPI. Same origin in dev, so the refresh cookie just works.
      "/api": {
        target: env.API_PROXY_TARGET || "http://localhost:8000",
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/setupTests.ts"],
    globals: true,
  },
  };
});
