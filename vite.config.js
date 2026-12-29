import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// The dev server binds to localhost only. For a sandbox preview session
// (forwarded under *.fcapp.run hostnames) opt in to exposing it:
//   PREVIEW_GATEWAY=1 pnpm dev   # binds 0.0.0.0 and allows .fcapp.run hosts
const previewGateway = process.env.PREVIEW_GATEWAY === "1";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    target: "es2020",
    rollupOptions: {
      output: {
        // Vendor chunk is split so the react/router core is cached by the
        // browser across deploys while page bundles stay tiny (Phase 15).
        manualChunks: {
          vendor: ["react", "react-dom", "react-router-dom"],
        },
      },
    },
  },
  server: {
    host: previewGateway ? "0.0.0.0" : "localhost",
    port: 3000,
    strictPort: true,
    allowedHosts: previewGateway ? [".fcapp.run"] : undefined,
    // Same-origin API access in development: /api/* is proxied to the
    // NestJS backend in apps/api (PORT 4000), so cookies (including the
    // HttpOnly session cookie) never cross an origin boundary.
    proxy: {
      "/api": {
        target: process.env.API_PROXY_TARGET ?? "http://localhost:4000",
        changeOrigin: false,
      },
    },
  },
});
