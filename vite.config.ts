import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// base "./" permite abrir o build via file:// (Electron) e dentro do Capacitor
export default defineConfig({
  base: "./",
  plugins: [react()],
  server: { port: 5173, host: true },
});
