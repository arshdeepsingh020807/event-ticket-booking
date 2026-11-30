import type { EventBody, VenueBody } from '@houseful/shared';

/** All names are fictional; no real artists, teams or venues are represented. */

export const categories = [
  { slug: 'concerts', name: 'Concerts' },
  { slug: 'cricket', name: 'Cricket' },
  { slug: 'sports', name: 'Sports' },
  { slug: 'comedy', name: 'Comedy' },
  { slug: 'theatre', name: 'Theatre' },
  { slug: 'festivals', name: 'Festivals' },
];

const arc = (start: number, rows: number, radius: number, span = 50) => ({
  kind: 'arc' as const,
  cx: 0,
  cy: 0,
  radius,
  startAngle: start,
  endAngle: start + span,
  rows,
});

export const venues: (VenueBody & { key: string })[] = [
  {
    key: 'theatre',
    name: 'Lotus Grand Theatre',
    city: 'Mumbai',
    address: 'Marine Lines, Mumbai 400020',
    kind: 'THEATRE',
    stageLabel: 'Stage',
    stage: { x: -230, y: -150, width: 460, height: 64, shape: 'rect' },
    sections: [
      {
        code: 'ORC',
        name: 'Orchestra',
        geometry: { kind: 'rows', x: -209, y: -40, rows: 10, seatsPerRow: 20, rotation: 0, curve: 24 },
        accessibleSeats: ['J-1', 'J-2', 'J-19', 'J-20'],
      },
      {
        code: 'LW',
        name: 'Left Wing',
        geometry: { kind: 'rows', x: -500, y: 40, rows: 8, seatsPerRow: 8, rotation: -22, curve: 0 },
        accessibleSeats: [],
      },
      {
        code: 'RW',
        name: 'Right Wing',
        geometry: { kind: 'rows', x: 345, y: -26, rows: 8, seatsPerRow: 8, rotation: 22, curve: 0 },
        accessibleSeats: [],
      },
      {
        code: 'BAL',
        name: 'Balcony',
        geometry: { kind: 'rows', x: -297, y: 260, rows: 6, seatsPerRow: 28, rotation: 0, curve: 30 },
        accessibleSeats: [],
      },
    ],
  },
  {
    key: 'stadium',
    name: 'Sabarmati Cricket Ground',
    city: 'Ahmedabad',
    address: 'Motera Road, Ahmedabad 380005',
    kind: 'STADIUM',
    stageLabel: 'Pitch',
    stage: { x: -170, y: -200, width: 340, height: 400, shape: 'oval' },
    sections: [
      { code: 'N', name: 'North Stand', geometry: arc(-115, 10, 270), accessibleSeats: ['A-1', 'A-2'] },
      { code: 'NE', name: 'North-East Stand', geometry: arc(-55, 10, 270), accessibleSeats: [] },
      { code: 'SE', name: 'South-East Stand', geometry: arc(5, 10, 270), accessibleSeats: [] },
      { code: 'S', name: 'South Stand', geometry: arc(65, 10, 270), accessibleSeats: ['A-1', 'A-2'] },
      { code: 'SW', name: 'South-West Stand', geometry: arc(125, 10, 270), accessibleSeats: [] },
      { code: 'PAV', name: 'Pavilion', geometry: arc(185, 10, 270), accessibleSeats: ['A-1', 'A-2', 'A-3'] },
    ],
  },
  {
    key: 'arena',
    name: 'Skyline Arena',
    city: 'Bengaluru',
    address: 'Outer Ring Road, Bengaluru 560103',
    kind: 'ARENA',
    stageLabel: 'Stage',
    stage: { x: -210, y: -290, width: 420, height: 72, shape: 'rect' },
    sections: [
      {
        code: 'FL',
        name: 'Floor',
        geometry: { kind: 'rows', x: -286, y: -170, rows: 10, seatsPerRow: 27, rotation: 0, curve: 0 },
        accessibleSeats: ['J-1', 'J-27'],
      },
      {
        code: 'L',
        name: 'Lower Left',
        geometry: { kind: 'arc', cx: 0, cy: -230, radius: 462, startAngle: 126, endAngle: 166, rows: 8 },
        accessibleSeats: [],
      },
      {
        code: 'C',
        name: 'Lower Centre',
        geometry: { kind: 'arc', cx: 0, cy: -230, radius: 462, startAngle: 70, endAngle: 110, rows: 8 },
        accessibleSeats: ['A-1', 'A-2'],
      },
      {
        code: 'R',
        name: 'Lower Right',
        geometry: { kind: 'arc', cx: 0, cy: -230, radius: 462, startAngle: 14, endAngle: 54, rows: 8 },
        accessibleSeats: [],
      },
    ],
  },
];

type SeedEvent = Omit<
  EventBody,
  'categoryId' | 'venueId' | 'startsAt' | 'endsAt' | 'saleStartsAt' | 'tierRules' | 'flashSaleEndsAt'
> & {
  category: string;
  venue: string;
  /** Days from the seed run, so the catalogue always has upcoming events. */
  inDays: number;
  /** Local IST start time. */
  at: string;
  hours: number;
  flashHours?: number;
  rules: { section: string; tier: string; rows?: string[] }[];
};

const theatreRules = (front: string, mid: string, back: string) => [
  { section: 'ORC', tier: mid },
  { section: 'ORC', tier: front, rows: ['A', 'B', 'C', 'D'] },
  { section: 'LW', tier: mid },
  { section: 'RW', tier: mid },
  { section: 'BAL', tier: back },
];
const stadiumRules = (premium: string, standard: string) => [
  ...['N', 'NE', 'SE', 'S', 'SW'].map((section) => ({ section, tier: standard })),
  { section: 'PAV', tier: premium },
];
const arenaRules = (floor: string, lower: string) => [
  { section: 'FL', tier: floor },
  ...['L', 'C', 'R'].map((section) => ({ section, tier: lower })),
];

const RED = '#C8341B';
const GOLD = '#B7791F';
const TEAL = '#0F766E';
const BLUE = '#1D4ED8';

export const events: SeedEvent[] = [
  {
    title: 'Neon Monsoon: The Arena Tour',
    category: 'concerts',
    venue: 'arena',
    organiser: 'Skyline Live',
    imageKey: 'neon-monsoon',
    description:
      'An electronic pop spectacle with a full live band, a 40-metre LED wall and a closing set that runs past midnight. Doors open 90 minutes before the show.',
    inDays: 9,
    at: '19:30',
    hours: 3,
    status: 'ON_SALE',
    isFeatured: true,
    isFlashSale: true,
    flashHours: 30,
    tiers: [
      { name: 'Floor', price: 450_000, color: RED },
      { name: 'Lower Bowl', price: 220_000, color: TEAL },
    ],
    rules: arenaRules('Floor', 'Lower Bowl'),
  },
  {
    title: 'Mumbai Monsoons vs Chennai Chargers',
    category: 'cricket',
    venue: 'stadium',
    organiser: 'Premier T20 League (demo)',
    imageKey: 'cricket-night',
    description:
      'A floodlit T20 clash between two title contenders. Gates open three hours before the first ball; outside food is not permitted.',
    inDays: 14,
    at: '19:30',
    hours: 4,
    status: 'ON_SALE',
    isFeatured: true,
    isFlashSale: false,
    tiers: [
      { name: 'Pavilion', price: 350_000, color: GOLD },
      { name: 'General Stand', price: 90_000, color: BLUE },
    ],
    rules: stadiumRules('Pavilion', 'General Stand'),
  },
  {
    title: 'The Raga Room: Sitar & Strings',
    category: 'concerts',
    venue: 'theatre',
    organiser: 'Lotus Arts Trust',
    imageKey: 'raga-room',
    description:
      'An intimate evening of Hindustani classical music, from an alaap at dusk to a fiery jhala finale, accompanied by tabla and a string quartet.',
    inDays: 6,
    at: '18:30',
    hours: 2.5,
    status: 'ON_SALE',
    isFeatured: true,
    isFlashSale: false,
    tiers: [
      { name: 'Premium', price: 250_000, color: RED },
      { name: 'Classic', price: 150_000, color: TEAL },
      { name: 'Balcony', price: 80_000, color: BLUE },
    ],
    rules: theatreRules('Premium', 'Classic', 'Balcony'),
  },
  {
    title: 'Laugh Riot: Saturday Late Show',
    category: 'comedy',
    venue: 'theatre',
    organiser: 'Open Mic Collective',
    imageKey: 'comedy-mic',
    description:
      'Five rising stand-up comics, one fearless host and absolutely no topic off limits. Recommended for ages 16 and above.',
    inDays: 4,
    at: '21:00',
    hours: 2,
    status: 'ON_SALE',
    isFeatured: false,
    isFlashSale: true,
    flashHours: 20,
    tiers: [
      { name: 'Front Rows', price: 120_000, color: RED },
      { name: 'Standard', price: 79_900, color: TEAL },
      { name: 'Balcony', price: 49_900, color: BLUE },
    ],
    rules: theatreRules('Front Rows', 'Standard', 'Balcony'),
  },
  {
    title: 'Bengaluru Bulls Kabaddi Showdown',
    category: 'sports',
    venue: 'arena',
    organiser: 'Pro Kabaddi Circuit (demo)',
    imageKey: 'kabaddi',
    description:
      'Fast raids, bone-crunching tackles and a home crowd that never sits down. A double-header featuring four of the season’s top teams.',
    inDays: 18,
    at: '20:00',
    hours: 3,
    status: 'ON_SALE',
    isFeatured: false,
    isFlashSale: false,
    tiers: [
      { name: 'Courtside', price: 180_000, color: RED },
      { name: 'Lower Bowl', price: 60_000, color: TEAL },
    ],
    rules: arenaRules('Courtside', 'Lower Bowl'),
  },
  {
    title: 'Hamlet, Retold',
    category: 'theatre',
    venue: 'theatre',
    organiser: 'Marine Lines Repertory',
    imageKey: 'hamlet',
    description:
      'Shakespeare’s tragedy reimagined in 1970s Bombay, performed in English and Hindustani with a live score. Running time 2 hours 40 minutes with one interval.',
    inDays: 11,
    at: '19:00',
    hours: 3,
    status: 'ON_SALE',
    isFeatured: false,
    isFlashSale: false,
    tiers: [
      { name: 'Premium', price: 180_000, color: RED },
      { name: 'Classic', price: 110_000, color: TEAL },
      { name: 'Balcony', price: 60_000, color: BLUE },
    ],
    rules: theatreRules('Premium', 'Classic', 'Balcony'),
  },
  {
    title: 'Gujarat Giants vs Kolkata Comets',
    category: 'cricket',
    venue: 'stadium',
    organiser: 'Premier T20 League (demo)',
    imageKey: 'cricket-day',
    description:
      'A sold-out-every-season rivalry under Ahmedabad lights. Expect a packed house and a playoff spot on the line.',
    inDays: 25,
    at: '15:30',
    hours: 4,
    status: 'ON_SALE',
    isFeatured: false,
    isFlashSale: true,
    flashHours: 44,
    tiers: [
      { name: 'Pavilion', price: 300_000, color: GOLD },
      { name: 'General Stand', price: 75_000, color: BLUE },
    ],
    rules: stadiumRules('Pavilion', 'General Stand'),
  },
  {
    title: 'Sufi Nights Under the Stars',
    category: 'festivals',
    venue: 'stadium',
    organiser: 'Riverfront Festivals',
    imageKey: 'sufi-night',
    description:
      'Qawwali ensembles and folk collectives from across the subcontinent in a five-hour open-air celebration. Food stalls open from 5 pm.',
    inDays: 32,
    at: '18:00',
    hours: 5,
    status: 'ON_SALE',
    isFeatured: true,
    isFlashSale: false,
    tiers: [
      { name: 'Pavilion', price: 200_000, color: GOLD },
      { name: 'General Stand', price: 60_000, color: BLUE },
    ],
    rules: stadiumRules('Pavilion', 'General Stand'),
  },
  {
    title: 'Indie Jam: Bombay Basement Sessions',
    category: 'concerts',
    venue: 'theatre',
    organiser: 'Basement Records',
    imageKey: 'indie-jam',
    description:
      'Three indie bands, one stage, zero filler. Guitar-driven sets from the city’s most talked-about new acts.',
    inDays: 20,
    at: '20:00',
    hours: 3,
    status: 'ON_SALE',
    isFeatured: false,
    isFlashSale: false,
    tiers: [
      { name: 'Premium', price: 150_000, color: RED },
      { name: 'Classic', price: 99_900, color: TEAL },
      { name: 'Balcony', price: 59_900, color: BLUE },
    ],
    rules: theatreRules('Premium', 'Classic', 'Balcony'),
  },
  {
    title: 'Crowd Work: An Evening of Improv',
    category: 'comedy',
    venue: 'arena',
    organiser: 'Open Mic Collective',
    imageKey: 'improv',
    description:
      'Every scene is built from audience suggestions, so no two nights are the same. Arrive early for the warm-up games.',
    inDays: 15,
    at: '19:30',
    hours: 2,
    status: 'ON_SALE',
    isFeatured: false,
    isFlashSale: false,
    tiers: [
      { name: 'Floor', price: 110_000, color: RED },
      { name: 'Lower Bowl', price: 59_900, color: TEAL },
    ],
    rules: arenaRules('Floor', 'Lower Bowl'),
  },
  {
    title: 'Kathak Confluence',
    category: 'theatre',
    venue: 'theatre',
    organiser: 'Lotus Arts Trust',
    imageKey: 'kathak',
    description:
      'Twelve dancers trace three centuries of Kathak, from Mughal court pieces to contemporary choreography set to electronic tabla.',
    inDays: 38,
    at: '18:30',
    hours: 2.5,
    status: 'ON_SALE',
    isFeatured: false,
    isFlashSale: false,
    tiers: [
      { name: 'Premium', price: 160_000, color: RED },
      { name: 'Classic', price: 95_000, color: TEAL },
      { name: 'Balcony', price: 50_000, color: BLUE },
    ],
    rules: theatreRules('Premium', 'Classic', 'Balcony'),
  },
  {
    title: 'Harbour Lights Food & Music Festival',
    category: 'festivals',
    venue: 'arena',
    organiser: 'Riverfront Festivals',
    imageKey: 'food-festival',
    description:
      'Forty food counters, two stages and a closing set by a surprise headliner. Seated tickets include a tasting pass for five counters.',
    inDays: 45,
    at: '16:00',
    hours: 6,
    status: 'ON_SALE',
    isFeatured: false,
    isFlashSale: false,
    tiers: [
      { name: 'Floor', price: 250_000, color: RED },
      { name: 'Lower Bowl', price: 120_000, color: TEAL },
    ],
    rules: arenaRules('Floor', 'Lower Bowl'),
  },
];
