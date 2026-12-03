import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // The site is served from https://permgps.github.io/magic-chess/
  base: '/magic-chess/',
  plugins: [react()],
});
