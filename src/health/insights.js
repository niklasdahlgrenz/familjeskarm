// Health Intelligence Engine:
// 1. Early Burnout / Cold Detection (resting HR baseline spike + consecutive short sleep)
// 2. 2-Week Habit Experiments (Yes-day vs No-day metric impact analysis)
// 3. Health-Aware Matsedel Suggestions (matches existing Recept + curated Nordic health dinners)
import { DEFAULT_GOALS, stockholmToday, addDaysIso, dateRange, fmtSleep } from './metrics.js';

const avg = arr => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);

// ========== 1. Early Burnout / Cold Detection ==========
export function detectRecoverySignal(allRows, profile, today = stockholmToday()) {
  const goals = { ...DEFAULT_GOALS, ...(profile || {}) };
  const map = new Map((allRows || []).map(r => [r.day, r]));

  // Recent 3 days (today, yesterday, 2 days ago)
  const recent3 = [0, -1, -2].map(d => map.get(addDaysIso(today, d))).filter(Boolean);
  // 30-day baseline excluding the latest 2 days so a sudden spike doesn't dilute the baseline
  const baseHrs = [];
  for (let i = -30; i <= -2; i++) {
    const hr = map.get(addDaysIso(today, i))?.resting_hr;
    if (hr != null) baseHrs.push(hr);
  }
  const hrBaseline = baseHrs.length >= 3 ? avg(baseHrs) : null;
  const latestHrRow = [0, -1].map(d => map.get(addDaysIso(today, d))).find(r => r?.resting_hr != null) || null;
  const hrSpike = latestHrRow && hrBaseline != null ? Math.round(latestHrRow.resting_hr - hrBaseline) : null;

  // Short sleep threshold: 35+ minutes under goal (or < 6h 30m)
  const shortCut = Math.min(goals.sleep_goal_min - 35, 390);
  const recentSleeps = [0, -1, -2].map(d => map.get(addDaysIso(today, d))?.sleep_min).filter(v => v != null);
  let consecShort = 0;
  for (const s of recentSleeps) {
    if (s <= shortCut) consecShort++;
    else break;
  }

  // Step dip check (last 2 full days well below 60% of 14d avg)
  const prevSteps = [];
  for (let i = -16; i <= -3; i++) {
    const st = map.get(addDaysIso(today, i))?.steps;
    if (st != null) prevSteps.push(st);
  }
  const stepBase = prevSteps.length >= 4 ? avg(prevSteps) : null;
  const yestSteps = map.get(addDaysIso(today, -1))?.steps ?? null;
  const sharpDip = stepBase != null && yestSteps != null && yestSteps < stepBase * 0.55;

  if (!recent3.length) {
    return {
      level: 'nodata',
      badge: 'Awaiting data',
      headline: 'Log a few days to unlock recovery insights',
      advice: 'Once 3+ days of sleep and resting HR are synced, Familjeskärmen watches for early signs of fatigue or catching a cold.',
      signals: [],
      softenGoalFactor: 1,
      hrSpike: null,
      consecShort: 0,
    };
  }

  const signals = [];
  if (hrSpike != null && hrSpike >= 4) signals.push(`Resting HR +${hrSpike} bpm above 30d baseline (${Math.round(hrBaseline)} bpm)`);
  else if (hrSpike != null && hrSpike >= 3) signals.push(`Resting HR slightly up (+${hrSpike} bpm vs baseline)`);
  if (consecShort >= 2) signals.push(`${consecShort} short nights in a row (${recentSleeps.slice(0, consecShort).map(fmtSleep).join(', ')})`);
  else if (consecShort === 1) signals.push(`Short sleep last night (${fmtSleep(recentSleeps[0])})`);
  if (sharpDip) signals.push('Lower activity than usual yesterday');

  if ((hrSpike != null && hrSpike >= 6) || (hrSpike != null && hrSpike >= 4 && consecShort >= 2)) {
    return {
      level: 'recovery',
      badge: 'Recovery day',
      headline: 'Early fatigue or cold signal — take it easy today',
      advice: 'Elevated resting heart rate combined with short sleep often shows up 1–2 days before burnout or a cold. Step goal softened to a gentle recovery pace — prioritize hydration, warm food, and an early night.',
      signals,
      softenGoalFactor: 0.6,
      hrSpike,
      consecShort,
    };
  }

  if ((hrSpike != null && hrSpike >= 3) || consecShort >= 2) {
    return {
      level: 'watch',
      badge: 'Mild fatigue watch',
      headline: 'Your body could use a calmer pace today',
      advice: 'A short daylight walk and an earlier wind-down tonight will help your nervous system bounce back quickly.',
      signals,
      softenGoalFactor: 0.8,
      hrSpike,
      consecShort,
    };
  }

  const readySignals = [];
  if (hrSpike != null && hrSpike <= 0) readySignals.push(`Resting HR calm (${latestHrRow.resting_hr} bpm, ${hrSpike === 0 ? 'on baseline' : `${hrSpike} bpm vs baseline`})`);
  if (recentSleeps.length && recentSleeps[0] >= goals.sleep_goal_min - 15) readySignals.push(`Solid sleep (${fmtSleep(recentSleeps[0])})`);

  return {
    level: 'ready',
    badge: 'Recovered & ready',
    headline: 'Good baseline — no burnout or cold signals',
    advice: 'Sleep and resting heart rate look steady. Great day for your normal step goal or a focused workout.',
    signals: readySignals,
    softenGoalFactor: 1,
    hrSpike,
    consecShort,
  };
}

// ========== 2. 2-Week Habit Experiments ==========
export const EXPERIMENT_PRESETS = [
  { title: 'No caffeine after 14:00', hypothesis: 'Better sleep duration & lower resting HR overnight' },
  { title: '15-min walk after dinner', hypothesis: 'Higher daily steps & calmer evening recovery' },
  { title: 'In bed before 22:45', hypothesis: 'More consistent sleep & stronger morning readiness' },
  { title: 'No screens 45m before bed', hypothesis: 'Deeper rest and lower overnight heart rate' },
  { title: '10-min morning daylight', hypothesis: 'Anchor circadian rhythm during Swedish winter' },
  { title: 'Protein-rich breakfast', hypothesis: 'Steadier daytime energy & gentler weight trend' },
];

export function evaluateExperiment(exp, allRows, today = stockholmToday()) {
  const duration = Math.max(7, Math.min(30, Number(exp.duration_days) || 14));
  const checkins = exp.checkins && typeof exp.checkins === 'object' ? exp.checkins : {};
  const rowMap = new Map((allRows || []).map(r => [r.day, r]));

  const days = [];
  let completedDays = 0;
  for (let i = 0; i < duration; i++) {
    const day = addDaysIso(exp.start_date, i);
    const val = checkins[day];
    const isFuture = day > today;
    const state = val === true ? 'yes' : val === false ? 'no' : isFuture ? 'future' : 'empty';
    if (!isFuture) completedDays++;
    days.push({ day, index: i + 1, state });
  }

  const yesSleep = [], noSleep = [];
  const yesHr = [], noHr = [];
  const yesSteps = [], noSteps = [];

  for (const d of days) {
    if (d.state !== 'yes' && d.state !== 'no') continue;
    const same = rowMap.get(d.day);
    // Daytime habits affect that night's sleep (logged next morning D+1), falling back to D
    const sleepRow = rowMap.get(addDaysIso(d.day, 1))?.sleep_min != null ? rowMap.get(addDaysIso(d.day, 1)) : same;
    const hrRow = rowMap.get(addDaysIso(d.day, 1))?.resting_hr != null ? rowMap.get(addDaysIso(d.day, 1)) : same;

    if (d.state === 'yes') {
      if (sleepRow?.sleep_min != null) yesSleep.push(sleepRow.sleep_min);
      if (hrRow?.resting_hr != null) yesHr.push(hrRow.resting_hr);
      if (same?.steps != null) yesSteps.push(same.steps);
    } else {
      if (sleepRow?.sleep_min != null) noSleep.push(sleepRow.sleep_min);
      if (hrRow?.resting_hr != null) noHr.push(hrRow.resting_hr);
      if (same?.steps != null) noSteps.push(same.steps);
    }
  }

  const yesCount = days.filter(d => d.state === 'yes').length;
  const noCount = days.filter(d => d.state === 'no').length;
  const sleepDelta = yesSleep.length >= 2 && noSleep.length >= 2 ? Math.round(avg(yesSleep) - avg(noSleep)) : null;
  const hrDelta = yesHr.length >= 2 && noHr.length >= 2 ? Number((avg(yesHr) - avg(noHr)).toFixed(1)) : null;
  const stepsDelta = yesSteps.length >= 2 && noSteps.length >= 2 ? Math.round(avg(yesSteps) - avg(noSteps)) : null;

  let verdict = 'Keep logging Yes/No days (need 2+ of each to compare)';
  let verdictTone = 'neutral';
  if (sleepDelta != null || hrDelta != null || stepsDelta != null) {
    const score = (sleepDelta != null && sleepDelta >= 15 ? 1 : 0)
      + (hrDelta != null && hrDelta <= -1.5 ? 1 : 0)
      + (stepsDelta != null && stepsDelta >= 800 ? 1 : 0);
    if (score >= 1) {
      verdict = completedDays >= duration ? 'Strong positive impact — worth keeping!' : 'Promising early lift on Yes days!';
      verdictTone = 'good';
    } else {
      verdict = completedDays >= duration ? 'Finished — no strong shift in metrics yet' : 'Metrics look similar so far — keep testing';
      verdictTone = 'neutral';
    }
  }

  return {
    dayNumber: Math.min(duration, Math.max(1, completedDays)),
    duration,
    isFinished: completedDays >= duration,
    todayChecked: checkins[today] === true ? 'yes' : checkins[today] === false ? 'no' : null,
    days,
    yesCount,
    noCount,
    yesAvgSleep: yesSleep.length ? Math.round(avg(yesSleep)) : null,
    noAvgSleep: noSleep.length ? Math.round(avg(noSleep)) : null,
    sleepDelta,
    hrDelta,
    stepsDelta,
    verdict,
    verdictTone,
  };
}

// ========== 3. Health-Aware Matsedel Suggestions ==========
const CURATED_MEALS = [
  // Recovery / anti-inflammatory / gentle sleep-friendly dinners
  {
    title: 'Ugnsbakad lax med ingefära, lime & broccoli',
    modes: ['recovery', 'balanced', 'active'],
    tags: ['Omega-3', 'Anti-inflammatory', '25 min'],
    why: 'Rich in omega-3 and ginger to support recovery, calm inflammation, and promote deeper sleep.',
    ingredients: ['Laxfilé 500 g', 'Färsk ingefära', 'Lime', 'Broccoli', 'Jasminris eller quinoa', 'Soja'],
    steps: ['Sätt ugnen på 200 °C och lägg laxen i en ugnsform.', 'Riv ingefära, pressa lime och ringla soja över laxen tillsammans med broccoli.', 'Baka i ca 16–18 min och servera med kokt ris eller quinoa.'],
  },
  {
    title: 'Krämig röd linssoppa med gurkmeja & spenat',
    modes: ['recovery', 'light'],
    tags: ['Warm recovery', 'Magnesium', '20 min'],
    why: 'Warm, gentle on digestion, and packed with magnesium-rich spinach and soothing turmeric.',
    ingredients: ['Röda linser 2,5 dl', 'Kokosmjölk 400 ml', 'Krossade tomater', 'Färsk spenat', 'Vitlök & gul lök', 'Gurkmeja & spiskummin', 'Citron'],
    steps: ['Fräs hackad lök, vitlök, gurkmeja och spiskummin mjukt i olivolja.', 'Tillsätt sköljda linser, tomater, kokosmjölk och 4 dl vatten. Sjud 15 min.', 'Rör ner färsk spenat, smaka av med citron och salt.'],
  },
  {
    title: 'Kyckling- & ingefärasoppa med nudlar och grönt',
    modes: ['recovery', 'balanced'],
    tags: ['Immune boost', 'Hydrating', '25 min'],
    why: 'Hydrating warm broth with lean protein and ginger — ideal when resting HR signals extra rest.',
    ingredients: ['Kycklingfilé 400 g', 'Kycklingbuljong', 'Färsk ingefära & vitlök', 'Risnudlar', 'Morötter', 'Pak choi eller spenat'],
    steps: ['Sjud buljong med skivad ingefära, vitlök och tunna morotsslantar i 10 min.', 'Lägg i strimlad kyckling och låt sjuda 6–8 min tills den är genomkokt.', 'Vänd ner kokta risnudlar och bladgrönt strax före servering.'],
  },
  // High-activity / protein recharge dinners
  {
    title: 'Kycklingbowl med rostad sötpotatis, quinoa & avokado',
    modes: ['active', 'balanced'],
    tags: ['High protein', 'Complex carbs', '30 min'],
    why: 'Replenishes muscle glycogen after high-step days with slow carbs, lean protein, and healthy fats.',
    ingredients: ['Kycklingfilé 500 g', 'Sötpotatis 2 st', 'Quinoa 2 dl', 'Avokado 2 st', 'Babyspenat', 'Grekisk yoghurt & vitlök'],
    steps: ['Rosta tärnad sötpotatis i ugn (215 °C) i 25 min och koka quinoan.', 'Stek kryddad kyckling gyllene och skiva upp.', 'Bygg bowls med spenat, quinoa, sötpotatis, kyckling, avokado och vitlöksdipp.'],
  },
  {
    title: 'Shakshuka med kikärtor, spenat & fetaost',
    modes: ['active', 'light', 'balanced'],
    tags: ['Protein + iron', 'One-pan', '20 min'],
    why: 'Quick one-pan iron and protein hit from eggs, chickpeas, and spinach — zero kitchen stress.',
    ingredients: ['Ägg 6 st', 'Kikärtor 1 frp', 'Krossade tomater 2 frp', 'Paprika', 'Färsk spenat', 'Fetaost', 'Surdegsbröd'],
    steps: ['Fräs paprika, vitlök och spiskummin, häll på tomater och kikärtor och sjud 10 min.', 'Vänd ner spenat, gör gropar och knäck i äggen. Låt sjuda under lock 5–6 min.', 'Toppa med smulad fetaost och servera med rostat surdegsbröd.'],
  },
  {
    title: 'Ugnsstekt torsk med citron, dill & rostade rotfrukter',
    modes: ['light', 'balanced', 'recovery'],
    tags: ['Lean protein', 'Light evening', '30 min'],
    why: 'Light, high-satiety Nordic dinner that keeps evening digestion easy for deep sleep.',
    ingredients: ['Torskrygg 500 g', 'Morötter & palsternacka', 'Potatis', 'Citron', 'Färsk dill', 'Lätt crème fraiche'],
    steps: ['Rosta klyftade rotfrukter och potatis på 210 °C i ca 25 min.', 'Baka torsken med citron, dill och en klick olivolja de sista 12 minuterna.', 'Servera med kall dillsås på crème fraiche och citronzest.'],
  },
  {
    title: 'Kalkon- eller nötfärswok med broccoli, cashewnötter & lime',
    modes: ['active', 'light'],
    tags: ['High protein', 'Low sugar', '20 min'],
    why: 'Fast, crunchy high-protein dinner that supports lean body composition and steady energy.',
    ingredients: ['Kalkon- eller nötfärs 500 g', 'Broccoli', 'Sockerärtor', 'Morot', 'Cashewnötter', 'Ingefära, vitlök & soja'],
    steps: ['Stek färsen på hög värme med riven ingefära och vitlök.', 'Woka med buketter av broccoli, skivad morot och sockerärtor i 4 min.', 'Smaka av med soja och lime, toppa med rostade cashewnötter.'],
  },
  {
    title: 'Medelhavsplåt med halloumi, kikärtor & ugnsgrönsaker',
    modes: ['balanced', 'light'],
    tags: ['High fiber', 'Sheet-pan', '25 min'],
    why: 'Fiber-rich Mediterranean tray bake — minimal cleanup and steady blood sugar overnight.',
    ingredients: ['Halloumi 2 frp', 'Kikärtor 1 frp', 'Zucchini & röd paprika', 'Körsbärstomater', 'Rödlök', 'Olivolja & oregano'],
    steps: ['Blanda grönsaker och sköljda kikärtor med olivolja och oregano på en plåt.', 'Rosta i 210 °C i 15 min, lägg sedan på skivad halloumi och rosta 10 min till.', 'Servera med en sked grekisk yoghurt och pressad citron.'],
  },
];

const MODE_KEYWORDS = {
  recovery: /lax|soppa|gryta|ingefär|spenat|broccoli|torsk|fisk|kyckling|lins|grönsak|havre/i,
  active: /kyckling|lax|biff|färs|ägg|quinoa|pasta|ris|bön|kikärt|lins|protein|bowl/i,
  light: /torsk|fisk|sallad|soppa|kyckling|wok|halloumi|grönsak|kikärt|ugn|bowl/i,
  balanced: /lax|kyckling|torsk|gryta|soppa|wok|pasta|bowl|halloumi|lins/i,
};

export function determineHealthMealMode(sum, recovery) {
  if (recovery?.level === 'recovery' || recovery?.level === 'watch') {
    return {
      mode: 'recovery',
      modeTitle: 'Recovery & sleep-friendly dinners',
      modeReason: recovery.level === 'recovery'
        ? 'Your resting HR and sleep suggest prioritizing warm, anti-inflammatory, easy-to-digest dinners.'
        : 'Light fatigue signals — soothing magnesium- and omega-3-rich dinners help restore sleep quality.',
    };
  }
  if ((sum?.stepsAvg7 != null && sum.stepsAvg7 >= (sum.goals?.steps_goal || 8000)) || (sum?.todaySteps != null && sum.todaySteps >= (sum.goals?.steps_goal || 8000))) {
    return {
      mode: 'active',
      modeTitle: 'High-protein recharge dinners',
      modeReason: 'Strong movement this week! Focus on protein + slow-carb dinners to refuel cleanly.',
    };
  }
  if (sum?.goals?.weight_goal_kg != null && sum?.latestWeight?.weight_kg != null && sum.latestWeight.weight_kg > sum.goals.weight_goal_kg + 0.5) {
    return {
      mode: 'light',
      modeTitle: 'Light, high-satiety dinners',
      modeReason: 'High-protein, high-fiber dinners that keep you full without weighing down sleep.',
    };
  }
  return {
    mode: 'balanced',
    modeTitle: 'Balanced Nordic weeknight dinners',
    modeReason: 'Steady baseline — nourishing 20–30 min dinners that support sleep, steps, and recovery.',
  };
}

export function suggestHealthMeals(sum, recovery, existingRecipes = [], mealPlan = [], today = stockholmToday()) {
  const ctx = determineHealthMealMode(sum, recovery);
  const upcomingDays = new Set(dateRange(7, addDaysIso(today, 6)));
  const plannedIds = new Set((mealPlan || []).filter(m => upcomingDays.has(m.date)).map(m => m.recipe_id));
  const rx = MODE_KEYWORDS[ctx.mode] || MODE_KEYWORDS.balanced;

  // 1. Score matching recipes from the family's own Recept library first
  const fromLibrary = (existingRecipes || [])
    .filter(r => r?.title && !plannedIds.has(r.id))
    .map(r => {
      const hay = `${r.title} ${(r.ingredients || []).join(' ')}`;
      const hits = (hay.match(new RegExp(rx.source, 'gi')) || []).length;
      return { r, hits };
    })
    .filter(x => x.hits > 0)
    .sort((a, b) => b.hits - a.hits)
    .slice(0, 2)
    .map(({ r }) => ({
      title: r.title,
      why: `Already in your Recept library — fits today’s "${ctx.modeTitle.toLowerCase()}" focus.`,
      tags: ['Your recipe', ctx.mode === 'recovery' ? 'Recovery pick' : 'Health pick'],
      fromLibrary: true,
      recipeId: r.id,
      ingredients: r.ingredients || [],
      steps: r.steps || [],
    }));

  // 2. Top up to 4 total suggestions from curated Swedish healthy dinners
  const existingTitles = new Set((existingRecipes || []).map(r => r.title.toLowerCase()));
  const curated = CURATED_MEALS
    .filter(m => m.modes.includes(ctx.mode) && !existingTitles.has(m.title.toLowerCase()))
    .concat(CURATED_MEALS.filter(m => !m.modes.includes(ctx.mode) && !existingTitles.has(m.title.toLowerCase())))
    .slice(0, Math.max(2, 4 - fromLibrary.length))
    .map(m => ({ ...m, fromLibrary: false, recipeId: null }));

  return {
    ...ctx,
    meals: [...fromLibrary, ...curated].slice(0, 4),
  };
}
