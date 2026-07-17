import { defineConfig } from "vite";

// Minimal Vite config. Phase 2 (Phaser presentation) can extend this.
export default defineConfig({
  base: "./",
  build: {
    target: "es2020",
    outDir: "dist",
  },
});
