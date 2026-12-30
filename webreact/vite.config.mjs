import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { campusModels } from "./scripts/campus-models.mjs";
import { classroomGeneration } from "./scripts/classroom-generation.mjs";

const backendPort = process.env.VITE_BACKEND_PORT || "8000";

export default defineConfig({
  server: {
    port: 5174,
    strictPort: true,
    // The web classroom and Godot use the same campus engraving.
    fs: { allow: [
      fileURLToPath(new URL(".", import.meta.url)),
      fileURLToPath(new URL("../godot-client/assets/river-etching.svg", import.meta.url)),
    ] },
    // 编辑器与 AI 工具常以"写临时文件再原子改名"的方式保存，临时目录形如
    // `.Foo.jsx.<pid>.<uuid>.tmpdir/`。chokidar 默认会 watch 这些瞬时目录，
    // 它们在改名瞬间就消失，Windows 上表现为 EBUSY 直接打崩 dev server。
    // 只影响 watch，不影响构建产物。
    watch: {
      ignored: ["**/.*.tmpdir/**", "**/*.tmpdir/**", "**/*.tmp"],
    },
    proxy: {
      "/api": { target: `http://127.0.0.1:${backendPort}`, changeOrigin: true, ws: true },
      "/static": { target: `http://127.0.0.1:${backendPort}`, changeOrigin: true },
    },
  },
  plugins: [react(), classroomGeneration(), campusModels()],
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL("./index.html", import.meta.url)),
        inquiry: fileURLToPath(new URL("./inquiry.html", import.meta.url)),
      },
      output: {
        onlyExplicitManualChunks: true,
        manualChunks(id) {
          const moduleId = id.replaceAll("\\", "/");
          if (!moduleId.includes("node_modules")) return undefined;
          if (moduleId.endsWith(".css")) return undefined;
          // The simulator owns a different Three release. Never make a
          // campus visit load the simulator's copy (or the other way round).
          const family = moduleId.includes("/iot-lab/node_modules/") ? "experiment" : "three";
          if (moduleId.endsWith("node_modules/three/build/three.core.js")) return family + "-core";
          if (moduleId.endsWith("node_modules/three/build/three.module.js")) return family + "-renderer";
          return undefined;
        },
      },
    },
  },
});
