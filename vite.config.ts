import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';

export default defineConfig(({mode}) => {
  const env = loadEnv(mode, '.', '');
  const host = env.VITE_HOST || '0.0.0.0';
  const port = Number(env.VITE_PORT || '3000');
  const previewPort = Number(env.VITE_PREVIEW_PORT || '4173');
  const allowedHosts = (env.VITE_ALLOWED_HOSTS || '')
    .split(',')
    .map((host) => host.trim())
    .filter(Boolean);

  return {
    plugins: [react(), tailwindcss()],
    base: env.VITE_BASE_PATH || '/',
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    server: {
      host,
      port,
      strictPort: true,
      hmr: env.DISABLE_HMR === 'true' ? false : undefined,
    },
    preview: {
      host,
      port: previewPort,
      strictPort: true,
      allowedHosts: allowedHosts.length > 0 ? allowedHosts : true,
    },
    build: {
      sourcemap: env.VITE_SOURCEMAP === 'true',
      chunkSizeWarningLimit: 1500,
    },
  };
});
