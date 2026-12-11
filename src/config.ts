/**
 * Site-wide configuration
 */

export const SITE = {
  name: 'Vows in Vietnam',
  description: 'Your dream destination wedding in Vietnam. We connect international couples with experienced, English-speaking local wedding planners.',
  url: 'https://vowsinvietnam.com',
  email: 'hello@vowsinvietnam.com',
  defaultLocale: 'en',
};

/**
 * Enquiry form endpoint.
 * TODO: William — set PUBLIC_FORM_ENDPOINT to the real Formspree URL
 * (https://formspree.io/f/xxxxxxxx). Until then the placeholder is used and
 * the form explains that it is not yet connected to a live inbox.
 */
const publicEnv = import.meta.env ?? {};
export const FORM_ENDPOINT =
  publicEnv.PUBLIC_FORM_ENDPOINT || 'https://formspree.io/f/YOUR_FORM_ID';

export const FORM_ENDPOINT_IS_PLACEHOLDER = FORM_ENDPOINT.includes('YOUR_FORM_ID');

/**
 * WhatsApp click-to-chat. Empty until PUBLIC_WHATSAPP_NUMBER is set at build
 * time, which is what hides the button.
 */
const whatsappRaw =
  typeof publicEnv.PUBLIC_WHATSAPP_NUMBER === 'string' ? publicEnv.PUBLIC_WHATSAPP_NUMBER : '';
export const WHATSAPP_NUMBER = whatsappRaw.replace(/\D/g, '');
export const WHATSAPP_PREFILL =
  "Hi, we're planning a wedding in Vietnam and found you on vowsinvietnam.com.";
export const WHATSAPP_LINK = WHATSAPP_NUMBER
  ? `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(WHATSAPP_PREFILL)}`
  : '';

/**
 * Currency configuration for the calculator
 * Rates are approximate and noted as such to users
 */
export const CURRENCIES = {
  USD: { symbol: '$', rate: 1, name: 'US Dollar' },
  AUD: { symbol: 'A$', rate: 1.55, name: 'Australian Dollar' },
  GBP: { symbol: '£', rate: 0.79, name: 'British Pound' },
  EUR: { symbol: '€', rate: 0.92, name: 'Euro' },
  SGD: { symbol: 'S$', rate: 1.35, name: 'Singapore Dollar' },
} as const;

export type CurrencyCode = keyof typeof CURRENCIES;

/**
 * Vietnam wedding destination slugs (canonical list)
 */
export const DESTINATION_SLUGS = [
  'hoi-an',
  'da-nang',
  'hue',
  'phu-quoc',
  'nha-trang',
  'cam-ranh',
  'quy-nhon',
  'mui-ne',
  'ho-tram',
  'con-dao',
  'ho-chi-minh-city',
  'hanoi',
  'ha-long-bay',
  'ninh-binh',
  'sapa',
  'da-lat',
] as const;

export type DestinationSlug = typeof DESTINATION_SLUGS[number];

/**
 * Destination regions for mega menu grouping
 */
export const DESTINATION_REGIONS = {
  central: {
    name: 'Central',
    slugs: ['hoi-an', 'da-nang', 'hue', 'quy-nhon', 'nha-trang', 'cam-ranh', 'da-lat'] as DestinationSlug[],
  },
  south: {
    name: 'South',
    slugs: ['phu-quoc', 'mui-ne', 'ho-tram', 'con-dao', 'ho-chi-minh-city'] as DestinationSlug[],
  },
  north: {
    name: 'North',
    slugs: ['hanoi', 'ha-long-bay', 'ninh-binh', 'sapa'] as DestinationSlug[],
  },
} as const;

/**
 * Blog categories
 */
export const BLOG_CATEGORIES = [
  'Planning',
  'Destinations',
  'Legal & Paperwork',
  'Budget & Costs',
  'Culture & Traditions',
  'Venues',
  'Seasons & Weather',
  'Guests & Travel',
  'Vendors',
  'Inspiration',
] as const;

export type BlogCategory = typeof BLOG_CATEGORIES[number];

/**
 * Ceremony styles for the enquiry form
 */
export const CEREMONY_STYLES = [
  'Beach ceremony',
  'Resort or hotel',
  'Garden or villa',
  'Heritage or historical venue',
  'Rice terrace or countryside',
  'Cruise or yacht',
  'Intimate elopement',
  'Traditional Vietnamese elements',
  'Not sure yet',
] as const;

/**
 * Budget ranges for forms
 */
export const BUDGET_RANGES = [
  { value: 'under-15k', label: 'Under $15,000 USD' },
  { value: '15k-30k', label: '$15,000 – $30,000 USD' },
  { value: '30k-50k', label: '$30,000 – $50,000 USD' },
  { value: '50k-80k', label: '$50,000 – $80,000 USD' },
  { value: '80k-plus', label: '$80,000+ USD' },
  { value: 'not-sure', label: 'Not sure yet' },
] as const;

/**
 * Guest count ranges
 */
export const GUEST_COUNTS = [
  { value: '2-10', label: '2–10 guests (elopement/micro)' },
  { value: '11-30', label: '11–30 guests (intimate)' },
  { value: '31-50', label: '31–50 guests' },
  { value: '51-80', label: '51–80 guests' },
  { value: '81-120', label: '81–120 guests' },
  { value: '120-plus', label: '120+ guests' },
] as const;
