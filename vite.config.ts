import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' so the build works under https://<user>.github.io/brainmap/
export default defineConfig({
  base: './',
  plugins: [react()],
});
