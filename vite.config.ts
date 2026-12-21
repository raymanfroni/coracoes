import { defineConfig } from "vite";
import { resolve } from "node:path";

// Duas páginas: o painel (popover) e o script de fundo (autoridade do mestre).
export default defineConfig({
  base: "./",
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        background: resolve(__dirname, "background.html"),
      },
    },
  },
  test: { environment: "node", include: ["tests/**/*.test.ts"] },
});
