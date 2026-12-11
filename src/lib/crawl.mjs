/**
 * Paths that must not be crawled or listed in the sitemap.
 * Segment matches only: `/auth` does not hide a public URL such as `/author`.
 */
export const PRIVATE_PATHS = ['/directory', '/login', '/account', '/auth', '/api'];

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

export function isPrivatePath(pathname) {
  const path = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  return PRIVATE_PATHS.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

/** @param {string} pageUrl Absolute page URL from the sitemap integration. */
export function isIndexableUrl(pageUrl) {
  try {
    return !isPrivatePath(new URL(pageUrl).pathname);
  } catch {
    return false;
  }
}

/**
 * Specific allows are listed before disallows so first-match crawlers still
 * permit the journal and destination guides. `Allow: /` is last so it does
 * not override a private path. Google uses the longest match either way.
 */
const RULES = [
  'Allow: /blog',
  'Allow: /destinations',
  'Allow: /calculator',
  'Allow: /faq',
  'Allow: /how-it-works',
  'Allow: /about',
  'Allow: /enquire',
  'Allow: /privacy',
  'Allow: /llms.txt',
  'Allow: /llms-full.txt',
  'Disallow: /directory',
  'Disallow: /login',
  'Disallow: /account',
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
    `# Concise index: ${origin}/llms.txt`,
    `# Full text, regenerated each build: ${origin}/llms-full.txt`,
    '# /auth$ and /api$ are the exact paths. /auth/ and /api/ cover everything under them.',
    '',
    agents.map(agentBlock).join('\n\n'),
    '',
    `Sitemap: ${origin}/sitemap-index.xml`,
    '',
  ].join('\n');
}
