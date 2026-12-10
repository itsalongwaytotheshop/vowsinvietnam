import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { BLOG_CATEGORIES, DESTINATION_SLUGS } from './config';

const destinationSlug = z.enum(DESTINATION_SLUGS);
const blogCategory = z.enum(BLOG_CATEGORIES);

const blog = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/blog' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    pubDate: z.coerce.date(),
    updatedDate: z.coerce.date().optional(),
    category: blogCategory,
    tags: z.array(z.string()),
    destination: destinationSlug.optional(),
    author: z.string().default('Vows in Vietnam'),
    heroImage: z.string().optional(),
    heroAlt: z.string().optional(),
  }),
});

const destinations = defineCollection({
  loader: glob({ pattern: '**/*.json', base: './src/content/destinations' }),
  schema: z.object({
    name: z.string(),
    slug: destinationSlug,
    region: z.enum(['central', 'south', 'north']),
    tagline: z.string(),
    description: z.string(),
    heroImage: z.string(),
    heroAlt: z.string(),
    whyMarryHere: z.array(
      z.object({
        title: z.string(),
        description: z.string(),
      }),
    ),
    bestMonths: z.array(z.string()),
    weatherNote: z.string(),
    peakSeason: z.string(),
    shoulderSeason: z.string().optional(),
    avoidMonths: z.array(z.string()).optional(),
    venueStyles: z.array(
      z.enum([
        'beach',
        'resort',
        'heritage',
        'garden',
        'villa',
        'rice-terrace',
        'cruise',
        'rooftop',
        'countryside',
        'temple',
        'colonial',
      ]),
    ),
    costRange: z.object({
      intimate: z.object({
        min: z.number(),
        max: z.number(),
        guestCount: z.string(),
      }),
      midSize: z.object({
        min: z.number(),
        max: z.number(),
        guestCount: z.string(),
      }),
      large: z
        .object({
          min: z.number(),
          max: z.number(),
          guestCount: z.string(),
        })
        .optional(),
    }),
    nearestAirport: z.object({
      code: z.string(),
      name: z.string(),
      internationalFlights: z.boolean(),
      domesticFrom: z.array(z.string()).optional(),
      transferTime: z.string(),
    }),
    guestExperiences: z.array(
      z.object({
        title: z.string(),
        description: z.string(),
      }),
    ),
    faqs: z.array(
      z.object({
        question: z.string(),
        answer: z.string(),
      }),
    ),
    coordinates: z.object({
      lat: z.number(),
      lng: z.number(),
    }),
  }),
});

export const collections = { blog, destinations };
