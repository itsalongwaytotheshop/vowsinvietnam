import type { ImageMetadata } from 'astro';
import type { BlogCategory, DestinationSlug } from '../config';

const modules = import.meta.glob<{ default: ImageMetadata }>(
  '../assets/images/*.{jpg,jpeg,png,webp}',
  { eager: true },
);

export function getImage(filename?: string): ImageMetadata | undefined {
  if (!filename) return undefined;
  const base = filename.split('/').pop();
  const found = Object.entries(modules).find(([path]) => path.endsWith('/' + base));
  return found?.[1].default;
}

/**
 * Placeholder for the Our Story page and the homepage teaser.
 * TODO: Swap this for a photo from our own wedding, then update the credit in CREDITS.md.
 * Until then this is an existing Wikimedia photograph already used on a journal post.
 */
export const OUR_STORY_PLACEHOLDER = {
  file: 'blog-sapa-rice-terrace-wedding.jpg',
  alt: 'Rice terraces at Sa Pa, Vietnam, with mist on the hills',
} as const;

export const CATEGORY_IMAGES: Record<BlogCategory, string> = {
  Planning: 'blog-vietnam-wedding-6-month-checklist.jpg',
  Destinations: 'ha-long.jpg',
  'Legal & Paperwork': 'hue.jpg',
  'Budget & Costs': 'blog-vietnam-wedding-cost-guide.jpg',
  'Culture & Traditions': 'hoi-an.jpg',
  Venues: 'nha-trang.jpg',
  'Seasons & Weather': 'blog-hot-season-wedding-vietnam.jpg',
  'Guests & Travel': 'hanoi.jpg',
  Vendors: 'blog-wedding-flowers-vietnam.jpg',
  Inspiration: 'golden-bridge.jpg',
};

export function imageForDestination(filename: string, alt: string) {
  const src = getImage(filename);
  if (!src) throw new Error(`Missing image: ${filename}`);
  return { src, alt };
}

export function imageForPost(options: {
  heroImage?: string;
  heroAlt?: string;
  title: string;
  category: BlogCategory;
  destinationImage?: string;
  destinationAlt?: string;
}) {
  const own = getImage(options.heroImage);
  if (own) {
    return { src: own, alt: options.heroAlt || options.title };
  }
  const dest = getImage(options.destinationImage);
  if (dest) {
    return { src: dest, alt: options.heroAlt || options.destinationAlt || options.title };
  }
  const fallback = getImage(CATEGORY_IMAGES[options.category]);
  if (!fallback) throw new Error(`Missing category image for ${options.category}`);
  return { src: fallback, alt: options.heroAlt || options.title };
}

export function destinationImageFile(slug: DestinationSlug) {
  return `${slug}.jpg`;
}
