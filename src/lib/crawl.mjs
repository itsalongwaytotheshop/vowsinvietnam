/**
 * Paths that must not be crawled or listed in the sitemap.
 * Members-only routes live in private-routes.mjs. `/api` is added here so it
 * stays out of the sitemap without changing who may sign in.
 * `/directory-terms` is public and must stay allowed.
 */
import { isPrivatePath } from './private-routes.mjs';

/** AI search and answer-engine crawlers the site explicitly allows. */
export const AI_CRAWLERS = [
  'OAI-SearchBot',
  'GPTBot',
  'ChatGPT-User',
  'PerplexityBot',
  'ClaudeBot',
  'Claude-SearchBot',
  'Google-Extended',
  'Applebot-Extended',
  'GrokBot',
];

function barePath(pathname) {
  return pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
}

function isApiPath(pathname) {
  const path = barePath(pathname);
  return path === '/api' || path.startsWith('/api/');
}

/** @param {string} pageUrl Absolute page URL from the sitemap integration. */
export function isIndexableUrl(pageUrl) {
  try {
    const pathname = new URL(pageUrl).pathname;
    return !isPrivatePath(pathname) && !isApiPath(pathname);
  } catch {
    return false;
  }
}

/**
 * `Allow: /directory-terms` is longer than `Disallow: /directory`, and it is
 * listed first so first-match crawlers still permit the public terms.
 * `Allow: /` is last so it does not override a private path. Google uses the
 * longest match either way. `/auth$` and `/api$` are the exact paths.
 */
const RULES = [
  'Allow: /blog',
  'Allow: /destinations',
  'Allow: /calculator',
  'Allow: /our-story',
  'Allow: /directory-terms',
  'Allow: /faq',
  'Allow: /how-it-works',
  'Allow: /about',
  'Allow: /enquire',
  'Allow: /privacy',
  'Allow: /llms.txt',
  'Allow: /llms-full.txt',
  'Disallow: /directory',
  'Disallow: /login',
  'Disallow: /logout',
  'Disallow: /account',
  'Disallow: /brief',
  'Disallow: /inbox',
  'Disallow: /claim',
  'Disallow: /preview',
  'Disallow: /auth$',
  'Disallow: /auth/',
  'Disallow: /api$',
  'Disallow: /api/',
  'Allow: /',
];

function agentBlock(agent) {
  return [`User-agent: ${agent}`, ...RULES].join('\n');
}

/** @param {string} siteUrl Origin without a trailing slash. */
export function robotsTxt(siteUrl) {
  const origin = siteUrl.replace(/\/$/, '');
  const agents = ['*', ...AI_CRAWLERS];
  return [
    '# Vows in Vietnam',
    '# Public wedding guides for couples planning a destination wedding in Vietnam.',
    '# AI search crawlers are allowed on public pages and the journal.',
    '# The vendor directory, accounts and sign-in are members-only.',
    '# /directory-terms stays public. Allow is longer than Disallow /directory.',
    `# Concise index: ${origin}/llms.txt`,
    `# Full text, regenerated each build: ${origin}/llms-full.txt`,
    '',
    agents.map(agentBlock).join('\n\n'),
    '',
    `Sitemap: ${origin}/sitemap-index.xml`,
    '',
  ].join('\n');
}
