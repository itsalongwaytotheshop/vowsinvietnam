import type { APIRoute } from 'astro';
import { SITE } from '../config';
import { robotsTxt } from '../lib/crawl.mjs';

export const prerender = true;

export const GET: APIRoute = () => {
  return new Response(robotsTxt(SITE.url), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
