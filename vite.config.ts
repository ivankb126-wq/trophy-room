import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';

// BASE_PATH is set by the deploy workflow (for GitHub Pages it is "/trophy-room/").
export default defineConfig({
  base: process.env.BASE_PATH || '/',
  plugins: [preact()],
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
