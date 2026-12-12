import { DESTINATION_REGIONS } from '../config';
import type { DestinationSlug } from '../config';
import { TIERS, convertFromUsd, referenceMonth, tierTable } from './calculator';
import { monthName } from '../data/seasons';
import { formatDate, getDestinations, getPublishedPosts, type BlogEntry, type DestinationEntry } from './content';
import { absoluteMarkdownLinks, absoluteUrl, demoteHeadings, oneLine, readEntryBody } from './seo';
import {
  KEY_PAGES,
  OPTIONAL_PAGE_PATHS,
  PRIMARY_PAGE_PATHS,
  keyPage,
  pageNotes,
} from './site-facts';

const CURATED: { heading: string; summary: string; slugs: string[] }[] = [
  {
    heading: 'Start here',
    summary: 'Whether a Vietnam wedding fits, how the introduction to a planner works, and how to choose a month.',
    slugs: [
      'is-vietnam-good-for-a-destination-wedding',
      'how-to-choose-a-wedding-planner-in-vietnam',
      'beach-city-or-mountain-wedding-vietnam',
      'best-time-to-get-married-in-vietnam',
      'vietnam-wedding-planning-timeline-12-months',
    ],
  },
  {
    heading: 'Money, paperwork and guests',
    summary: 'Estimates, documents and guest travel. Figures in these guides are not quotes, and the legal notes are not legal advice.',
    slugs: [
      'vietnam-wedding-cost-guide',
      'vietnam-wedding-sample-budgets',
      'ways-to-save-on-a-vietnam-wedding',
      'legal-vs-symbolic-wedding-vietnam',
      'legally-marry-at-home-before-vietnam-wedding',
      'wedding-documents-apostille-vietnam',
      'vietnam-visa-guide-wedding-guests',
      'health-and-safety-vietnam-wedding-trip',
    ],
  },
  {
    heading: 'Places',
    summary: 'Guides to individual destinations. Each place also has its own destination page, listed above.',
    slugs: [
      'hoi-an-wedding-guide',
      'da-nang-wedding-guide',
      'hue-wedding-guide',
      'phu-quoc-wedding-guide',
      'ha-long-bay-cruise-wedding',
      'hanoi-wedding-guide',
      'ho-chi-minh-city-wedding-guide',
      'ninh-binh-wedding-guide',
      'da-lat-wedding-guide',
      'sapa-rice-terrace-wedding',
    ],
  },
];

const STYLE_LABELS: Record<string, string> = {
  beach: 'Beach',
  resort: 'Resort',
  heritage: 'Heritage',
  garden: 'Garden',
  villa: 'Villa',
  'rice-terrace': 'Rice terrace',
  cruise: 'Cruise',
  rooftop: 'Rooftop',
  countryside: 'Countryside',
  temple: 'Temple grounds',
  colonial: 'Colonial architecture',
};

function linkLine(label: string, path: string, note: string): string {
  const safeLabel = label.replace(/[\[\]]/g, '');
  return `- [${safeLabel}](${absoluteUrl(path)}): ${oneLine(note)}`;
}

function orderedDestinations(destinations: DestinationEntry[]): DestinationEntry[] {
  const bySlug = new Map(destinations.map((destination) => [destination.data.slug, destination]));
  const slugs = [
    ...DESTINATION_REGIONS.central.slugs,
    ...DESTINATION_REGIONS.south.slugs,
    ...DESTINATION_REGIONS.north.slugs,
  ];
  return slugs.flatMap((slug) => {
    const destination = bySlug.get(slug);
    return destination ? [destination] : [];
  });
}

function money(amount: number): string {
  return `USD ${amount.toLocaleString('en-US')}`;
}

function tierLines(slug: DestinationSlug): string[] {
  const month = referenceMonth(slug);
  return tierTable(slug, month).map(
    (row) =>
      '- ' + row.guests + ' guests: ' +
      row.cells
        .map((cell, index) => TIERS[index].label + ' ' + money(convertFromUsd(cell.pointUsd, 'USD')) + ' (about A$' + convertFromUsd(cell.pointUsd, 'AUD').toLocaleString('en-US') + ')')
        .join('; '),
  );
}

const SUMMARY = [
  'Vows in Vietnam introduces couples planning a destination wedding in Vietnam, including couples travelling from Australia, to an English-speaking wedding planner who works in the country.',
  'The introduction is free and there is no obligation to continue.',
  'The public guides do not plan the wedding, sell packages, or name planner companies.',
  'A members-only vendor directory exists for invited accounts. Its listings are not included in this file, and a listing is not a recommendation.',
  'Guides and the budget calculator give practical notes and estimate ranges, not quotes or legal advice. The calculator shows the total after an email address is given.',
].join(' ');

function llmsHeader(full: boolean): string {
  const lines = [
    '# Vows in Vietnam',
    '',
    `> ${SUMMARY}`,
    '',
    'Base URL: https://vowsinvietnam.com/',
    '',
  ];
  if (full) {
    lines.push(
      'This file is the full-text companion to /llms.txt. It is regenerated at build time from the published destination records and journal posts. It repeats only what those pages say.',
      '',
      'Budget figures copied below are indicative estimates for the wedding itself (event and vendor costs only), in US dollars. They are not quotes. They exclude flights and accommodation, both the couple’s and the guests’. Luxury multi-day events, exclusive use and private boats can sit above the top of a published range. This file does not publish star ratings or reviews. Vendor records from the members-only directory are not copied here.',
      '',
    );
  } else {
    lines.push(
      'Vows in Vietnam is an introduction service. You describe the wedding. The site introduces an English-speaking planner in Vietnam, and you plan the day with them. New journal posts are added to llms-full.txt on the next build. This file is the shorter reading list.',
      '',
      'Where a page states a price, it is an estimate, not a quote and not a guarantee. Legal notes are not legal advice. Nothing here is a review score.',
      '',
    );
  }
  return lines.join('\n');
}

export async function buildLlmsTxt(): Promise<string> {
  const [posts, destinations] = await Promise.all([getPublishedPosts(), getDestinations()]);
  const byId = new Map(posts.map((post) => [post.id, post]));
  const curatedIds = new Set(CURATED.flatMap((group) => group.slugs));
  const sections: string[] = [llmsHeader(false)];

  const pageLinks = (paths: readonly string[]) =>
    paths.map((path) => {
      const page = keyPage(path);
      return linkLine(page.label, page.path, page.description);
    });

  sections.push(
    '## Key pages',
    '',
    'What the site is, how an introduction works, and the tools couples use before they enquire.',
    '',
    ...pageLinks(PRIMARY_PAGE_PATHS),
    '',
    '## Destinations',
    '',
    `${orderedDestinations(destinations).length} places, with weather, access and indicative costs on each page. Indicative costs are not quotes.`,
    '',
    ...orderedDestinations(destinations).map((destination) => {
      const region = DESTINATION_REGIONS[destination.data.region].name;
      return linkLine(
        destination.data.name,
        `/destinations/${destination.data.slug}`,
        `${destination.data.tagline} ${region} Vietnam.`,
      );
    }),
    '',
  );

  for (const group of CURATED) {
    const lines = group.slugs.flatMap((slug) => {
      const post = byId.get(slug);
      if (!post) {
        console.warn(`llms.txt curated guide is not published: ${slug}`);
        return [];
      }
      return [linkLine(post.data.title, `/blog/${post.id}`, post.data.description)];
    });
    if (lines.length === 0) continue;
    sections.push(`## ${group.heading}`, '', group.summary, '', ...lines, '');
  }

  const recent = posts.filter((post) => !curatedIds.has(post.id)).slice(0, 8);
  if (recent.length > 0) {
    sections.push(
      '## Recent guides',
      '',
      'The newest published guides that are not already listed above. The complete set is in llms-full.txt.',
      '',
      ...recent.map((post) => linkLine(post.data.title, `/blog/${post.id}`, post.data.description)),
      '',
    );
  }

  sections.push(
    '## Optional',
    '',
    ...pageLinks(OPTIONAL_PAGE_PATHS),
    linkLine(
      'Full site text',
      '/llms-full.txt',
      'Every published guide and destination page, generated when the site is built.',
    ),
    '',
  );

  return `${sections.join('\n').trim()}\n`;
}

function destinationDocument(destination: DestinationEntry): string {
  const data = destination.data;
  const region = DESTINATION_REGIONS[data.region].name;
  const lines = [
    `### ${data.name}`,
    '',
    `Canonical: ${absoluteUrl(`/destinations/${data.slug}`)}`,
    `Region: ${region} Vietnam`,
    '',
    data.tagline,
    '',
    data.description,
    '',
    '#### Why couples marry here',
    '',
    ...data.whyMarryHere.map((reason) => `- **${reason.title}.** ${reason.description}`),
    '',
    '#### Weather and the best months',
    '',
    data.weatherNote,
    '',
    `Best months: ${data.bestMonths.join(', ')}.`,
    `Most popular: ${data.peakSeason}.`,
  ];
  if (data.shoulderSeason) lines.push(`Shoulder: ${data.shoulderSeason}.`);
  if (data.avoidMonths && data.avoidMonths.length > 0) {
    lines.push(
      `Think twice: ${data.avoidMonths.join(', ')}. Not impossible, but the destination page says to plan a proper indoor backup.`,
    );
  }
  lines.push(
    '',
    '#### Ceremony and venue styles',
    '',
    data.venueStyles.map((style) => STYLE_LABELS[style] ?? style).join(', ') + '.',
    '',
    'These are the kinds of setting that exist here. A named hotel or a particular beach is a conversation with a planner, not a promise from this page.',
    '',
    '#### Indicative wedding budgets (USD, not quotes, excludes flights and accommodation)',
    '',
    'Calculator estimates for the wedding itself (event and vendor costs only): venue and setup, dinner and drinks, photography, styling, a celebrant, music, hair and makeup, wedding-day transfers and, at Mid and Luxury, an independent planner. Priced for a shoulder month (' + monthName(referenceMonth(data.slug)) + '). They exclude flights and accommodation. A welcome dinner or farewell brunch is an optional extra.',
    '',
    ...tierLines(data.slug),
  );
  lines.push(
    '',
    '#### Getting there',
    '',
    `${data.nearestAirport.name} (${data.nearestAirport.code}). ${
      data.nearestAirport.internationalFlights
        ? 'International flights land here.'
        : 'This is a domestic airport, so most international guests connect inside Vietnam.'
    } ${data.nearestAirport.transferTime}`,
  );
  if (data.nearestAirport.domesticFrom && data.nearestAirport.domesticFrom.length > 0) {
    lines.push('', `Common connections: ${data.nearestAirport.domesticFrom.join(', ')}.`);
  }
  lines.push(
    '',
    'Visa rules depend on the passport. Many nationalities can apply online, and the fee and the processing time change. Check the official Vietnamese immigration guidance for your country before anyone books a flight.',
    '',
    '#### For guests, around the wedding',
    '',
    ...data.guestExperiences.map((item) => `- **${item.title}.** ${item.description}`),
    '',
    '#### Questions',
    '',
    ...data.faqs.flatMap((faq) => [`**${faq.question}**`, '', faq.answer, '']),
  );
  return lines.join('\n');
}

function postDocument(post: BlogEntry): string {
  const data = post.data;
  const body = absoluteMarkdownLinks(demoteHeadings(readEntryBody(post), 2)).trim();
  const lines = [
    `### ${data.title}`,
    '',
    `Canonical: ${absoluteUrl(`/blog/${post.id}`)}`,
    `Published: ${formatDate(data.pubDate)}`,
  ];
  if (data.updatedDate) lines.push(`Updated: ${formatDate(data.updatedDate)}`);
  lines.push(`Category: ${data.category}`, `Author: ${data.author}`);
  if (data.targetKeyword) lines.push(`Target phrase: ${data.targetKeyword}`);
  if (data.tags.length > 0) lines.push(`Tags: ${data.tags.join(', ')}`);
  lines.push('', data.description, '');
  if (data.summary) lines.push('#### Quick answer', '', data.summary, '');
  if (data.keyTakeaways && data.keyTakeaways.length > 0) {
    lines.push('#### Key takeaways', '', ...data.keyTakeaways.map((item) => `- ${item}`), '');
  }
  if (body) lines.push(body, '');
  return lines.join('\n');
}

export async function buildLlmsFullTxt(): Promise<string> {
  const [posts, destinations] = await Promise.all([getPublishedPosts(), getDestinations()]);
  const pages = KEY_PAGES.map((page) => {
    const notes = pageNotes(page.path).trim();
    return [`### ${page.label}`, '', `Canonical: ${absoluteUrl(page.path)}`, '', page.description, '', notes, ''].join(
      '\n',
    );
  });
  const parts = [
    llmsHeader(true),
    '## Pages',
    '',
    ...pages,
    '## Destinations',
    '',
    ...orderedDestinations(destinations).map((destination) => destinationDocument(destination)),
    '## Journal',
    '',
    `${posts.length} published guides. A post is included from its publication date in Australia/Sydney.`,
    '',
    ...posts.map((post) => postDocument(post)),
  ];
  return `${parts.join('\n').trim()}\n`;
}
