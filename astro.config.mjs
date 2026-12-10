// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://vowsinvietnam.com',
  output: 'static',
  integrations: [sitemap()],
  redirects: {
    '/contact': '/enquire',
  },
  build: {
    assets: 'assets'
  },
  vite: {
    build: {
      cssMinify: true
    }
  }
});
