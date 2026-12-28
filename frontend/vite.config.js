import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],

  build: {
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      output: {
        manualChunks: {
          "vendor-react": ["react", "react-dom"],
          "vendor-socket": ["socket.io-client"],
          "vendor-monaco": ["@monaco-editor/react"],
        },
      },
    },
    sourcemap: false,
    minify: "esbuild",
    target: "es2020",
  },

  server: {
    port: 5173,
    warmup: {
      clientFiles: ["./src/App.jsx"],
    },
  },
});
