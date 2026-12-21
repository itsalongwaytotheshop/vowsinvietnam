import { SITE } from '../config';
import { convertFromUsd, referenceMonth, roundHundred, tierEstimate, type TierId } from './calculator';

/** Hoi An, shoulder month, straight from the calculator, so the FAQ always matches /calculator. */
function costPhrase(tier: TierId, guests: number, extraUsd = 0) {
  const point = tierEstimate(tier, guests, 'hoi-an', referenceMonth('hoi-an')).pointUsd + extraUsd;
  return 'about USD ' + roundHundred(point).toLocaleString('en-US') + ' (A$' + roundHundred(convertFromUsd(point, 'AUD')).toLocaleString('en-US') + ')';
}

export const COST_ANSWER =
  'For the wedding itself (event and vendor costs only, excluding flights and accommodation), our calculator puts a 40-guest wedding in Hoi An at ' +
  costPhrase('local', 40) + ' for a simple local celebration, ' + costPhrase('resort', 40) + ' at a mid-range resort and ' + costPhrase('luxury', 40) + ' at a five-star resort. ' +
  'For 20 guests, a resort wedding is ' + costPhrase('resort', 20) + '; for 100 guests, ' + costPhrase('resort', 100) + '. ' +
  'Peak months, the islands and Ha Long Bay sit a little higher, and a welcome dinner or farewell brunch is extra. ' +
  'For comparison, on the venue marketplace My Overseas Wedding the median basic package for 40 guests in December 2026 was about USD 8,000 in Vietnam, against about USD 9,150 in Fiji, USD 10,100 in Thailand and USD 10,750 in Bali. ' +
  'Use the calculator for your own setup, then ask a planner for a written breakdown. Nothing on this site is a quote.';


export interface Faq {
  question: string;
  answer: string;
}

export interface KeyPage {
  path: string;
  /** `<title>` before the site-name suffix. */
  documentTitle: string;
  /** Link label in llms.txt. */
  label: string;
  description: string;
}

/**
 * Document titles and meta descriptions. Pages and llms.txt both read this
 * so the two cannot drift apart.
 */
export const KEY_PAGES: KeyPage[] = [
  {
    path: '/',
    documentTitle: 'Destination weddings in Vietnam',
    label: 'Home',
    description:
      'Marry in Vietnam, from wherever you live. We introduce couples to English-speaking wedding planners across the country, from Hoi An and Phu Quoc to Ha Long Bay and the highlands.',
  },
  {
    path: '/how-it-works',
    documentTitle: 'How it works',
    label: 'How it works',
    description:
      'How Vows in Vietnam introduces couples from anywhere in the world to an English-speaking wedding planner in Vietnam.',
  },
  {
    path: '/faq',
    documentTitle: 'FAQ',
    label: 'FAQ',
    description:
      'Answers for couples planning a wedding in Vietnam: cost, visas, legal marriage, timing, and how the introduction to a planner works.',
  },
  {
    path: '/calculator',
    documentTitle: 'Wedding cost calculator',
    label: 'Budget calculator',
    description:
      'Estimate a Vietnam wedding, line by line. A tight range in your currency, with an email before the total. Figures are estimates, not quotes. Event and vendor costs only: excludes flights and accommodation.',
  },
  {
    path: '/destinations',
    documentTitle: 'Wedding destinations in Vietnam',
    label: 'Destinations',
    description:
      'Where to marry in Vietnam: Hoi An, Da Nang, Hue, Phu Quoc, Ha Long Bay, Sapa, Da Lat and ten more. Weather, airports, venue styles and indicative costs.',
  },
  {
    path: '/blog',
    documentTitle: 'Journal',
    label: 'Journal',
    description:
      'Planning guides for a wedding in Vietnam: destinations, seasons, paperwork, budgets and how to look after guests.',
  },
  {
    path: '/about',
    documentTitle: 'About',
    label: 'About',
    description:
      'Vows in Vietnam introduces couples from around the world to English-speaking wedding planners in Vietnam.',
  },
  {
    path: '/our-story',
    documentTitle: 'Our story',
    label: 'Our story',
    description:
      'We are Australians who visited Vietnam, fell in love with the country, and got married there. This is why we built Vows in Vietnam for other Aussie couples.',
  },
  {
    path: '/enquire',
    documentTitle: 'Enquire',
    label: 'Enquire',
    description:
      'Ask to be contacted by an English-speaking wedding planner in Vietnam. Tell us where you are travelling from, the guest count, and the places you are considering.',
  },
  {
    path: '/privacy',
    documentTitle: 'Privacy',
    label: 'Privacy',
    description: 'How Vows in Vietnam handles the details you send with a wedding enquiry.',
  },
  {
    path: '/directory-terms',
    documentTitle: 'Directory Terms of Use and Disclaimer',
    label: 'Directory terms',
    description:
      'Terms of use and disclaimer for the members-only Vows in Vietnam vendor directory. The operator is in New South Wales, Australia.',
  },
];

export const PRIMARY_PAGE_PATHS = [
  '/',
  '/how-it-works',
  '/faq',
  '/calculator',
  '/destinations',
  '/blog',
  '/about',
  '/our-story',
  '/enquire',
] as const;

export const OPTIONAL_PAGE_PATHS = ['/privacy', '/directory-terms'] as const;

export function keyPage(path: string): KeyPage {
  const page = KEY_PAGES.find((item) => item.path === path);
  if (!page) throw new Error(`Unknown key page: ${path}`);
  return page;
}

/** Short facts already stated on the homepage, in a form an answer engine can quote. */
export const IN_SHORT = [
  'You tell us the shape of the wedding. We introduce you to an English-speaking planner who already works in that part of Vietnam.',
  'The introduction is free, and you are not obliged to continue if the fit is wrong.',
  'You then plan directly with the planner. We do not design the day.',
  'A members-only vendor directory sits behind a sign-in. It is not part of the public guides, and a listing there is not a recommendation.',
  'The calculator, and the figures on destination pages, are estimates. They are not quotes.',
  'Couples travel from many countries, including Australia. Say where you live so the planner knows which flights, time zones and paperwork to expect.',
];

const AUSTRALIA_FAQ: Faq = {
  question: 'We are travelling from Australia. What should we say?',
  answer:
    'Say that you live in Australia, and the city you would fly from if you know it. The introduction works the same wherever you live. A planner can then talk about flight time and the time difference. Many couples hold a symbolic ceremony in Vietnam and register the marriage at home. Whether you can legally marry in Vietnam depends on your nationalities and the documents required at the time. The calculator can show its estimate in Australian dollars. That figure is an estimate, not a quote.',
};

export const HOME_FAQS: Faq[] = [
  {
    question: 'Do you plan the wedding yourselves?',
    answer:
      'No. We introduce you to an English-speaking wedding planner who lives and works in Vietnam. You plan the day with them, directly.',
  },
  {
    question: 'Do couples have to be from a particular country?',
    answer:
      'No. The introduction is for couples travelling from anywhere. Tell us where you live so the planner knows which flights, time zones and paperwork to expect.',
  },
  AUSTRALIA_FAQ,
  {
    question: 'Is there a fee for the introduction?',
    answer:
      'No. There is nothing to pay us to be put in touch, and you are not obliged to continue if the fit is wrong.',
  },
  {
    question: 'Will the ceremony be legally binding?',
    answer:
      'Sometimes, and often not. Many couples hold a symbolic ceremony in Vietnam and register the marriage at home. A legal marriage in Vietnam is possible for some nationalities, with documents that vary. It is not something to assume. Read the legal guide, then confirm the current rules with your embassy and the planner.',
  },
];

export const SITE_FAQS: Faq[] = [
  {
    question: 'Who is this for?',
    answer:
      'Couples anywhere in the world who want to marry in Vietnam and would like an English-speaking planner on the ground. You do not need to be from Australia, or from anywhere in particular.',
  },
  AUSTRALIA_FAQ,
  {
    question: 'Do you plan the wedding?',
    answer:
      'No. We introduce you to a planner. Design, suppliers, timelines and payments are between you and them.',
  },
  {
    question: 'Is the introduction free?',
    answer:
      'Yes. There is no fee to be put in touch, and no obligation to continue if the conversation is not right.',
  },
  {
    question: 'Why are no planner companies named?',
    answer:
      'The match depends on your dates, your destination and the scale of the wedding. A public roster would pretend those things do not matter. The introduction is personal, not a directory listing.',
  },
  {
    question: 'How much does a wedding in Vietnam cost?',
    answer:
      COST_ANSWER,
  },
  {
    question: 'When should we start?',
    answer:
      'Nine to twelve months is comfortable for a popular beach month, especially if you need a room block. Six months can work outside peak season or for a small guest list. Legal paperwork, if you need it, can take longer than the flowers.',
  },
  {
    question: 'Can we legally marry in Vietnam?',
    answer:
      'Two foreigners can marry in Vietnam if they meet the conditions in Vietnamese law, and the documents — often a certificate of no impediment, translations and legalisation — depend on your nationalities. Many couples instead hold a symbolic ceremony in Vietnam and register at home, which is simpler. This is not legal advice. Confirm the current path with your embassy and the Justice Department in the province, and read our legal guide before you assume either route.',
  },
  {
    question: 'Do guests need a visa?',
    answer:
      'It depends on the passport. Many nationalities can apply for an e-visa online. Rules and fees change, so check the official Vietnamese immigration guidance before flights are booked. A planner can remind you. They cannot grant the visa.',
  },
  {
    question: 'What if we have not chosen a destination?',
    answer:
      'Say “not sure yet” on the form and tell us what matters: beach, city, cool weather, a short guest list, a non-stop flight. The first conversation can be about places, not just suppliers.',
  },
  {
    question: 'Who pays for guest hotels and flights?',
    answer:
      'Usually the guests. The calculator does not add anyone’s airfares or rooms, the couple’s or the guests’. Resorts will often hold a block of rooms at a group rate, which guests then book themselves. Ask the planner to explain the release date so unused rooms do not become your bill.',
  },
  {
    question: 'What does the budget calculator include?',
    answer:
      'The lines you leave on: venue and setup, dinner, drinks, photography, extra flowers and styling, music, a celebrant, hair and makeup, guest transfers, and an optional independent planner (a resort’s own coordinator is usually included). A welcome dinner and a farewell brunch are optional add-ons, off by default. Prices were recalibrated on 13 December 2026 against published Vietnam venue packages and local vendor rates. Flights and accommodation are not included, for the couple or the guests. The total stays hidden until you leave an email. Figures are estimates, shown in a few currencies at fixed rates. It is not a supplier quote.',
  },
  {
    question: 'How do we get in touch?',
    answer: `Use the enquiry form, or email ${SITE.email}. If the form on a preview of this site says it is not connected yet, email is the reliable path.`,
  },
];

/** Page prose used only in llms-full.txt. Keep it aligned with the Astro pages. */
export function pageNotes(path: string): string {
  switch (path) {
    case '/':
      return [
        'Vows in Vietnam introduces couples to an English-speaking wedding planner who lives and works in Vietnam. Couples come from everywhere. The site is not a venue directory and not a package factory.',
        '',
        'In short:',
        ...IN_SHORT.map((item) => `- ${item}`),
        '',
        'Questions on the homepage:',
        '',
        faqsToMarkdown(HOME_FAQS),
      ].join('\n');
    case '/how-it-works':
      return [
        'You send an enquiry with the outline: names, where you live, a destination if you have one, a season, a guest count, and a budget range if you have one. “Not sure yet” is an acceptable budget answer. Calculator figures are a starting point for the conversation, not an agreed price.',
        '',
        'We read the note and introduce you to a planner who works in Vietnam and can speak with you in English. The introduction is free. You are not obliged to continue, and you are not signing anything with us. Planner companies are not listed on the public introduction pages. A separate members-only vendor directory exists for invited accounts and is not copied into this file.',
        '',
        'From there you work directly with the planner. Contracts, payments and the creative work sit between you and the planner and the suppliers they bring in.',
        '',
        'We do not design the flowers, book the band, or stand in for the planner on the day. We do not sell one package that pretends every beach in Vietnam costs the same. We do not give legal advice. Rules for marrying in Vietnam depend on nationality and change.',
      ].join('\n');
    case '/faq':
      return faqsToMarkdown(SITE_FAQS);
    case '/calculator':
      return 'Set the guest list, the place and the month, pick a style, then switch each line on or off. The range stays hidden until you leave an email, so it can be sent to you. Nothing on the page is a supplier quote. Flights and accommodation are not included, for the couple or the guests. The lines you can leave on include venue, dinner, drinks, photography, flowers, music, a celebrant, hair and makeup, a welcome or brunch, guest transfers, and an estimated planner fee. This file does not copy the price book.';
    case '/our-story':
      return 'We are Australians. We went to Vietnam on a trip and fell in love with the country, the people, the food and the landscapes. When a wedding at home looked eye-watering, we got married in Vietnam instead. It was more affordable than a wedding at home, and more memorable. We do not publish a number for our own day, because guest count, season and setting all move the budget. Getting there meant learning planners, venues, paperwork and guests travelling from Australia. Vows in Vietnam introduces other Aussie couples to an English-speaking wedding planner in Vietnam and keeps the practical guides here. We are not the people styling the tables. The introduction has no fee and no obligation to go ahead.';
    case '/directory-terms':
      return 'These public terms cover the members-only vendor directory, the account created to use it, and the record stored when someone accepts them. The operator is in New South Wales, Australia. The directory is aimed mainly at couples in Australia and lists vendors who work in Vietnam. A listing is not an introduction arranged for a fee, not a recommendation, and not a contract. Nothing in the directory is legal, financial, insurance or travel advice. The directory, account pages and vendor records are members-only and are not copied into this file.';
    case '/destinations':
      return 'The destination index lists the places this site covers, from the central coast to the islands and the far north. Each destination page has weather, airports, venue styles, indicative costs and questions. Indicative costs are not quotes.';
    case '/blog':
      return 'Practical notes on marrying in Vietnam. A post is omitted from the site until its publication date, using the calendar day in Australia/Sydney. The full text of every published guide is included later in this file.';
    case '/about':
      return `Vows in Vietnam is for couples who want to marry in Vietnam and do not already have a planner there. It is an introduction, not a wedding factory. The same Saturday can be a different kind of day in two parts of the country, so the introduction is to a planner who works in the relevant place. Planner brands are not published on the public pages. A members-only vendor directory is separate and is not copied into this file. The guides and the calculator exist so the first conversation is a better one. Costs on the site are estimates. Weather notes describe the pattern, not a forecast for a particular weekend. Questions that are not an enquiry yet can go to ${SITE.email}.`;
    case '/enquire':
      return `Tell us where you are travelling from, the guest count, and the places you are considering. There is no fee for the introduction, and no obligation to go ahead. A planner writes to you, usually by email. You can also write directly to ${SITE.email}.`;
    case '/privacy':
      return [
        `The enquiry form asks for names, email, an optional phone number, the country you are travelling from, destinations, timing, guest count, budget, ceremony style, and a message. Those details are used to make the introduction and to reply. Do not include passport numbers in the form.`,
        '',
        'The calculator asks for an email before it shows the estimate. Name is optional. A separate checkbox, which is not ticked for you, asks whether you want occasional planning notes by email. Those notes are sent only if you tick it. Asking for the estimate is not a request for marketing email. With the email, the site stores the estimate: destination, guest count, month, the lines switched on, any quotes typed, the currency, the totals, and the browser user agent. That record is not publicly readable and is not sold.',
        '',
        `The enquiry is delivered to ${SITE.email} and then to the planner who is introduced. Enquiries are not sold and are not added to a newsletter.`,
        '',
        'The vendor directory is for people who are invited. There is no public sign-up. An account stores the email and a password hash with the authentication provider. The password itself is not visible to the site. Accepting the directory terms stores the account id, the terms version, the date and time, and the browser user agent.',
        '',
        'The destination map loads tiles in the browser from OpenFreeMap. The site does not set advertising cookies. Vercel Web Analytics counts visitors and which pages they open. That script is served from this site, it does not set a cookie, and it does not identify a person. Members who sign in receive cookies that keep that session. The host (Vercel) may keep ordinary server logs.',
        '',
        `You can ask for an enquiry, a calculator entry, or a directory account to be deleted by writing to ${SITE.email}.`,
      ].join('\n');
    default:
      return '';
  }
}

export function faqsToMarkdown(faqs: Faq[]): string {
  return faqs.map((faq) => `**${faq.question}**\n\n${faq.answer}`).join('\n\n');
}
