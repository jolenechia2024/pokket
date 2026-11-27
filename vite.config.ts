import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import tsconfigPaths from "vite-tsconfig-paths";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    tanstackStart({
      server: { entry: "server" },
    }),
    react(),
    tailwindcss(),
    tsconfigPaths(),
    VitePWA({
      // SW is registered manually in __root.tsx so it works with the SSR HTML setup
      injectRegister: null,
      registerType: "autoUpdate",
      // Don't let the plugin touch manifest.json — we manage it ourselves
      manifest: false,
      includeAssets: ["favicon.png", "icon-512.png", "robots.txt"],
      workbox: {
        // Precache all hashed static assets; HTML is handled via runtimeCaching below
        // so the precache manifest generates correctly even though index.html is
        // written by generate-index.mjs after the Vite build finishes.
        globPatterns: ["**/*.{js,css,woff2,woff,ico,png,svg}"],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            // Navigation requests: network-first with 3s timeout, then cached copy
            urlPattern: ({ request }) => request.mode === "navigate",
            handler: "NetworkFirst",
            options: {
              cacheName: "pokket-pages",
              networkTimeoutSeconds: 3,
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
});
