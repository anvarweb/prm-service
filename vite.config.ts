import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import basicSsl from '@vitejs/plugin-basic-ssl';

export default defineConfig(({ mode }) => {
  const isHttps = mode === 'https';
  return {
    plugins: [react(), tailwindcss(), viteSingleFile(), ...(isHttps ? [basicSsl()] : [])],
    resolve: {
      alias: {
        '@': '/src',
      },
    },
    server: {
      host: true,
      port: 5174,
      strictPort: true,
      allowedHosts: ['dme.ru', '.dme.ru'],
      watch: {
        ignored: ['**/.*.tmpdir/**', '**/server/**'],
      },
    },
  };
});
