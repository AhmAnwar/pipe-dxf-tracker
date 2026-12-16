import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// https://vite.dev/config/
export default defineConfig(({ command, isPreview }) => {
  const isDevServer = command === 'serve' && !isPreview;
  const base = isDevServer
    ? '/'
    : process.env.VITE_BASE_PATH || '/pipe-dxf-tracker/';

  return {
    base,
    plugins: [react()],
  };
});
