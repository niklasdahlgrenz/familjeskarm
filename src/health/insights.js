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
      badge: 'Väntar på data',
      headline: 'Logga några dagar för att låsa upp återhämtningsanalys',
      advice: 'När minst 3 dagars sömn och vilopuls finns sparade håller Familjeskärmen utkik efter tidiga tecken på trötthet eller begynnande förkylning.',
      signals: [],
      softenGoalFactor: 1,
      hrSpike: null,
      consecShort: 0,
    };
  }

  const signals = [];
  if (hrSpike != null && hrSpike >= 4) signals.push(`Vilopuls +${hrSpike} bpm över 30d-baslinje (${Math.round(hrBaseline)} bpm)`);
  else if (hrSpike != null && hrSpike >= 3) signals.push(`Vilopuls något förhöjd (+${hrSpike} bpm mot baslinje)`);
  if (consecShort >= 2) signals.push(`${consecShort} korta nätter i rad (${recentSleeps.slice(0, consecShort).map(fmtSleep).join(', ')})`);
  else if (consecShort === 1) signals.push(`Kort sömn i natt (${fmtSleep(recentSleeps[0])})`);
  if (sharpDip) signals.push('Lägre rörelse än vanligt igår');

  if ((hrSpike != null && hrSpike >= 6) || (hrSpike != null && hrSpike >= 4 && consecShort >= 2)) {
    return {
      level: 'recovery',
      badge: 'Återhämtningsdag',
      headline: 'Tidig signal på trötthet eller förkylning — ta det lugnt idag',
      advice: 'Förhöjd vilopuls tillsammans med kort sömn syns ofta 1–2 dagar före utmattning eller förkylning. Stegmålet är mjukat ned idag — prioritera vätska, varm mat och en tidig kväll.',
      signals,
      softenGoalFactor: 0.6,
      hrSpike,
      consecShort,
    };
  }

  if ((hrSpike != null && hrSpike >= 3) || consecShort >= 2) {
    return {
      level: 'watch',
      badge: 'Mjukare tempo',
      headline: 'Kroppen mår bra av ett lugnare tempo idag',
      advice: 'En kort promenad i dagsljus och en lite tidigare nedvarvning ikväll hjälper nervsystemet att återhämta sig snabbt.',
      signals,
      softenGoalFactor: 0.8,
      hrSpike,
      consecShort,
    };
  }

  const readySignals = [];
  if (hrSpike != null && hrSpike <= 0) readySignals.push(`Vilopuls lugn (${latestHrRow.resting_hr} bpm, ${hrSpike === 0 ? 'på baslinje' : `${hrSpike} bpm mot baslinje`})`);
  if (recentSleeps.length && recentSleeps[0] >= goals.sleep_goal_min - 15) readySignals.push(`God sömn (${fmtSleep(recentSleeps[0])})`);

  return {
    level: 'ready',
    badge: 'Återhämtad & redo',
    headline: 'Stabil baslinje — inga tecken på överbelastning eller förkylning',
    advice: 'Sömn och vilopuls ser jämna och fina ut. En utmärkt dag för ditt vanliga stegmål eller ett fokuserat träningspass.',
    signals: readySignals,
    softenGoalFactor: 1,
    hrSpike,
    consecShort,
  };
}

// ========== 2. 2-Week Habit Experiments ==========
export const EXPERIMENT_PRESETS = [
  { title: 'Inget koffein efter kl 14:00', hypothesis: 'Bättre sömnlängd och lägre vilopuls under natten' },
  { title: '15 min promenad efter middagen', hypothesis: 'Fler dagliga steg och lugnare kvällsåterhämtning' },
  { title: 'I säng före kl 22:45', hypothesis: 'Jämnare sömn och piggare morgonform' },
  { title: 'Skärmfritt 45 min före läggdags', hypothesis: 'Djupare vila och lägre nattpuls' },
  { title: '10 min dagsljus på morgonen', hypothesis: 'Starkare dygnsrytm under vinterhalvåret' },
  { title: 'Proteinrik frukost', hypothesis: 'Jämnare energi under dagen och stabilare vikttrend' },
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

  let verdict = 'Fortsätt logga Ja/Nej-dagar (minst 2 av varje behövs för jämförelse)';
  let verdictTone = 'neutral';
  if (sleepDelta != null || hrDelta != null || stepsDelta != null) {
    const score = (sleepDelta != null && sleepDelta >= 15 ? 1 : 0)
      + (hrDelta != null && hrDelta <= -1.5 ? 1 : 0)
      + (stepsDelta != null && stepsDelta >= 800 ? 1 : 0);
    if (score >= 1) {
      verdict = completedDays >= duration ? 'Tydlig positiv effekt — värd att behålla!' : 'Lovande positiv skillnad på Ja-dagar!';
      verdictTone = 'good';
    } else {
      verdict = completedDays >= duration ? 'Klar — ingen tydlig skillnad i mätvärdena än' : 'Mätvärdena ser liknande ut hittills — fortsätt testa';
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
    tags: ['Omega-3', 'Återhämtning', '25 min'],
    why: 'Rik på omega-3 och ingefära som stöttar återhämtning, lugnar kroppen och främjar god sömn.',
    ingredients: ['Laxfilé 500 g', 'Färsk ingefära', 'Lime', 'Broccoli', 'Jasminris eller quinoa', 'Soja'],
    steps: ['Sätt ugnen på 200 °C och lägg laxen i en ugnsform.', 'Riv ingefära, pressa lime och ringla soja över laxen tillsammans med broccoli.', 'Baka i ca 16–18 min och servera med kokt ris eller quinoa.'],
  },
  {
    title: 'Krämig röd linssoppa med gurkmeja & spenat',
    modes: ['recovery', 'light'],
    tags: ['Värmande', 'Magnesium', '20 min'],
    why: 'Varm, snäll mot magen och rik på magnesium från spenat samt värmande gurkmeja.',
    ingredients: ['Röda linser 2,5 dl', 'Kokosmjölk 400 ml', 'Krossade tomater', 'Färsk spenat', 'Vitlök & gul lök', 'Gurkmeja & spiskummin', 'Citron'],
    steps: ['Fräs hackad lök, vitlök, gurkmeja och spiskummin mjukt i olivolja.', 'Tillsätt sköljda linser, tomater, kokosmjölk och 4 dl vatten. Sjud 15 min.', 'Rör ner färsk spenat, smaka av med citron och salt.'],
  },
  {
    title: 'Kyckling- & ingefärasoppa med nudlar och grönt',
    modes: ['recovery', 'balanced'],
    tags: ['Immunstöd', 'Vätskerik', '25 min'],
    why: 'Värmande buljong med magert protein och färsk ingefära — perfekt när vilopulsen ber om extra vila.',
    ingredients: ['Kycklingfilé 400 g', 'Kycklingbuljong', 'Färsk ingefära & vitlök', 'Risnudlar', 'Morötter', 'Pak choi eller spenat'],
    steps: ['Sjud buljong med skivad ingefära, vitlök och tunna morotsslantar i 10 min.', 'Lägg i strimlad kyckling och låt sjuda 6–8 min tills den är genomkokt.', 'Vänd ner kokta risnudlar och bladgrönt strax före servering.'],
  },
  // High-activity / protein recharge dinners
  {
    title: 'Kycklingbowl med rostad sötpotatis, quinoa & avokado',
    modes: ['active', 'balanced'],
    tags: ['Proteinrik', 'Långsamma kolhydrater', '30 min'],
    why: 'Fyller på energidepåerna efter aktiva dagar med långsamma kolhydrater, protein och nyttiga fetter.',
    ingredients: ['Kycklingfilé 500 g', 'Sötpotatis 2 st', 'Quinoa 2 dl', 'Avokado 2 st', 'Babyspenat', 'Grekisk yoghurt & vitlök'],
    steps: ['Rosta tärnad sötpotatis i ugn (215 °C) i 25 min och koka quinoan.', 'Stek kryddad kyckling gyllene och skiva upp.', 'Bygg bowls med spenat, quinoa, sötpotatis, kyckling, avokado och vitlöksdipp.'],
  },
  {
    title: 'Shakshuka med kikärtor, spenat & fetaost',
    modes: ['active', 'light', 'balanced'],
    tags: ['Protein + järn', 'Allt i en panna', '20 min'],
    why: 'Snabb järn- och proteinboost i en enda panna med ägg, kikärtor och spenat — noll köksstress.',
    ingredients: ['Ägg 6 st', 'Kikärtor 1 frp', 'Krossade tomater 2 frp', 'Paprika', 'Färsk spenat', 'Fetaost', 'Surdegsbröd'],
    steps: ['Fräs paprika, vitlök och spiskummin, häll på tomater och kikärtor och sjud 10 min.', 'Vänd ner spenat, gör gropar och knäck i äggen. Låt sjuda under lock 5–6 min.', 'Toppa med smulad fetaost och servera med rostat surdegsbröd.'],
  },
  {
    title: 'Ugnsstekt torsk med citron, dill & rostade rotfrukter',
    modes: ['light', 'balanced', 'recovery'],
    tags: ['Lätt & mättande', 'Kvällsvänlig', '30 min'],
    why: 'Lätt och mättande middag som ger lugn matsmältning inför natten.',
    ingredients: ['Torskrygg 500 g', 'Morötter & palsternacka', 'Potatis', 'Citron', 'Färsk dill', 'Lätt crème fraiche'],
    steps: ['Rosta klyftade rotfrukter och potatis på 210 °C i ca 25 min.', 'Baka torsken med citron, dill och en klick olivolja de sista 12 minuterna.', 'Servera med kall dillsås på crème fraiche och citronzest.'],
  },
  {
    title: 'Kalkon- eller nötfärswok med broccoli, cashewnötter & lime',
    modes: ['active', 'light'],
    tags: ['Hög proteinhalt', 'Snabb', '20 min'],
    why: 'Krispig och proteinrik 20-minutersmiddag för jämn energi hela kvällen.',
    ingredients: ['Kalkon- eller nötfärs 500 g', 'Broccoli', 'Sockerärtor', 'Morot', 'Cashewnötter', 'Ingefära, vitlök & soja'],
    steps: ['Stek färsen på hög värme med riven ingefära och vitlök.', 'Woka med buketter av broccoli, skivad morot och sockerärtor i 4 min.', 'Smaka av med soja och lime, toppa med rostade cashewnötter.'],
  },
  {
    title: 'Medelhavsplåt med halloumi, kikärtor & ugnsgrönsaker',
    modes: ['balanced', 'light'],
    tags: ['Fiberrik', 'Allt på en plåt', '25 min'],
    why: 'Fiberrik ugnsplåt med minimalt med disk och jämnt blodsocker över natten.',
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
      modeTitle: 'Återhämtning & sömnvänligt',
      modeReason: recovery.level === 'recovery'
        ? 'Vilopuls och sömn pekar på att varma, lättsmälta och näringsrika middagar passar extra bra ikväll.'
        : 'Lätta trötthetssignaler — middagar rika på magnesium och omega-3 hjälper sömnen på traven.',
    };
  }
  if ((sum?.stepsAvg7 != null && sum.stepsAvg7 >= (sum.goals?.steps_goal || 8000)) || (sum?.todaySteps != null && sum.todaySteps >= (sum.goals?.steps_goal || 8000))) {
    return {
      mode: 'active',
      modeTitle: 'Proteinrik påfyllning',
      modeReason: 'Bra rörelse i veckan! Fokus på protein och långsamma kolhydrater för god återhämtning.',
    };
  }
  if (sum?.goals?.weight_goal_kg != null && sum?.latestWeight?.weight_kg != null && sum.latestWeight.weight_kg > sum.goals.weight_goal_kg + 0.5) {
    return {
      mode: 'light',
      modeTitle: 'Lätt & mättande',
      modeReason: 'Protein- och fiberrika rätter som mättar skönt utan att tynga sömnen.',
    };
  }
  return {
    mode: 'balanced',
    modeTitle: 'Balanserade vardagsmiddagar',
    modeReason: 'Stabil dagsform — näringsrika 20–30-minutersrätter som stöttar sömn, steg och ork.',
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
      why: `Finns redan i er receptbok — passar perfekt för dagens fokus (${ctx.modeTitle.toLowerCase()}).`,
      tags: ['Eget recept', ctx.mode === 'recovery' ? 'Återhämtning' : 'Bra val idag'],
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
