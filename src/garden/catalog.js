// Rose & Root botanical catalog, Swedish seasonal intelligence, personalities, quests & SVG art.

export const CARE_TYPES = ['Tropical', 'Succulent', 'Trailing', 'Mediterranean', 'Citrus', 'Other'];

export const GENERAL_PROFILE = {
  id: 'general',
  name: 'General houseplant care',
  latin: 'Species not identified',
  type: 'Other',
  art: 'pilea',
  light: 'Start with bright, indirect natural light and adjust once identified.',
  water: 'Check the growing medium before watering. Never water by calendar alone.',
  soil: 'Use a free-draining mix suited to the plant.',
  extra: 'Ask Ruthy to identify the species for tailored care notes.',
  checks: [7, 5, 7, 10],
  seasonalNotes: [
    'Watch for new growth and adjust care gradually.',
    'Check soil more often during warm, bright days.',
    'Ease back on watering as light and growth slow.',
    'Prioritise bright light and feel the soil before watering.',
  ],
  sources: [],
};

export const PLANTS = [
  { id: 'monstera', name: 'Monstera deliciosa', latin: 'Monstera deliciosa', type: 'Tropical', art: 'monstera', light: 'Bright, indirect light', water: 'Let the top 3–5 cm dry. Water thoroughly, then empty the saucer.', soil: 'Airy potting mix with bark and perlite; pot with drainage.', extra: 'Give climbing stems sturdy support and wipe leaves so they catch more light.', checks: [7, 5, 9, 12] },
  { id: 'pothos', name: 'Golden pothos', latin: 'Epipremnum aureum', type: 'Trailing', art: 'pothos', light: 'Medium to bright, indirect light', water: 'Let the top few cm dry; avoid leaving roots in standing water.', soil: 'Loose, well-draining indoor potting mix.', extra: 'Take a cutting below a node to grow a new plant. Brighter indirect light preserves golden markings.', checks: [7, 5, 9, 12] },
  { id: 'begonia', name: 'Polka dot begonia', latin: 'Begonia maculata', type: 'Tropical', art: 'begonia', light: 'Bright, filtered light', water: 'Water when the surface begins to dry; keep lightly moist, never soggy.', soil: 'Airy, well-drained mix with perlite.', extra: 'Protect from harsh midday sun and keep away from dry radiator heat.', checks: [5, 4, 6, 8] },
  { id: 'pilea', name: 'Pilea', latin: 'Pilea peperomioides', type: 'Tropical', art: 'pilea', light: 'Bright, indirect light', water: 'Let the upper layer dry before watering; drain fully.', soil: 'Free-draining houseplant compost with perlite.', extra: 'Rotate gently for even growth. Separate established offsets in spring to share.', checks: [6, 5, 8, 10] },
  { id: 'rubber', name: 'Rubber plant', latin: 'Ficus elastica', type: 'Tropical', art: 'rubber', light: 'Bright, indirect light; gentle sun', water: 'Let several cm of soil dry. Reduce water when growth slows.', soil: 'Well-draining houseplant mix in a pot with drainage.', extra: 'Wipe broad leaves with a damp cloth. Avoid sudden moves and cold draughts.', checks: [8, 6, 10, 14] },
  { id: 'jade', name: 'Jade plant', latin: 'Crassula ovata', type: 'Succulent', art: 'jade', light: 'Very bright light and some direct sun', water: 'Let the mix dry throughout before watering. Never leave standing water.', soil: 'Gritty cactus/succulent mix with excellent drainage.', extra: 'Keep bright and relatively dry when winter growth slows.', checks: [12, 9, 17, 24] },
  { id: 'dracaena', name: 'Dracaena', latin: 'Dracaena spp.', type: 'Tropical', art: 'dracaena', light: 'Medium to bright, indirect light', water: 'Let the top third of the pot dry; check deeper than the surface.', soil: 'Free-draining indoor potting mix.', extra: 'If tips brown, review watering rhythm, tap-water salts, and dry air.', checks: [9, 7, 12, 16] },
  { id: 'spider', name: 'Spider plant', latin: 'Chlorophytum comosum', type: 'Trailing', art: 'spider', light: 'Bright, indirect light', water: 'Let the upper soil dry between waterings. Avoid soggy soil.', soil: 'Well-draining houseplant compost.', extra: 'Root plantlets while attached, then separate them. Watch for dry tips near heaters.', checks: [6, 4, 8, 11] },
  { id: 'cactus', name: 'Cacti', latin: 'Cactaceae', type: 'Succulent', art: 'cactus', light: 'Abundant light and sun', water: 'Let the mix dry fully; water very sparingly during winter rest.', soil: 'Gritty cactus mix in a draining pot.', extra: 'Desert cacti prefer dry winter rest; forest cacti need slightly more moisture.', checks: [14, 10, 21, 30] },
  { id: 'adansonii', name: 'Monstera adansonii', latin: 'Monstera adansonii', type: 'Tropical', art: 'adansonii', light: 'Bright, indirect light', water: 'Let the top 2–3 cm dry; water and let excess drain away.', soil: 'Airy aroid mix with bark and perlite.', extra: 'Add a trellis or let vines trail. Keep leaves clear of cold window glass.', checks: [6, 4, 8, 11] },
  { id: 'money', name: 'Money tree', latin: 'Pachira aquatica', type: 'Tropical', art: 'money', light: 'Bright, indirect light', water: 'Allow upper portion to dry; avoid a constantly wet trunk base.', soil: 'Porous indoor mix with reliable drainage.', extra: 'Keep away from draughts and check decorative outer pots for trapped water.', checks: [8, 6, 11, 15] },
  { id: 'olive', name: 'Olive tree', latin: 'Olea europaea', type: 'Mediterranean', art: 'olive', light: 'Full sun; brightest winter position', water: 'Water as top layer dries, then drain well. Much less in cool winter.', soil: 'Free-draining, loam-based container mix with grit.', extra: 'In Sweden, give bright, cool, frost-free winter shelter or supplemental light.', checks: [5, 3, 8, 14] },
  { id: 'ivy', name: 'English ivy', latin: 'Hedera helix', type: 'Trailing', art: 'ivy', light: 'Bright, indirect light; tolerates shade', water: 'Keep lightly moist; let surface dry slightly, never leave water in saucer.', soil: 'Moisture-retentive but well-draining compost.', extra: 'Enjoys cooler rooms. Inspect leaf undersides for spider mites in heated air.', checks: [5, 4, 7, 9] },
  { id: 'zz', name: 'ZZ plant', latin: 'Zamioculcas zamiifolia', type: 'Tropical', art: 'zz', light: 'Medium to bright, indirect light', water: 'Allow most of the mix to dry. Thick rhizomes store water.', soil: 'Very well-draining indoor mix.', extra: 'Growth pauses in winter—avoid over-watering to compensate for low light.', checks: [14, 10, 20, 28] },
  { id: 'birkin', name: 'Philodendron Birkin', latin: 'Philodendron ‘Birkin’', type: 'Tropical', art: 'birkin', light: 'Bright, indirect light', water: 'Let the upper few cm dry; keep airy and never waterlogged.', soil: 'Loose aroid mix with bark and perlite.', extra: 'Bright indirect light keeps the crisp white pinstripes vivid.', checks: [7, 5, 9, 12] },
  { id: 'echeveria', name: 'Echeveria', latin: 'Echeveria spp.', type: 'Succulent', art: 'echeveria', light: 'Very bright light with direct sun', water: 'Let the mix dry throughout, then soak and drain. Keep water out of rosette.', soil: 'Gritty succulent mix; drainage is essential.', extra: 'Brightest winter window or grow light prevents stretched stems.', checks: [12, 9, 18, 25] },
];

export const PERSONALITIES = {
  monstera: ['Mona', 'Big leaves, bigger dreams. Happiest with a little room to grow.'],
  pothos: ['Goldie', 'A golden-hearted daydreamer, always finding a new way to wander.'],
  begonia: ['Dotty', 'Dressed in polka dots. A little dramatic, a lot lovable.'],
  pilea: ['Pippa', 'A pocketful of green coins and a fondness for making plant babies.'],
  rubber: ['Ruby', 'Glossy leaves and quiet confidence. The elegant one in the family.'],
  jade: ['Jade', 'A patient little optimist, collecting sunshine one plump leaf at a time.'],
  dracaena: ['Daphne', 'The tall, leafy friend who makes any corner feel like home.'],
  spider: ['Sylvie', 'A cheerful tangle of ribbons, with little ones always on the way.'],
  cactus: ['Spike', 'Prickly on the outside. A sunshine-loving sweetheart at heart.'],
  adansonii: ['Annie', 'A curious climber with wonderfully holey leaves.'],
  money: ['Penny', 'A little good-luck charm with a leafy crown.'],
  olive: ['Olivia', 'Summer balcony enthusiast. Winter sunshine seeker.'],
  ivy: ['Ivy', 'A little woodland wanderer, bringing the outdoors home.'],
  zz: ['Ziggy', 'Quietly doing my thing. Slow growth is still growth.'],
  birkin: ['Bibi', 'Pinstripes, please. Every new leaf is a little work of art.'],
  echeveria: ['Echo', 'A tiny sculpted rose, happiest in a sunny little spot.'],
};

export const SEASONS = [
  {
    key: 'spring', name: 'Spring', swedish: 'Vår', months: 'March – May', symbol: '✿',
    blurb: 'Days are stretching out and new leaves are waking up.',
    quests: [
      { id: 'q-spr-feed', title: 'Restart gentle spring feeding for growing plants', supply: 'Liquid houseplant fertilizer', recurrence: 'biweekly' },
      { id: 'q-spr-repot', title: 'Check roots & repot anyone getting cosy', supply: 'Houseplant soil & perlite', recurrence: 'none' },
      { id: 'q-spr-cut', title: 'Take a spring cutting (pothos, pilea or spider)', supply: '', recurrence: 'none' },
      { id: 'q-spr-wipe', title: 'Wipe broad leaves so they soak up spring sun', supply: '', recurrence: 'monthly' },
    ],
  },
  {
    key: 'summer', name: 'Summer', swedish: 'Sommar', months: 'June – August', symbol: '☼',
    blurb: 'Long bright Swedish days—pots dry faster in warm rooms.',
    quests: [
      { id: 'q-sum-shade', title: 'Check harsh midday sun on tropical leaves', supply: '', recurrence: 'none' },
      { id: 'q-sum-balcony', title: 'Acclimatise sun-lovers (olive & succulents) outdoors', supply: '', recurrence: 'none' },
      { id: 'q-sum-feed', title: 'Summer feeding boost for active growers', supply: 'Liquid houseplant fertilizer', recurrence: 'biweekly' },
      { id: 'q-sum-portrait', title: 'Snap a summer growth portrait for before/after', supply: '', recurrence: 'monthly' },
    ],
  },
  {
    key: 'autumn', name: 'Autumn', swedish: 'Höst', months: 'September – November', symbol: '❧',
    blurb: 'Light softens—time to slow down watering and prep cosy spots.',
    quests: [
      { id: 'q-aut-in', title: 'Inspect outdoor pots for pests & bring inside before frost', supply: '', recurrence: 'none' },
      { id: 'q-aut-light', title: 'Move light-hungry friends closer to bright windows', supply: '', recurrence: 'none' },
      { id: 'q-aut-pause', title: 'Pause fertilising as growth slows for winter', supply: '', recurrence: 'none' },
      { id: 'q-aut-glass', title: 'Clean windows & dust leaves for precious autumn light', supply: '', recurrence: 'none' },
    ],
  },
  {
    key: 'winter', name: 'Winter', swedish: 'Vinter', months: 'December – February', symbol: '❄',
    blurb: 'Short days & warm radiators—less water, brighter windowsills.',
    quests: [
      { id: 'q-win-rotate', title: 'Rotate windowsill plants a quarter-turn for even light', supply: '', recurrence: 'biweekly' },
      { id: 'q-win-dust', title: 'Wipe dusty leaves so they catch winter daylight', supply: '', recurrence: 'monthly' },
      { id: 'q-win-radiator', title: 'Check leaves aren’t touching cold glass or hot radiators', supply: '', recurrence: 'none' },
      { id: 'q-win-mites', title: 'Peek under leaves for winter spider mites in dry air', supply: 'Neem oil / gentle plant soap', recurrence: 'monthly' },
    ],
  },
];

export const GARDEN_PROMPTS = [
  { question: 'What caught your eye among the leaves today?', title: 'A little thing I noticed', hint: 'A new unfurling leaf, a colour, a tiny curl…' },
  { question: 'Which leafy friend made you pause and smile?', title: 'A little reason to smile', hint: 'A lovely shape, a quiet morning moment…' },
  { question: 'Where is the nicest patch of light today?', title: 'A patch of light', hint: 'The morning windowsill, a golden corner…' },
  { question: 'Has anything changed, even just a tiny bit?', title: 'A tiny change', hint: 'A new shoot, a little lean, roots peeking out…' },
  { question: 'Which plant feels especially cosy today?', title: 'A cosy little moment', hint: 'Their favourite corner, the way the light falls…' },
];

export const MILESTONES = [
  { id: 'first-care', icon: '💧', title: 'First Sip', desc: 'Logged your first plant care visit', check: g => g.logs.length >= 1 },
  { id: 'first-fika', icon: '☕', title: 'Plant Fika', desc: 'Completed a 3-plant garden round', check: g => (g.bloom?.fikas || 0) >= 1 || (g.fika && g.fika.visited?.length >= g.fika.ids?.length && g.fika.ids?.length > 0) },
  { id: 'quest-done', icon: '✨', title: 'Garden Helper', desc: 'Checked off 3 gardening tasks', check: g => (g.bloom?.tasksDone || 0) >= 3 },
  { id: 'rescue-hero', icon: '🩹', title: 'Rescue Hero', desc: 'Nursed a whoopsie back to health', check: g => g.logs.some(l => l.type === 'attention' && l.resolvedOn) },
  { id: 'time-traveler', icon: '📸', title: 'Growth Storyteller', desc: 'Captured 2+ growth photos for a plant', check: g => { const c = {}; for (const e of g.entries) if (e.photo) c[e.plantId] = (c[e.plantId] || 0) + 1; return Object.values(c).some(n => n >= 2); } },
  { id: 'leaf-whisperer', icon: '🌿', title: 'Leaf Whisperer', desc: 'Filled the seasonal bloom jar (15+ care moments)', check: g => (g.bloom?.points || 0) >= 15 },
];

export const STOCKHOLM_TODAY = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());

export const dayNum = d => Date.parse(d + 'T12:00:00Z') / 86400000;
export const addDaysIso = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
export const currentSeasonIdx = (d = STOCKHOLM_TODAY()) => {
  const m = Number(d.slice(5, 7));
  return m >= 3 && m <= 5 ? 0 : m >= 6 && m <= 8 ? 1 : m >= 9 && m <= 11 ? 2 : 3;
};
export const seasonKeyFor = (d = STOCKHOLM_TODAY()) => `${d.slice(0, 4)}-${SEASONS[currentSeasonIdx(d)].key}`;

export function careProfileFor(garden, baseId) {
  return PLANTS.find(p => p.id === baseId)
    || (garden.profiles || []).find(p => p.id === baseId)
    || (baseId === 'general' ? GENERAL_PROFILE : GENERAL_PROFILE);
}

export function resolvePlant(garden, raw) {
  if (!raw) return null;
  const prof = careProfileFor(garden, raw.baseId);
  return { ...prof, ...raw, checks: Array.isArray(raw.checks) && raw.checks.length === 4 ? raw.checks : prof.checks };
}

export function plantRecords(garden, plantId) {
  return (garden.logs || [])
    .filter(l => l.plantId === plantId)
    .sort((a, b) => b.date.localeCompare(a.date));
}

export function nextCheckDate(garden, plant, today = STOCKHOLM_TODAY()) {
  const last = plantRecords(garden, plant.id).find(l => l.type === 'water' || l.type === 'check');
  if (!last) return today;
  const interval = last.type === 'check' ? 2 : (plant.checks?.[currentSeasonIdx(today)] || 7);
  return addDaysIso(last.date, interval);
}

export function needsSoilCheck(garden, plant, today = STOCKHOLM_TODAY()) {
  return nextCheckDate(garden, plant, today) <= today;
}

export function plantMood(garden, plant, today = STOCKHOLM_TODAY()) {
  const openWhoopsies = plantRecords(garden, plant.id).filter(l => l.type === 'attention' && !l.resolvedOn);
  if (openWhoopsies.length) {
    return { tone: 'warn', label: `${openWhoopsies.length} rescue ${openWhoopsies.length === 1 ? 'mission' : 'missions'}`, icon: '🩹' };
  }
  const years = plant.acquired ? Number(today.slice(0, 4)) - Number(plant.acquired.slice(0, 4)) : 0;
  if (years > 0 && plant.acquired.slice(5) === today.slice(5)) {
    return { tone: 'joy', label: `🎂 ${years}yr home today!`, icon: '🎂' };
  }
  const nxt = nextCheckDate(garden, plant, today);
  const diff = Math.round(dayNum(nxt) - dayNum(today));
  const hasEver = plantRecords(garden, plant.id).some(l => l.type === 'water' || l.type === 'check');
  if (!hasEver) return { tone: 'due', label: 'Ready for first check', icon: '💧' };
  if (diff < 0) return { tone: 'due', label: `Check soil · ${Math.abs(diff)}d ago`, icon: '💧' };
  if (diff === 0) return { tone: 'due', label: 'Check soil today', icon: '💧' };
  return { tone: 'ok', label: `Happy · check in ${diff}d`, icon: '🌿' };
}

export function seasonalPlantTip(p, sIdx) {
  if (Array.isArray(p.seasonalNotes) && p.seasonalNotes[sIdx]) return p.seasonalNotes[sIdx];
  if (p.id === 'olive' || p.baseId === 'olive') {
    return [
      'Move towards brighter light and resume feeding as growth returns.',
      'A sunny, sheltered balcony suits your olive—check soil moisture often.',
      'Plan bright, cool, frost-free shelter and inspect for pests before bringing inside.',
      'Keep bright, cool, and frost-free. Water sparingly without letting roots go bone dry.',
    ][sIdx];
  }
  if (p.type === 'Succulent') {
    return [
      'Increase light and watering gradually as spring growth resumes.',
      'Offer bright sun and soak thoroughly only after the gritty mix dries out.',
      'Reduce watering as light fades; bring indoors before chilly nights.',
      'Brightest window possible and very sparing winter water.',
    ][sIdx];
  }
  return [
    'Watch for fresh spring shoots; resume light feeding and repot only if root-bound.',
    'Soften harsh midday sun and check soil more often during warm spells.',
    'Move closer to bright windows and slow down watering as days shorten.',
    'Prioritise daylight, stay clear of cold glass & radiators, and feel soil before watering.',
  ][sIdx];
}

export function nextRecurrenceDate(fromDate, recurrence) {
  if (recurrence === 'weekly') return addDaysIso(fromDate, 7);
  if (recurrence === 'biweekly') return addDaysIso(fromDate, 14);
  if (recurrence === 'monthly') return addDaysIso(fromDate, 30);
  if (recurrence === 'seasonal') return addDaysIso(fromDate, 90);
  return '';
}

export function freshGarden() {
  return {
    version: 2,
    plants: PLANTS.map(p => ({
      id: p.id,
      baseId: p.id,
      name: p.name,
      nickname: PERSONALITIES[p.id]?.[0] || '',
      personality: PERSONALITIES[p.id]?.[1] || '',
      location: '',
      acquired: '',
      story: '',
      photo: '',
      checks: p.checks.slice(),
    })),
    profiles: [],
    logs: [],
    entries: [],
    tasks: [],
    fika: null,
    bloom: { seasonKey: seasonKeyFor(), points: 0, fikas: 0, tasksDone: 0, dismissedQuests: [] },
  };
}

export function normalizeGarden(raw) {
  if (!raw || typeof raw !== 'object') return freshGarden();
  const base = freshGarden();
  const sKey = seasonKeyFor();
  const rawBloom = raw.bloom && typeof raw.bloom === 'object' ? raw.bloom : {};
  const sameSeason = rawBloom.seasonKey === sKey;
  return {
    version: 2,
    plants: Array.isArray(raw.plants) ? raw.plants : base.plants,
    profiles: Array.isArray(raw.profiles) ? raw.profiles : [],
    logs: Array.isArray(raw.logs) ? raw.logs : [],
    entries: Array.isArray(raw.entries) ? raw.entries : [],
    tasks: Array.isArray(raw.tasks) ? raw.tasks : [],
    fika: raw.fika || null,
    bloom: {
      seasonKey: sKey,
      points: sameSeason ? Number(rawBloom.points || 0) : 0,
      fikas: Number(rawBloom.fikas || 0),
      tasksDone: Number(rawBloom.tasksDone || 0),
      dismissedQuests: sameSeason && Array.isArray(rawBloom.dismissedQuests) ? rawBloom.dismissedQuests : [],
    },
  };
}

// Illustrated Seasonal Bloom Terrarium SVG — grows stems, leaves & flowers as care points increase (0..18)
export function bloomJarSvg(points = 0) {
  const n = Math.max(0, Math.min(18, Math.round(points)));
  const stems = [
    { d: 'M62 114 Q58 84 44 62', c: '#4c7c56' },
    { d: 'M65 114 Q65 78 65 44', c: '#365b43' },
    { d: 'M68 114 Q74 86 88 60', c: '#5b8f64' },
    { d: 'M63 114 Q50 96 36 84', c: '#6e9d72' },
    { d: 'M67 114 Q82 96 94 82', c: '#4c7c56' },
  ];
  const leaves = [
    [52, 86, -38, '#5a8f65'], [76, 84, 34, '#69ad81'], [44, 62, -26, '#487654'],
    [88, 60, 28, '#487654'], [65, 68, -42, '#78b88e'], [65, 56, 40, '#5a8f65'],
    [36, 84, -48, '#7eb78c'], [94, 82, 46, '#7eb78c'], [56, 52, -20, '#3e6b4d'],
    [74, 50, 22, '#69ad81'],
  ];
  const flowers = [
    [65, 40, '#e87a8c'], [44, 57, '#f2b866'], [88, 55, '#e88b6b'],
    [54, 46, '#f6d186'], [77, 46, '#f39ab0'],
  ];
  const showStems = stems.slice(0, Math.min(stems.length, Math.ceil(n / 2)));
  const showLeaves = leaves.slice(0, Math.min(leaves.length, Math.max(0, n - 1)));
  const showFlowers = flowers.slice(0, Math.min(flowers.length, Math.max(0, Math.floor((n - 5) / 2))));

  return `<svg class="rr-jar" viewBox="0 0 130 140" aria-hidden="true">
    <ellipse cx="65" cy="129" rx="38" ry="5" fill="currentColor" opacity=".1"/>
    <path d="M44 26 H86 L98 46 V108 Q98 124 80 124 H50 Q32 124 32 108 V46 Z" fill="color-mix(in srgb,#69ad81 10%,var(--solid))" stroke="color-mix(in srgb,#365b43 38%,var(--line2))" stroke-width="2.2"/>
    <rect x="42" y="18" width="46" height="9" rx="4.5" fill="color-mix(in srgb,#c87252 45%,var(--solid))" stroke="color-mix(in srgb,#c87252 65%,var(--line2))" stroke-width="1.6"/>
    <path d="M35 106 Q65 98 95 106 V111 Q95 122 80 122 H50 Q35 122 35 111 Z" fill="#8b6b53" opacity=".82"/>
    ${showStems.map(s => `<path d="${s.d}" fill="none" stroke="${s.c}" stroke-width="2.6" stroke-linecap="round"/>`).join('')}
    ${showLeaves.map(([x, y, r, c]) => `<g transform="translate(${x} ${y}) rotate(${r})"><ellipse cx="0" cy="-7" rx="5.5" ry="9" fill="${c}"/></g>`).join('')}
    ${showFlowers.map(([x, y, c]) => `<g transform="translate(${x} ${y})"><circle cx="-4" cy="0" r="3.6" fill="${c}"/><circle cx="4" cy="0" r="3.6" fill="${c}"/><circle cx="0" cy="-4" r="3.6" fill="${c}"/><circle cx="0" cy="4" r="3.6" fill="${c}"/><circle cx="0" cy="0" r="2.5" fill="#fff6d6"/></g>`).join('')}
    ${n === 0 ? `<path d="M65 106 Q65 94 58 88 M65 106 Q65 94 72 88" fill="none" stroke="#69ad81" stroke-width="2.5" stroke-linecap="round"/>` : ''}
    <path d="M40 50 V98" stroke="#fff" stroke-opacity=".35" stroke-width="3" stroke-linecap="round"/>
  </svg>`;
}

// Hand-crafted terracotta pot botanical SVGs (preserved from Rose & Root)
export function botanicalSvg(kind = 'monstera', pot = '#ba856d') {
  const leaf = (x, y, r, s = 1, color = '#426949', style = 'oval') => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})"><path d="${kind === 'ivy' ? 'M0 0L-32-14L-20-32L-29-48L-6-44L0-73L15-47L37-50L24-30L33-15Z' : style === 'heart' ? 'M0 0 C-55-12-46-63-20-62Q-5-62 0-45Q10-71 31-57C63-36 26-8 0 0Z' : style === 'long' ? 'M0 0Q-42-47 0-100Q35-44 0 0Z' : 'M0 0Q-50-45 0-73Q49-35 0 0Z'}" fill="${color}"/><path d="M0 0Q-4-30 0-${style === 'long' ? 91 : 60}" stroke="#bcc69a" stroke-opacity=".55" stroke-width="1.1" fill="none"/>${kind === 'begonia' ? '<g fill="#d9dcc4"><circle cx="-13" cy="-30" r="3"/><circle cx="12" cy="-38" r="3"/><circle cx="-8" cy="-49" r="2.5"/><circle cx="6" cy="-20" r="2.5"/></g>' : ''}${kind === 'birkin' ? '<path d="M0-8L-20-32M0-17L19-36M0-28L-17-47M0-39L13-53" stroke="#dedeba" stroke-width="2"/>' : ''}${kind === 'adansonii' ? '<g fill="#dce3ca"><ellipse cx="-11" cy="-29" rx="4" ry="7" transform="rotate(-22 -11 -29)"/><ellipse cx="11" cy="-36" rx="4" ry="8" transform="rotate(22 11 -36)"/></g>' : ''}</g>`;
  let b = '';
  const stem = (d, w = 3, c = '#6f8253') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;
  if (kind === 'cactus') {
    b = '<path d="M88 169V61Q88 39 106 39Q124 39 124 61V100H141V82Q141 72 150 72Q159 72 159 82V106Q159 119 145 119H124V169Z" fill="#6c8954"/><path d="M89 126H70Q55 126 55 110V91Q55 80 64 80Q73 80 73 91V108H88Z" fill="#7c925e"/>' + stem('M105 164V54M115 165V60M63 91V111Q63 117 82 117M149 82V105H132', 1, '#bec99c');
    for (let y = 61; y < 160; y += 16) b += stem(`M92 ${y}l-5-3M121 ${y}l5-4`, 1, '#e0d8b4');
  } else if (kind === 'echeveria') {
    for (let ring = 0; ring < 3; ring++) for (let i = 0; i < 8; i++) b += leaf(104, 156 - ring * 8, i * 45 + ring * 25, 1 - ring * 0.23, ['#849b80', '#9eaf95', '#b4bfa4'][ring]);
  } else if (kind === 'dracaena') {
    b += stem('M100 165V55M99 110L65 91M100 130L138 100', 9, '#9c8263');
    for (const [x, y] of [[100, 55], [65, 91], [138, 100]]) for (let i = 0; i < 7; i++) { const end = x - 45 + i * 15, high = y - 48 + Math.abs(i - 3) * 7; b += `<path d="M${x} ${y}Q${end} ${high} ${end} ${high + 35}Q${end + 6} ${high - 10} ${x} ${y}" fill="${i % 2 ? '#a3b47d' : '#547347'}"/>`; }
  } else if (kind === 'spider') {
    b += stem('M100 167V95', 5);
    for (let i = 0; i < 13; i++) { const end = 24 + i * 13, high = 23 + Math.abs(i - 6) * 7; b += `<path d="M102 158Q${end} ${high} ${end} ${high + 45}Q${end + 8} ${high - 10} 102 158" fill="${i % 2 ? '#a3b47d' : '#547347'}"/>`; }
  } else if (kind === 'olive' || kind === 'zz') {
    for (let j = 0; j < 3; j++) { const x = 68 + j * 34; b += stem(`M102 169Q${x} 105 ${x} ${43 + j * 5}`, kind === 'olive' ? 4 : 3, kind === 'olive' ? '#958167' : '#688351'); for (let i = 0; i < 5; i++) { b += leaf(x, 60 + i * 19, -55, 0.32, kind === 'olive' ? '#899575' : '#4c734b', 'long'); b += leaf(x, 67 + i * 19, 55, 0.32, kind === 'olive' ? '#a0aa88' : '#73905b', 'long'); } }
  } else if (kind === 'pilea') {
    for (let i = 0; i < 8; i++) { const x = 43 + (i * 41) % 115, y = 51 + (i * 29) % 90; b += stem(`M103 168Q104 124 ${x} ${y}`, 2); b += `<circle cx="${x}" cy="${y}" r="${17 + i % 3 * 3}" fill="${['#567e4f', '#759555', '#8aa267'][i % 3]}"/><circle cx="${x + 1}" cy="${y + 2}" r="2" fill="#c4ce99"/>`; }
  } else if (kind === 'jade') {
    b += stem('M104 167V79M103 133L65 106M104 112L142 85M104 96L79 62', 8, '#899069');
    for (let i = 0; i < 12; i++) b += leaf(61 + (i * 29) % 89, 64 + (i * 23) % 84, i % 2 ? 40 : -40, 0.47, ['#6d8c5a', '#8fa171', '#577a4e'][i % 3]);
  } else if (kind === 'money') {
    b += stem('M96 169Q112 136 100 112Q91 95 104 71M107 169Q93 140 106 120', 5, '#9c8561');
    for (let j = 0; j < 3; j++) for (let i = 0; i < 5; i++) b += leaf(55 + j * 49, 100 - j % 2 * 35, (i - 2) * 50, 0.5, ['#567c4a', '#7e985b', '#4a7044'][j], 'long');
  } else if (kind === 'pothos' || kind === 'ivy') {
    b += stem('M94 164Q49 134 57 87Q61 48 98 74Q145 104 153 155Q173 205 148 224M95 161Q111 110 125 59', 3);
    for (let i = 0; i < 9; i++) b += leaf(53 + (i * 31) % 112, 91 + (i * 23) % 125, i % 2 ? 50 : -45, 0.58, ['#6c8750', '#8c9f57', '#507244'][i % 3], 'heart');
  } else {
    const pts = kind === 'rubber' ? [[99, 58, 0, 0.73], [89, 94, -62, 0.76], [113, 123, 65, 0.86], [86, 148, -61, 0.78], [113, 74, 61, 0.7]] : [[91, 77, -42, 0.76], [116, 58, 33, 0.78], [73, 129, -54, 0.86], [132, 120, 50, 0.88], [113, 155, 12, 0.72]];
    b += stem('M102 172Q90 114 105 48', 4);
    for (const [x, y, r, s] of pts) {
      b += stem(`M102 164Q101 120 ${x} ${y}`, 2);
      b += leaf(x, y, r, s, ['monstera', 'adansonii'].includes(kind) ? '#426b49' : kind === 'begonia' ? '#526d52' : '#51754c', kind === 'monstera' ? 'heart' : 'oval');
      if (kind === 'monstera') b += `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})" stroke="#dce3ca" stroke-width="4" stroke-linecap="round"><path d="M-34-42L-14-31M-35-25L-14-17M33-41L14-31M29-24L13-17"/></g>`;
    }
  }
  return `<svg viewBox="0 0 210 230" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><ellipse cx="105" cy="218" rx="53" ry="6" fill="#536647" opacity=".12"/>${b}<path d="M67 164H142L134 207Q132 219 104 219Q78 219 75 207Z" fill="${pot}"/><path d="M67 164H142V176Q104 182 67 175Z" fill="#fff" opacity=".12"/><path d="M79 184L82 206M88 185L90 210M98 186L98 212M109 186L109 212M120 185L118 210M131 184L127 207" stroke="#fff" stroke-opacity=".12" stroke-width="1.5"/><ellipse cx="104.5" cy="165" rx="38" ry="6" fill="${pot}"/><ellipse cx="104.5" cy="164" rx="30" ry="3" fill="#544d35" opacity=".55"/></svg>`;
}
