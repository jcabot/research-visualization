import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  base: process.env.VISUALIZER_BASE || "/",
  cacheDir: "../../node_modules/.vite/visualizer"
});
