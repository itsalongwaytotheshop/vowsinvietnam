// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import vercel from '@astrojs/vercel';
import { isPrivatePath } from './src/lib/private-routes.mjs';

export default defineConfig({
  site: 'https://vowsinvietnam.com',
  output: 'static',
  adapter: vercel(),
  integrations: [
    sitemap({
      filter: (page) => {
        try {
          return !isPrivatePath(new URL(page).pathname);
        } catch {
          return true;
        }
      },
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
