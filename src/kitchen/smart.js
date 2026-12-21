// Smart Kitchen Engine for Familjeskärmen:
// 1. Grocery Aisle Classifier, Deduplicator & Pantry Staple Filter (Inköp)
// 2. Calendar- & Health-Aware Weekly Menu Planner with shared ingredients (Matsedel)
// 3. Recipe Text Parser & Portion Scaler (Recept + Tablet Cooking Mode)
// 4. "What's in the fridge?" 15-min Dinner Rescue

export const AISLES = [
  { id: 'produce', label: '🥬 Frukt & grönt', rx: /\b(tomat|gurka|sallad|spenat|broccoli|morot|morötter|lök|rödlök|vitlök|purjolök|paprika|zucchini|aubergine|avokado|citron|lime|äpple|banan|bär|potatis|sötpotatis|palsternacka|ingefära|chili|koriander|persilja|dill|basilika|timjan|ruccola|kål|blomkål|svamp|champinjon|selleri|rädis|sockerärt|pak choi|majs|ärtor|grönsak|frukt|spinach|onion|garlic|tomato|carrot|pepper|lemon|potato|herb)/i },
  { id: 'protein', label: '🥩 Kött, fisk & vego', rx: /\b(kyckling|lax|torsk|fisk|räkor|nötfärs|blandfärs|fläsk|kalkon|bacon|korv|skinka|biff|entrecote|kassler|kött|färs|tofu|halloumi|quorn|vegofärs|oumph|tonfisk|makrill|sill|chicken|salmon|cod|beef|pork|turkey|shrimp|meat)/i },
  { id: 'dairy', label: '🥛 Mejeri & ägg', rx: /\b(mjölk|grädde|crème fraiche|creme fraiche|gräddfil|yoghurt|kvarg|fil|smör|margarin|ost|parmesan|fetaost|mozzarella|cheddar|ricotta|keso|ägg|havredryck|oatly|philadelphia|färskost|milk|cream|butter|cheese|yogurt|egg)/i },
  { id: 'bakery', label: '🍞 Bröd & bageri', rx: /\b(bröd|surdeg|fralla|knäckebröd|tortilla|pitabröd|naan|baguette|korvbröd|hamburgerbröd|tunnbröd|croissant|bulle|bread|bun|wrap)/i },
  { id: 'pantry', label: '🥫 Skafferi & torrvaror', rx: /\b(pasta|spaghetti|makaron|ris|jasminris|basmati|quinoa|bulgur|couscous|nudlar|risnudlar|linser|kikärtor|bönor|krossade tomater|passerade|tomatpuré|kokosmjölk|buljong|fond|soja|sesamolja|olivolja|rapsolja|vinäger|honung|sirap|mjöl|havregryn|socker|bakpulver|jäst|nötter|cashew|mandel|frön|sesamfrö|solrosfrö|jordnötssmör|tahini|pesto|salsa|curry|gurkmeja|spiskummin|paprikapulver|oregano|ketchup|senap|majonnäs|kapris|oliver|kaffe|te|müsli|rice|lentil|chickpea|bean|noodle|flour|oats|oil|sauce|broth|stock)/i },
  { id: 'frozen', label: '🧊 Frys', rx: /\b(fryst|frysta|glass|haricots verts|edamame|pommes|pytt|fiskpinnar|frysta bär|frozen|ice cream)/i },
  { id: 'other', label: '🛒 Övrigt', rx: /.*/ },
];

const PANTRY_STAPLE_RX = /^(salt|havssalt|flingsalt|peppar|svartpeppar|vitpeppar|salt\s*(&|och)\s*peppar|vatten|kranvatten|olivolja|rapsolja|matolja|olja|smör\s+till\s+stekning)$/i;

const PANTRY_FIRST_RX = /\b(krossade tomater|passerade tomater|tomatpur[eé]|soltorkade tomater|kokosmjölk|pesto|salsa|buljong|fond)\b/i;

export function classifyAisle(title) {
  const s = String(title || '').trim();
  if (PANTRY_FIRST_RX.test(s)) return AISLES.find(a => a.id === 'pantry');
  for (const a of AISLES) {
    if (a.id !== 'other' && a.rx.test(s)) return a;
  }
  return AISLES[AISLES.length - 1];
}

export function isPantryStaple(title) {
  return PANTRY_STAPLE_RX.test(String(title || '').trim());
}

export function normalizeIngredientKey(title) {
  return String(title || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/^\s*[\d.,/]+\s*(kg|g|hg|l|dl|cl|ml|msk|tsk|krm|st|frp|burk|burkar|pkt|påse|knippe|klyfta|klyftor|skiva|skivor|port)?\b/i, '')
    .replace(/\s+[\d.,/]+\s*(kg|g|hg|l|dl|cl|ml|msk|tsk|krm|st|frp|burk|burkar|pkt|påse|knippe|klyfta|klyftor|skiva|skivor|port)?\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim() || String(title || '').toLowerCase().trim();
}

export function groupShoppingByAisle(items) {
  const buckets = new Map(AISLES.map(a => [a.id, { ...a, items: [] }]));
  for (const item of items || []) {
    const a = classifyAisle(item.title);
    buckets.get(a.id).items.push(item);
  }
  return [...buckets.values()].filter(b => b.items.length > 0);
}

// Merge ingredients from multiple recipes, deduplicating and optionally skipping pantry staples
export function collectWeekIngredients(recipes, existingOpenItems = [], { skipStaples = true } = {}) {
  const existingKeys = new Set((existingOpenItems || []).map(x => normalizeIngredientKey(x.title)));
  const byKey = new Map();
  for (const r of recipes || []) {
    for (const raw of r.ingredients || []) {
      const title = String(raw || '').trim();
      if (!title) continue;
      if (skipStaples && isPantryStaple(title)) continue;
      const key = normalizeIngredientKey(title);
      if (existingKeys.has(key)) continue;
      const cur = byKey.get(key);
      if (cur) {
        if (!cur.recipes.includes(r.title)) cur.recipes.push(r.title);
      } else {
        byKey.set(key, { title, key, recipes: [r.title] });
      }
    }
  }
  return [...byKey.values()].map(x => ({
    title: x.recipes.length > 1 ? `${x.title} (${x.recipes.length} rätter)` : x.title,
    source: x.recipes.length > 1 ? 'Veckans matsedel' : x.recipes[0],
  }));
}

// ========== Curated Healthy Swedish Weeknight Meal Bank ==========
export const WEEKNIGHT_BANK = [
  { title: 'Ugnsbakad lax med ingefära, lime & broccoli', minutes: 20, tags: ['Snabb', 'Omega-3'], ingredients: ['Laxfilé 500 g', 'Broccoli', 'Färsk ingefära', 'Lime', 'Jasminris', 'Soja'], steps: ['Sätt ugnen på 200 °C och lägg laxen med broccolibuketter i en form.', 'Ringla över soja, riven ingefära och pressad lime.', 'Baka i 16–18 min och servera med nykokt ris.'] },
  { title: 'Krämig röd linssoppa med citron & spenat', minutes: 20, tags: ['Snabb', 'Vego'], ingredients: ['Röda linser 2,5 dl', 'Kokosmjölk 400 ml', 'Krossade tomater', 'Färsk spenat', 'Vitlök', 'Gul lök', 'Citron'], steps: ['Fräs hackad lök och vitlök med gurkmeja eller curry i lite olja.', 'Tillsätt sköljda linser, krossade tomater, kokosmjölk och 4 dl vatten. Sjud 15 min.', 'Vänd ner färsk spenat och pressad citron före servering.'] },
  { title: 'Kycklingwok med broccoli, cashewnötter & lime', minutes: 18, tags: ['Snabb', 'Proteinrik'], ingredients: ['Kycklingfilé 500 g', 'Broccoli', 'Morötter', 'Vitlök', 'Färsk ingefära', 'Cashewnötter', 'Soja', 'Lime', 'Risnudlar'], steps: ['Koka risnudlar enligt förpackningen och skär kyckling i tunna strimlor.', 'Woka kyckling på hög värme med vitlök och ingefära, lägg i broccoli och morotsslantar.', 'Vänd ner nudlar, soja, pressad lime och rostade cashewnötter.'] },
  { title: 'Shakshuka med kikärtor, spenat & fetaost', minutes: 20, tags: ['Snabb', 'One-pan'], ingredients: ['Ägg 6 st', 'Kikärtor 1 frp', 'Krossade tomater 2 frp', 'Paprika', 'Färsk spenat', 'Fetaost', 'Surdegsbröd'], steps: ['Fräs hackad paprika och vitlök, tillsätt krossade tomater och kikärtor och sjud 10 min.', 'Vänd ner spenat, gör gropar och knäck i äggen under lock i 5–6 min.', 'Toppa med smulad fetaost och servera med rostat bröd.'] },
  { title: 'Krämig kycklingpasta med spenat & soltorkade tomater', minutes: 20, tags: ['Snabb', 'Familjefavorit'], ingredients: ['Kycklingfilé 500 g', 'Pasta 400 g', 'Matlagningsgrädde 2,5 dl', 'Färsk spenat', 'Soltorkade tomater', 'Vitlök', 'Parmesan'], steps: ['Koka pastan och stek strimlad kyckling med vitlök.', 'Häll på grädde, strimlade soltorkade tomater och lite pastavatten, sjud 5 min.', 'Vänd ner spenat, pasta och riven parmesan.'] },
  { title: 'Ugnsstekt torsk med citron, dill & rostade rotfrukter', minutes: 30, tags: ['Lätt & fräscht', 'Fisk'], ingredients: ['Torskrygg 500 g', 'Potatis', 'Morötter', 'Citron', 'Färsk dill', 'Lätt crème fraiche'], steps: ['Rosta klyftad potatis och morot i 210 °C i 25 min.', 'Baka torsken med citron och dill de sista 12 minuterna.', 'Servera med kall dillsås på crème fraiche och citronzest.'] },
  { title: 'Kycklingbowl med rostad sötpotatis, quinoa & avokado', minutes: 30, tags: ['Proteinrik', 'Bowl'], ingredients: ['Kycklingfilé 500 g', 'Sötpotatis 2 st', 'Quinoa 2 dl', 'Avokado 2 st', 'Färsk spenat', 'Grekisk yoghurt', 'Vitlök'], steps: ['Rosta tärnad sötpotatis i 215 °C i 25 min och koka quinoan.', 'Stek kryddad kyckling och skiva upp.', 'Lägg spenat, quinoa, sötpotatis, kyckling, avokado och vitlöksdipp i skålar.'] },
  { title: 'Medelhavsplåt med halloumi, kikärtor & grönsaker', minutes: 25, tags: ['Vego', 'Allt-i-ett'], ingredients: ['Halloumi 2 frp', 'Kikärtor 1 frp', 'Zucchini', 'Paprika', 'Körsbärstomater', 'Rödlök', 'Grekisk yoghurt'], steps: ['Blanda skurna grönsaker och kikärtor med olivolja och oregano på en plåt.', 'Rosta i 210 °C i 15 min, lägg på skivad halloumi och rosta 10 min till.', 'Servera med grekisk yoghurt och pressad citron.'] },
  { title: 'Snabb räkpasta med vitlök, chili & citron', minutes: 15, tags: ['Snabb', '15 min'], ingredients: ['Handskalade räkor 300 g', 'Spaghetti 400 g', 'Vitlök', 'Citron', 'Färsk persilja', 'Körsbärstomater', 'Parmesan'], steps: ['Koka spaghettin al dente.', 'Fräs finhackad vitlök, halverade körsbärstomater och chili kort i olivolja.', 'Vänd ner pasta, räkor, citronskal/saft och persilja (låt inte räkorna koka).'] },
  { title: 'Nötfärs- & bönchili med avokado och ris', minutes: 25, tags: ['Matlådevänlig', 'Proteinrik'], ingredients: ['Nötfärs 500 g', 'Svarta bönor 1 frp', 'Krossade tomater 2 frp', 'Gul lök', 'Vitlök', 'Paprika', 'Avokado', 'Ris'], steps: ['Bryn färs med lök, vitlök, spiskummin och paprikapulver.', 'Tillsätt krossade tomater, paprika och sköljda bönor. Sjud 15 min.', 'Servera med ris och tärnad avokado.'] },
  { title: 'Omelett med spenat, fetaost & rostat surdegsbröd', minutes: 12, tags: ['Snabb', '12 min'], ingredients: ['Ägg 6 st', 'Färsk spenat', 'Fetaost', 'Körsbärstomater', 'Surdegsbröd', 'Mjölk'], steps: ['Vispa ihop ägg, en skvätt mjölk, salt och peppar.', 'Fräs spenat och halverade tomater lätt i panna, häll över äggsmeten.', 'Smula över fetaost, vik ihop när den stannat och servera med bröd.'] },
  { title: 'Tacos med kryddig kycklingfärs, mango & lime', minutes: 20, tags: ['Snabb', 'Fredag'], ingredients: ['Kycklingfärs 500 g', 'Tortillabröd', 'Avokado', 'Körsbärstomater', 'Rödlök', 'Lime', 'Grekisk yoghurt'], steps: ['Stek kycklingfärsen med tacokrydda och pressad lime.', 'Skär tomater, rödlök och avokado till en fräsch salsa.', 'Servera i varma tortillabröd med grekisk yoghurt.'] },
];

// ========== Calendar- & Health-Aware Weekly Menu Builder ==========
export function isBusyEvening(events = []) {
  return (events || []).some(e => {
    if (!e?.start) return false;
    const st = e.start;
    const en = e.end || e.start;
    return (st >= '16:30' && st <= '20:30') || (en >= '17:30' && st < '21:00');
  });
}

export function buildWeeklyMenu({ weekDays, eventsByDay = {}, existingPlan = {}, recipes = [], seedOffset = 0 }) {
  // Combine family's own recipes + curated weeknight bank
  const usedTitles = new Set();
  const pool = [];
  for (const r of recipes || []) {
    if (!r?.title) continue;
    const ing = r.ingredients || [];
    const quick = ing.length <= 8 && (r.steps || []).length <= 4;
    pool.push({
      title: r.title,
      recipeId: r.id,
      fromLibrary: true,
      minutes: quick ? 20 : 30,
      ingredients: ing,
      steps: r.steps || [],
      tags: ['Eget recept', quick ? 'Snabb' : 'Favorit'],
    });
    usedTitles.add(r.title.toLowerCase());
  }
  for (const m of WEEKNIGHT_BANK) {
    if (!usedTitles.has(m.title.toLowerCase())) {
      pool.push({ ...m, recipeId: null, fromLibrary: false });
    }
  }

  // Track already-planned recipes this week so we don't repeat
  const chosenTitles = new Set();
  const chosenIngKeys = new Set();
  for (const d of weekDays) {
    const ex = existingPlan[d];
    if (ex?.title) {
      chosenTitles.add(ex.title.toLowerCase());
      for (const i of ex.ingredients || []) chosenIngKeys.add(normalizeIngredientKey(i));
    }
  }

  const plan = [];
  for (let idx = 0; idx < weekDays.length; idx++) {
    const day = weekDays[idx];
    const busy = isBusyEvening(eventsByDay[day]);
    const existing = existingPlan[day];
    if (existing) {
      plan.push({ day, busy, keepExisting: true, meal: existing });
      continue;
    }

    // Score candidates: prefer quick on busy evenings, prefer shared ingredients, rotate with seedOffset
    const candidates = pool
      .filter(m => !chosenTitles.has(m.title.toLowerCase()))
      .map((m, i) => {
        let score = 0;
        if (busy && m.minutes <= 20) score += 6;
        if (!busy && m.fromLibrary) score += 2;
        if (m.fromLibrary) score += 2.5;
        let shared = 0;
        for (const ing of m.ingredients || []) {
          if (chosenIngKeys.has(normalizeIngredientKey(ing))) shared++;
        }
        score += Math.min(4, shared * 1.4);
        // Deterministic rotation so "Slumpa om" produces genuinely fresh menus
        score += (((i + idx * 3 + seedOffset * 5) % 7) * 0.45);
        return { m, score, shared };
      })
      .sort((a, b) => b.score - a.score);

    const pick = candidates[0]?.m || pool[idx % pool.length];
    if (pick) {
      chosenTitles.add(pick.title.toLowerCase());
      for (const ing of pick.ingredients || []) chosenIngKeys.add(normalizeIngredientKey(ing));
      plan.push({ day, busy, keepExisting: false, sharedCount: candidates[0]?.shared || 0, meal: pick });
    }
  }
  return plan;
}

// ========== "What's in the fridge?" Matcher ==========
export function findFridgeMeals(inputText, recipes = []) {
  const tokens = String(inputText || '')
    .toLowerCase()
    .split(/[,;\n]+/)
    .map(s => s.trim())
    .filter(s => s.length >= 2);
  if (!tokens.length) return [];

  const all = [
    ...(recipes || []).map(r => ({
      title: r.title,
      recipeId: r.id,
      fromLibrary: true,
      minutes: 25,
      ingredients: r.ingredients || [],
      steps: r.steps || [],
      tags: ['Eget recept'],
    })),
    ...WEEKNIGHT_BANK.filter(m => !(recipes || []).some(r => r.title.toLowerCase() === m.title.toLowerCase()))
      .map(m => ({ ...m, recipeId: null, fromLibrary: false })),
  ];

  return all
    .map(meal => {
      const matched = [];
      const missing = [];
      for (const ing of meal.ingredients || []) {
        const low = ing.toLowerCase();
        if (tokens.some(t => low.includes(t) || t.includes(normalizeIngredientKey(ing)))) matched.push(ing);
        else if (!isPantryStaple(ing)) missing.push(ing);
      }
      const titleHit = tokens.some(t => meal.title.toLowerCase().includes(t)) ? 1 : 0;
      const score = matched.length * 3 + titleHit * 2 - missing.length * 0.35 + (meal.minutes <= 20 ? 1 : 0);
      return { ...meal, matched, missing, score };
    })
    .filter(x => x.matched.length > 0 || x.score > 1)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);
}

// ========== Recipe Text Parser (offline / pasted text fallback) ==========
export function parseRecipeText(raw) {
  const lines = String(raw || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (!lines.length) return null;
  const title = lines[0].replace(/^#+\s*/, '').slice(0, 120);
  const ingredients = [];
  const steps = [];
  let mode = 'auto';

  for (let i = 1; i < lines.length; i++) {
    const l = lines[i];
    if (/^(ingredienser|ingredients)\b/i.test(l)) { mode = 'ing'; continue; }
    if (/^(gör så här|instruktioner|tillagning|steg|instructions|directions|method)\b/i.test(l)) { mode = 'step'; continue; }
    const clean = l.replace(/^[-•*·]\s*/, '').replace(/^\d+[.)]\s*/, '').trim();
    if (!clean) continue;
    if (mode === 'ing') ingredients.push(clean);
    else if (mode === 'step') steps.push(clean);
    else {
      // Heuristic: short lines with units/quantities are ingredients; longer sentences are steps
      const looksLikeIng = /^[\d½¼¾.,/]+\s*(g|kg|hg|dl|ml|l|msk|tsk|krm|st|frp|burk|knippe|klyft|cup|tbsp|tsp)\b/i.test(clean) || clean.length < 42;
      if (looksLikeIng && !/[.!?]\s+\S/.test(clean)) ingredients.push(clean);
      else steps.push(clean);
    }
  }
  return { title, ingredients, steps };
}

// ========== Portion Scaler (2 / 4 / 6 port) ==========
function fmtQty(n) {
  if (!Number.isFinite(n)) return '';
  const r = Math.round(n * 100) / 100;
  if (Math.abs(r - Math.round(r)) < 0.02) return String(Math.round(r));
  return String(r).replace('.', ',');
}

export function scaleIngredient(line, factor = 1) {
  if (!factor || factor === 1) return String(line || '');
  const s = String(line || '');
  // Match leading fraction (e.g. "1/2 citron"), leading number ("2,5 dl linser"), or trailing number ("Laxfilé 500 g")
  const leadFrac = /^(\s*)(\d+)\s*\/\s*(\d+)(.*)$/.exec(s);
  if (leadFrac) {
    const val = (Number(leadFrac[2]) / Number(leadFrac[3])) * factor;
    return `${leadFrac[1]}${fmtQty(val)}${leadFrac[4]}`;
  }
  const leadNum = /^(\s*)(\d+(?:[.,]\d+)?)(.*)$/.exec(s);
  if (leadNum) {
    const val = Number(leadNum[2].replace(',', '.')) * factor;
    return `${leadNum[1]}${fmtQty(val)}${leadNum[3]}`;
  }
  const midNum = /^(.*?\s)(\d+(?:[.,]\d+)?)(\s*(?:kg|g|hg|dl|cl|ml|l|msk|tsk|krm|st|frp|burk|burkar|pkt)\b.*)$/i.exec(s);
  if (midNum) {
    const val = Number(midNum[2].replace(',', '.')) * factor;
    return `${midNum[1]}${fmtQty(val)}${midNum[3]}`;
  }
  return s;
}

// ========== 5. Live Cooking Step Timer Extractor (Matlagningsläge) ==========
const STEP_TIMER_RX = /\b(\d+(?:[.,]\d+)?)(?:\s*[–-]\s*(\d+(?:[.,]\d+)?))?\s*(timmar|timme|tim|hours?|hrs?|hr|minuter|minut|min|mins|sekunder|sekund|sek|seconds?|secs?)\b/gi;

export function extractStepTimers(stepText) {
  const s = String(stepText || '');
  const out = [];
  const seen = new Set();
  for (const m of s.matchAll(STEP_TIMER_RX)) {
    const rawA = Number(m[1].replace(',', '.'));
    const rawB = m[2] ? Number(m[2].replace(',', '.')) : null;
    const val = rawB != null && Number.isFinite(rawB) ? rawB : rawA;
    if (!Number.isFinite(val) || val <= 0) continue;
    const unitRaw = m[3].toLowerCase();
    const isHour = /^(tim|hour|hr)/.test(unitRaw);
    const isSec = /^(sek|sec)/.test(unitRaw);
    const seconds = Math.round(isHour ? val * 3600 : isSec ? val : val * 60);
    if (seconds < 10 || seconds > 12 * 3600 || seen.has(seconds)) continue;
    seen.add(seconds);
    const shortUnit = isHour ? 'tim' : isSec ? 'sek' : 'min';
    const label = m[2] ? `${m[1]}–${m[2]} ${shortUnit}` : `${m[1]} ${shortUnit}`;
    out.push({ label, seconds });
  }
  return out;
}

// ========== 6. Smart Quick-Staples Memory ("Vanliga varor" i Inköp) ==========
export const DEFAULT_QUICK_STAPLES = [
  'Mjölk', 'Ägg', 'Smör', 'Bröd', 'Bananer', 'Kaffe', 'Havregryn', 'Yoghurt', 'Ost', 'Tomater', 'Gurka', 'Lök',
];

export function suggestQuickStaples(allShoppingItems = [], maxCount = 8) {
  const openKeys = new Set();
  const counts = new Map();
  const displayByKey = new Map();

  for (const item of allShoppingItems || []) {
    const title = String(item?.title || '').trim();
    if (!title || isPantryStaple(title)) continue;
    const key = normalizeIngredientKey(title);
    if (!key) continue;
    if (!item.done) {
      openKeys.add(key);
    } else {
      counts.set(key, (counts.get(key) || 0) + 1);
      if (!displayByKey.has(key) || title.length < displayByKey.get(key).length) {
        displayByKey.set(key, title.replace(/\s*\(\d+\s*rätter\)\s*$/i, '').trim());
      }
    }
  }

  const learned = [...counts.entries()]
    .filter(([k]) => !openKeys.has(k))
    .sort((a, b) => b[1] - a[1])
    .map(([k]) => displayByKey.get(k))
    .filter(Boolean);

  const out = [];
  const used = new Set();
  for (const cand of [...learned, ...DEFAULT_QUICK_STAPLES]) {
    const key = normalizeIngredientKey(cand);
    if (!key || openKeys.has(key) || used.has(key)) continue;
    used.add(key);
    out.push(cand);
    if (out.length >= maxCount) break;
  }
  return out;
}
