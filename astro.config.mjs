// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { isIndexableUrl } from './src/lib/crawl.mjs';

export default defineConfig({
  site: 'https://vowsinvietnam.com',
  output: 'static',
  integrations: [
    sitemap({
      filter: isIndexableUrl,
    }),
  ],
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
