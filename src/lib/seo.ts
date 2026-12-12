import fs from 'node:fs';
import { SITE } from '../config';
import { keyPage, type Faq } from './site-facts';

export const ORG_ID = `${SITE.url}/#organization`;
export const WEBSITE_ID = `${SITE.url}/#website`;
export const LOGO_ID = `${SITE.url}/#logo`;
export const CONTACT_ID = `${SITE.url}/#contact`;
export const BLOG_ID = `${SITE.url}/blog#blog`;

/** Lotus lockup used as the organisation logo. */
const LOGO_PATH = '/images/brand/vows-in-vietnam-logo.jpg';

export interface EntryBodySource {
  body?: unknown;
  filePath?: string;
}

/**
 * Absolute URL in the same form as the built pages and the sitemap:
 * directory routes end with a slash, files do not.
 */
export function absoluteUrl(pathOrUrl: string): string {
  const url = /^https?:\/\//i.test(pathOrUrl)
    ? new URL(pathOrUrl)
    : new URL(pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`, SITE.url);
  if (url.origin === new URL(SITE.url).origin) {
    const isFile = /\.[a-z0-9]+$/i.test(url.pathname);
    if (!isFile && url.pathname !== '/' && !url.pathname.endsWith('/')) {
      url.pathname = `${url.pathname}/`;
    }
  }
  return url.href;
}

export function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

export function readEntryBody(entry: EntryBodySource): string {
  if (typeof entry.body === 'string' && entry.body.trim()) {
    return entry.body.replace(/\r\n/g, '\n');
  }
  if (!entry.filePath || !fs.existsSync(entry.filePath)) return '';
  const raw = fs.readFileSync(entry.filePath, 'utf8').replace(/\r\n/g, '\n');
  return raw.replace(/^---\n[\s\S]*?\n---\n*/, '');
}

export function countWords(markdown: string): number {
  const text = markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~|>]/g, ' ');
  return text.split(/\s+/).filter((word) => /[A-Za-z0-9]/.test(word)).length;
}

function cleanFaqAnswer(raw: string): string {
  const paragraphs = raw
    .replace(/\r\n/g, '\n')
    .trim()
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .filter((paragraph, index) => index === 0 || !/\(\/enquire\)/i.test(paragraph));
  return paragraphs
    .join(' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Reads a journal `## FAQ` section. Questions are bold lines that contain
 * a question mark. Used when a post has not set the `faqs` frontmatter.
 */
export function extractFaqs(markdown: string): Faq[] {
  const source = markdown.replace(/\r\n/g, '\n');
  const heading = source.match(/^## FAQ\s*$/m);
  if (!heading || heading.index === undefined) return [];
  const after = source.slice(heading.index + heading[0].length);
  const next = after.search(/^## [^#]/m);
  const section = (next === -1 ? after : after.slice(0, next)).trim();
  const parts = section.split(/^\*\*(.+?)\*\*\s*$/m);
  const faqs: Faq[] = [];
  for (let index = 1; index < parts.length; index += 2) {
    const question = oneLine(parts[index] ?? '');
    const answer = cleanFaqAnswer(parts[index + 1] ?? '');
    if (!question.includes('?') || question.length < 8 || answer.length < 2) continue;
    faqs.push({ question, answer });
  }
  return faqs;
}

export function keywordList(tags: string[], targetKeyword?: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of [targetKeyword, ...tags]) {
    const text = value?.trim();
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(text);
  }
  return result;
}

export function compactJsonLd(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(compactJsonLd).filter((item) => item !== undefined);
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, item]) => item !== undefined)
        .map(([key, item]) => [key, compactJsonLd(item)]),
    );
  }
  return value;
}

export function jsonLdScript(data: unknown): string {
  return JSON.stringify(compactJsonLd(data)).replace(/</g, '\\u003c');
}

function logoNode() {
  return {
    '@type': 'ImageObject',
    '@id': LOGO_ID,
    url: absoluteUrl(LOGO_PATH),
    contentUrl: absoluteUrl(LOGO_PATH),
    width: 1024,
    height: 1024,
    caption: 'Vows in Vietnam lotus lockup',
  };
}

export function baseGraphJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': ORG_ID,
        name: SITE.name,
        url: SITE.url,
        description: SITE.description,
        email: SITE.email,
        inLanguage: 'en-AU',
        areaServed: ['AU', 'VN'],
        logo: logoNode(),
        image: absoluteUrl('/og.jpg'),
        contactPoint: {
          '@type': 'ContactPoint',
          '@id': CONTACT_ID,
          contactType: 'enquiries',
          email: SITE.email,
          availableLanguage: ['English'],
          areaServed: ['AU', 'VN'],
        },
      },
      {
        '@type': 'WebSite',
        '@id': WEBSITE_ID,
        name: SITE.name,
        url: SITE.url,
        description: SITE.description,
        inLanguage: 'en-AU',
        publisher: { '@id': ORG_ID },
      },
    ],
  };
}

export function authorJsonLd(name: string) {
  if (name.trim() === SITE.name) {
    return { '@type': 'Organization', '@id': ORG_ID, name: SITE.name, url: SITE.url };
  }
  return { '@type': 'Person', name };
}

export interface BlogPostingInput {
  title: string;
  description: string;
  summary?: string;
  url: string;
  datePublished: string;
  dateModified: string;
  author: string;
  image?: string;
  imageAlt?: string;
  imageWidth?: number;
  imageHeight?: number;
  tags: string[];
  targetKeyword?: string;
  category: string;
  wordCount?: number;
}

export function blogPostingJsonLd(input: BlogPostingInput) {
  const keywords = keywordList(input.tags, input.targetKeyword);
  return {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    '@id': `${input.url}#article`,
    headline: input.title,
    description: input.description,
    abstract: input.summary,
    datePublished: input.datePublished,
    dateModified: input.dateModified,
    inLanguage: 'en-AU',
    author: authorJsonLd(input.author),
    publisher: {
      '@type': 'Organization',
      '@id': ORG_ID,
      name: SITE.name,
      url: SITE.url,
      logo: logoNode(),
    },
    image: input.image
      ? {
          '@type': 'ImageObject',
          url: input.image,
          width: input.imageWidth,
          height: input.imageHeight,
          caption: input.imageAlt,
        }
      : undefined,
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': input.url,
    },
    url: input.url,
    keywords: keywords.length ? keywords.join(', ') : undefined,
    articleSection: input.category,
    wordCount: input.wordCount && input.wordCount > 0 ? input.wordCount : undefined,
    isAccessibleForFree: true,
  };
}

export function faqPageJsonLd(faqs: Faq[], url?: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    url,
    inLanguage: 'en-AU',
    mainEntity: faqs.map((faq) => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: faq.answer,
      },
    })),
  };
}

export function blogJsonLd() {
  const page = keyPage('/blog');
  return {
    '@context': 'https://schema.org',
    '@type': 'Blog',
    '@id': BLOG_ID,
    name: 'Vows in Vietnam Journal',
    description: page.description,
    url: absoluteUrl('/blog'),
    inLanguage: 'en-AU',
    publisher: { '@id': ORG_ID },
    isPartOf: { '@id': WEBSITE_ID },
  };
}

export function collectionPageJsonLd(options: { name: string; description: string; url: string }) {
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: options.name,
    description: options.description,
    url: options.url,
    inLanguage: 'en-AU',
    isPartOf: { '@id': BLOG_ID },
  };
}

export function webPageJsonLd(path: string, type: 'WebPage' | 'AboutPage' | 'ContactPage' = 'WebPage') {
  const page = keyPage(path);
  return {
    '@context': 'https://schema.org',
    '@type': type,
    name: page.documentTitle,
    description: page.description,
    url: absoluteUrl(path),
    inLanguage: 'en-AU',
    isPartOf: { '@id': WEBSITE_ID },
    about: type === 'AboutPage' ? { '@id': ORG_ID } : undefined,
    mainEntity: type === 'AboutPage' ? { '@id': ORG_ID } : type === 'ContactPage' ? { '@id': CONTACT_ID } : undefined,
  };
}

export function calculatorJsonLd() {
  const page = keyPage('/calculator');
  return {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'Vietnam wedding budget calculator',
    description: page.description,
    url: absoluteUrl('/calculator'),
    applicationCategory: 'Calculator',
    inLanguage: 'en-AU',
    isAccessibleForFree: true,
    provider: { '@id': ORG_ID },
  };
}

export function absoluteMarkdownLinks(markdown: string): string {
  return markdown.replace(/\]\((\/[^)\s]*)\)/g, (_match, path: string) => `](${absoluteUrl(path)})`);
}

/** Push markdown headings down so a post can sit inside the llms-full document. */
export function demoteHeadings(markdown: string, levels: number): string {
  let inFence = false;
  return markdown
    .split('\n')
    .map((line) => {
      if (line.startsWith('```')) {
        inFence = !inFence;
        return line;
      }
      if (inFence) return line;
      const match = /^(#{1,6}) (.*)$/.exec(line);
      if (!match) return line;
      const next = Math.min(6, match[1].length + levels);
      return `${'#'.repeat(next)} ${match[2]}`;
    })
    .join('\n');
}
