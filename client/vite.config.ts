import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => {
  const rootEnv = fileURLToPath(new URL('../', import.meta.url));
  const port = loadEnv(mode, rootEnv, 'PORT').PORT || '4000';
  const proxy = { '/api': `http://127.0.0.1:${port}` };

  return {
    plugins: [react()],
    server: { host: '127.0.0.1', proxy },
    preview: { host: '127.0.0.1', proxy },
    test: { environment: 'jsdom' },
  };
});
