import { getCollection, type CollectionEntry } from 'astro:content';
import { BLOG_CATEGORIES, type BlogCategory, type DestinationSlug } from '../config';

export type BlogEntry = CollectionEntry<'blog'>;
export type DestinationEntry = CollectionEntry<'destinations'>;

export const POSTS_PER_PAGE = 9;

/** A post is public on the UTC calendar day of its pubDate, and not before. */
export function isPublished(pubDate: Date, now = new Date()) {
  const pub = pubDate.toISOString().slice(0, 10);
  const today = now.toISOString().slice(0, 10);
  return pub <= today;
}

export async function getPublishedPosts(now = new Date()) {
  const posts = await getCollection('blog');
  return posts
    .filter((post) => isPublished(post.data.pubDate, now))
    .sort((a, b) => b.data.pubDate.getTime() - a.data.pubDate.getTime());
}

export async function getDestinations() {
  const entries = await getCollection('destinations');
  return entries.sort((a, b) => a.data.name.localeCompare(b.data.name));
}

export function categorySlug(category: string) {
  return category
    .toLowerCase()
    .replace(/&/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export function categoryFromSlug(slug: string): BlogCategory | undefined {
  return BLOG_CATEGORIES.find((category) => categorySlug(category) === slug);
}

export function formatDate(date: Date) {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function postsForDestination(posts: BlogEntry[], slug: DestinationSlug) {
  return posts.filter((post) => post.data.destination === slug);
}

export function paginate<T>(items: T[], page: number, perPage = POSTS_PER_PAGE) {
  const last = Math.max(1, Math.ceil(items.length / perPage));
  const current = Math.min(Math.max(page, 1), last);
  const start = (current - 1) * perPage;
  return {
    items: items.slice(start, start + perPage),
    current,
    last,
    total: items.length,
  };
}

export function pageHref(base: string, page: number) {
  if (page <= 1) return base;
  return `${base}/page/${page}`;
}
