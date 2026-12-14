import { defineConfig } from "vite";

export default defineConfig({
  base: "/510-reflection/",
  css: {
    preprocessorOptions: {
      scss: {
        silenceDeprecations: ["import", "mixed-decls", "color-functions", "global-builtin"],
      },
    },
  },
});