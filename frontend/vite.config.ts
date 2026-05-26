import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  // @ts-ignore - process est disponible dans vite.config.ts
  const env = loadEnv(mode, process.cwd(), '');
  const remoteAPIUrl = env.VITE_API_URL;
  const useRemoteAPI = !!remoteAPIUrl;

  return {
    plugins: [react()],
    resolve: {
      alias: {
        '@': './src',
      },
    },
    server: {
      port: 5173,
      proxy: useRemoteAPI ? {
        '/api': {
          target: remoteAPIUrl,
          changeOrigin: true,
          secure: false,
        },
        '/socket.io': {
          target: remoteAPIUrl,
          ws: true,
          changeOrigin: true,
          secure: false,
        },
      } : {
        '/api': {
          target: 'http://127.0.0.1:3000',
          changeOrigin: true,
        },
        '/socket.io': {
          target: 'http://127.0.0.1:3000',
          ws: true,
        },
      },
    },
  };
});

