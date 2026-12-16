import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 手機版由 FastAPI 掛在 /m/（見 main.py）；開發時 npm run dev 會把 API 轉給 8001 的後端
const backend = 'http://127.0.0.1:8001';

export default defineConfig({
  base: '/m/',
  plugins: [react()],
  server: {
    proxy: {
      '/api': backend,
      '/auth': backend,
      '/static': backend,
      '/reservations': backend,
    },
  },
});
