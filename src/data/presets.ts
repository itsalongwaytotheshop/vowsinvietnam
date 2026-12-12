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
    id: 'local',
    name: 'Local and simple',
    summary: 'A restaurant, garden or beach club with local vendors. The venue coordinator runs the day.',
    image: 'hoi-an.jpg',
    imageAlt: 'Silk lanterns and traditional dress in a Hoi An shop',
    ceremonyStyle: 'Not sure yet',
    lines: {
      venue: on('budget'),
      food: on('budget'),
      drinks: on('budget'),
      photo: on('budget'),
      flowers: on('budget'),
      music: on('budget'),
      celebrant: on('budget'),
      hair: on('budget'),
      welcome: off('budget'),
      brunch: off('budget'),
      transfers: on('budget'),
      planner: on('budget'),
    },
  },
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
      planner: on('mid'),
    },
  },
  {
    id: 'resort',
    name: 'Resort wedding',
    summary: 'Ceremony, dinner and drinks at a resort. Add a welcome dinner if you like.',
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
      welcome: off('mid'),
      brunch: off('mid'),
      transfers: on('mid'),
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
      welcome: off('mid'),
      brunch: off('mid'),
      transfers: on('budget'),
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
      brunch: off('mid'),
      transfers: on('mid'),
      planner: on('mid'),
    },
  },
  {
    id: 'luxury',
    name: 'Five-star resort',
    summary: 'A luxury resort, premium menus and drinks, a full creative team and an independent planner.',
    image: 'phu-quoc.jpg',
    imageAlt: 'Waves and a small offshore islet on a Phú Quốc beach, Vietnam',
    ceremonyStyle: 'Resort or hotel',
    lines: {
      venue: on('premium'),
      food: on('premium'),
      drinks: on('premium'),
      photo: on('premium'),
      flowers: on('premium'),
      music: on('premium'),
      celebrant: on('premium'),
      hair: on('premium'),
      welcome: off('premium'),
      brunch: off('premium'),
      transfers: on('premium'),
      planner: on('premium'),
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
      planner: on('budget'),
    },
  },
];

export const DEFAULT_PRESET_ID = 'resort';

export function presetById(id: string | null | undefined): StylePreset {
  return PRESETS.find((preset) => preset.id === id) ?? PRESETS.find((preset) => preset.id === DEFAULT_PRESET_ID)!;
}
