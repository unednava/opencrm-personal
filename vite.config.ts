import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { cloudflare } from "@cloudflare/vite-plugin";

function stampServiceWorkerBuildHash(): Plugin {
  return {
    name: "crm-stamp-sw-hash",
    apply: "build",
    closeBundle() {
      const swPath = resolve(process.cwd(), "dist/client/sw.js");
      if (!existsSync(swPath)) return;
      const assetsDir = resolve(process.cwd(), "dist/client/assets");
      const hash = createHash("sha256");
      if (existsSync(assetsDir)) {
        for (const name of readdirSync(assetsDir).sort()) {
          hash.update(name);
        }
      } else {
        hash.update(String(Date.now()));
      }
      const indexHtml = resolve(process.cwd(), "dist/client/index.html");
      if (existsSync(indexHtml)) {
        hash.update(readFileSync(indexHtml));
      }
      const buildId = hash.digest("hex").slice(0, 10);
      const raw = readFileSync(swPath, "utf8");
      if (raw.includes("__CRM_BUILD_HASH__")) {
        writeFileSync(
          swPath,
          raw.replace(/__CRM_BUILD_HASH__/g, buildId),
          "utf8"
        );
      }
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    cloudflare(),
    stampServiceWorkerBuildHash(),
  ],
  environments: {
    client: {
      build: {
        rollupOptions: {
          output: {
            manualChunks(id) {
              if (id.includes("node_modules/@dicebear/")) {
                return "dicebear";
              }
            },
          },
        },
      },
    },
  },
});
