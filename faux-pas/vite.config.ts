import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const SERVER = `http://localhost:${process.env.SERVER_PORT ?? 3001}`;

export default defineConfig({
  root: "client",
  plugins: [react(), tailwindcss()],
  build: {
    outDir: "../dist/client",
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    host: true, // lets phones on the same Wi-Fi open the dev server
    proxy: {
      "/socket.io": { target: SERVER, ws: true },
    },
  },
});
