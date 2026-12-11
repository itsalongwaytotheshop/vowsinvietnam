// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import vercel from '@astrojs/vercel';

export default defineConfig({
  site: 'https://vowsinvietnam.com',
  output: 'static',
  // Pages stay prerendered. A route opts into the server with `prerender = false`.
  // The webhook needs longer than the default so a slow reply can still be sent.
  adapter: vercel({ maxDuration: 60 }),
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
