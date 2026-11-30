import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Le frontend tourne sur http://localhost:3000 et parle au backend (http://localhost:5000/api)
// uniquement via Axios (voir src/services/api.ts et la variable VITE_API_URL).
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: 3000, strictPort: true, host: true },
  preview: { port: 3000, strictPort: true }
});
