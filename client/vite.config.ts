import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Vite + React port of the standalone multi-tenant AI support SaaS client.
// The Express server (../server) serves this build in production and runs on
// :3000 in development; /api is proxied there so the client can call the
// server with cookie credentials from the same origin in both modes.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://localhost:3000",
        changeOrigin: true,
      },
    },
  },
});
