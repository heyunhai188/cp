import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

const here = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [vue()],
  server: {
    port: 5173,
    // 核对页要引用上一级 src 里的纯函数。
    fs: {
      allow: [path.resolve(here, "..")],
    },
    proxy: {
      "/api": "http://127.0.0.1:3840",
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
});
