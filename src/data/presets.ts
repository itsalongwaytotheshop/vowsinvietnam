export type Level = 'budget' | 'mid' | 'premium';

export interface PresetLine {
  level: Level;
  enabled: boolean;
}

export interface StylePreset {
  id: string;
  name: string;
  summary: string;
  /** Filename in src/assets/images. The photograph is of Vietnam. */
  image: string;
  imageAlt: string;
  /** Value on the enquiry form’s ceremony list. */
  ceremonyStyle: string;
  lines: Record<string, PresetLine>;
}

const on = (level: Level): PresetLine => ({ level, enabled: true });
const off = (level: Level): PresetLine => ({ level, enabled: false });

export const PRESETS: StylePreset[] = [
  {
    id: 'beach',
    name: 'Beach gathering',
    summary: 'A barefoot ceremony and dinner by the water.',
    image: 'da-nang.jpg',
    imageAlt: 'My Khe Beach in Đà Nẵng, Vietnam',
    ceremonyStyle: 'Beach ceremony',
    lines: {
      venue: on('mid'),
      food: on('mid'),
      drinks: on('mid'),
      photo: on('mid'),
      flowers: on('mid'),
      music: on('budget'),
      celebrant: on('mid'),
      hair: on('mid'),
      welcome: off('mid'),
      brunch: off('mid'),
      transfers: on('mid'),
      stay: on('mid'),
      planner: on('mid'),
    },
  },
  {
    id: 'resort',
    name: 'Resort weekend',
    summary: 'Ceremony, dinner, and a welcome meal at a hotel.',
    image: 'blog-choosing-a-wedding-venue-in-vietnam.jpg',
    imageAlt: 'Sunrise over a beach resort in Quy Nhơn, Vietnam',
    ceremonyStyle: 'Resort or hotel',
    lines: {
      venue: on('mid'),
      food: on('mid'),
      drinks: on('mid'),
      photo: on('mid'),
      flowers: on('mid'),
      music: on('mid'),
      celebrant: on('mid'),
      hair: on('mid'),
      welcome: on('mid'),
      brunch: on('mid'),
      transfers: on('mid'),
      stay: on('mid'),
      planner: on('mid'),
    },
  },
  {
    id: 'garden',
    name: 'Garden and villa',
    summary: 'A villa or garden, with more of the budget in the flowers.',
    image: 'blog-private-villa-weddings-vietnam.jpg',
    imageAlt: 'A low resort beside the water at Dương Tơ, Phú Quốc, Vietnam',
    ceremonyStyle: 'Garden or villa',
    lines: {
      venue: on('mid'),
      food: on('mid'),
      drinks: on('budget'),
      photo: on('mid'),
      flowers: on('premium'),
      music: on('budget'),
      celebrant: on('mid'),
      hair: on('mid'),
      welcome: on('mid'),
      brunch: off('mid'),
      transfers: on('budget'),
      stay: on('mid'),
      planner: on('mid'),
    },
  },
  {
    id: 'heritage',
    name: 'Heritage and city',
    summary: 'A courtyard or citadel garden, then a seated dinner.',
    image: 'hue.jpg',
    imageAlt: 'A gate in the Imperial City of Huế, Vietnam',
    ceremonyStyle: 'Heritage or historical venue',
    lines: {
      venue: on('mid'),
      food: on('mid'),
      drinks: on('mid'),
      photo: on('mid'),
      flowers: on('mid'),
      music: on('mid'),
      celebrant: on('mid'),
      hair: on('mid'),
      welcome: off('mid'),
      brunch: off('budget'),
      transfers: on('mid'),
      stay: on('mid'),
      planner: on('mid'),
    },
  },
  {
    id: 'intimate',
    name: 'Intimate escape',
    summary: 'A tiny group. Fewer lines, and the ones you keep stay modest.',
    image: 'sapa.jpg',
    imageAlt: 'Rice terraces in Sa Pa, Vietnam',
    ceremonyStyle: 'Intimate elopement',
    lines: {
      venue: on('budget'),
      food: on('budget'),
      drinks: on('budget'),
      photo: on('mid'),
      flowers: on('budget'),
      music: off('budget'),
      celebrant: on('mid'),
      hair: on('budget'),
      welcome: off('budget'),
      brunch: off('budget'),
      transfers: off('budget'),
      stay: on('budget'),
      planner: on('budget'),
    },
  },
];

export const DEFAULT_PRESET_ID = 'resort';

export function presetById(id: string | null | undefined): StylePreset {
  return PRESETS.find((preset) => preset.id === id) ?? PRESETS.find((preset) => preset.id === DEFAULT_PRESET_ID)!;
}
