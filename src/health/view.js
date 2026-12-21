// Native Health (Hälsa) view inside Familjeskärmen:
// Shared household Daily Pulse (Hubby / Wifey / Together), Early Burnout / Cold Detection,
// 2-Week Habit Experiments (Yes-vs-No metric impact), Health-Aware Matsedel Suggestions
// (connected to Recept, Matsedel & Inköp + optional Gemini AI), and Android Health Connect sync.
import './health.css';
import {
  PEOPLE, stockholmToday, addDaysIso, fmtSleep, fmtSteps, fmtWeight, fmtShortDay,
  relTimeAgo, summarizePerson, progressRingSvg, barChartSvg, lineChartSvg,
  parseHealthPayload, parseHealthCsv,
} from './metrics.js';
import {
  detectRecoverySignal, EXPERIMENT_PRESETS, evaluateExperiment, suggestHealthMeals,
} from './insights.js';
import { createHealthStore } from './store.js';

const srcBadge = s => {
  if (!s || s === 'manual') return '✏️ Manuell';
  if (s.includes('health_connect') || s.includes('webhook') || s.includes('hc')) return '📱 Health Connect';
  if (s.includes('import') || s.includes('csv')) return '📄 Import';
  return `📱 ${s}`;
};

export function mountHealthView(host, appStore, { toast, icon, esc, celebrate, getRecipes, getMealPlan, onPlanMeal, onAddShoppingItems }) {
  const hstore = createHealthStore(appStore);

  const ui = {
    who: 'niklas', // 'niklas' | 'sambo' | 'together'
    range: 14, // 7 | 14 | 30 | 90
    modal: null, // null | { kind: 'log'|'connect'|'experiment'|'planMeal', ... }
    freshTokens: {},
    testing: false,
    aiBusy: false,
    aiCoach: {}, // { niklas: { coachNote, meals }, sambo: { ... } }
    aiUnconfigured: false,
    loaded: false,
  };

  let loadPromise = null;
  async function ensureLoaded() {
    if (ui.loaded) return;
    if (loadPromise) return loadPromise;
    loadPromise = (async () => {
      await hstore.load();
      ui.loaded = true;
    })();
    try { await loadPromise; } finally { loadPromise = null; }
  }

  hstore.subscribe(() => { if (!host.hidden) paint(); });

  async function open() {
    paint();
    await ensureLoaded();
    paint();
  }

  const webhookOrigin = () => (typeof location !== 'undefined' && /^https?:/.test(location.origin)
    ? location.origin
    : 'https://familjeskarm.rose-and-root-reminders.workers.dev');

  // Helper to get active meal list (AI override if fetched, else smart built-in engine)
  function currentMealsFor(state, personKey, sum, recovery) {
    const base = suggestHealthMeals(sum, recovery, getRecipes?.() || [], getMealPlan?.() || []);
    const ai = ui.aiCoach[personKey];
    if (ai?.meals?.length) {
      return {
        ...base,
        aiNote: ai.coachNote || '',
        fromAi: true,
        meals: ai.meals.map(m => ({ ...m, fromLibrary: false, recipeId: null })),
      };
    }
    return { ...base, aiNote: '', fromAi: false };
  }

  // ---------- Person Pulse View
  function renderPerson(state, personKey) {
    const meta = PEOPLE[personKey];
    const profile = state.profiles[personKey];
    const rows = state.daily.filter(r => r.person === personKey);
    const sum = summarizePerson(rows, profile, ui.range);
    const recovery = detectRecoverySignal(rows, profile, sum.today);

    const effectiveStepGoal = Math.round(sum.goals.steps_goal * (recovery.softenGoalFactor || 1));
    const effectiveStepsPct = sum.todaySteps != null
      ? Math.min(100, Math.round((sum.todaySteps / Math.max(1, effectiveStepGoal)) * 100))
      : 0;

    const sleepPct = sum.latestSleep?.sleep_min != null
      ? Math.min(100, Math.round((sum.latestSleep.sleep_min / Math.max(1, sum.goals.sleep_goal_min)) * 100))
      : 0;
    const sleepQuality = sum.latestSleep?.sleep_min == null ? ''
      : sum.latestSleep.sleep_min >= sum.goals.sleep_goal_min ? '<span class="hl-chip good">Utvilad</span>'
        : sum.latestSleep.sleep_min >= sum.goals.sleep_goal_min - 45 ? '<span class="hl-chip">I fas</span>'
          : '<span class="hl-chip warn">Kort natt</span>';

    const hrBadge = sum.hrDelta == null ? ''
      : sum.hrDelta <= -2 ? `<span class="hl-chip good">${sum.hrDelta} bpm mot 30d</span>`
        : sum.hrDelta >= 4 ? `<span class="hl-chip warn">+${sum.hrDelta} bpm mot 30d</span>`
          : `<span class="hl-chip">${sum.hrDelta >= 0 ? '+' : ''}${sum.hrDelta} bpm mot 30d</span>`;

    const wtBadge = sum.weightDelta == null ? ''
      : `<span class="hl-chip">${sum.weightDelta > 0 ? '+' : ''}${sum.weightDelta.toFixed(1)} kg (${ui.range}d)</span>`;

    const syncConnected = !!profile?.token_hint;
    const syncText = profile?.last_sync_at
      ? `Synkad med Android · ${relTimeAgo(profile.last_sync_at)}`
      : syncConnected
        ? `Webhook redo (…${profile.token_hint}) · väntar på första synk`
        : 'Koppla Android Health Connect ↗';

    const recIco = recovery.level === 'recovery' ? '🛡️' : recovery.level === 'watch' ? '🌤️' : recovery.level === 'ready' ? '💚' : '✨';

    // Experiments for this person
    const myExps = (state.experiments || []).filter(e => e.person === personKey && e.status !== 'archived');
    const activeExp = myExps.find(e => e.status === 'active') || null;
    const activeEval = activeExp ? evaluateExperiment(activeExp, rows, sum.today) : null;
    const pastExps = myExps.filter(e => e.status === 'completed').slice(0, 3);

    // Health-Aware Matsedel
    const mealRec = currentMealsFor(state, personKey, sum, recovery);
    const recent = [...rows].sort((a, b) => b.day.localeCompare(a.day)).slice(0, 14);

    return `<div class="hl-head">
      <div><h2>Dagens puls · ${esc(meta.label)}</h2></div>
      <button type="button" class="hl-sync-pill ${profile?.last_sync_at ? 'ok' : ''}" data-hl-open-connect="${personKey}">
        <span>${profile?.last_sync_at ? '●' : '○'}</span>
        <span>${esc(syncText)}</span>
      </button>
    </div>

    <section class="hl-recovery ${recovery.level}" aria-label="Återhämtning och dagsform">
      <div class="hl-recovery-left">
        <div class="hl-recovery-ico" aria-hidden="true">${recIco}</div>
        <div style="min-width:0">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <span class="hl-chip ${recovery.level === 'ready' ? 'good' : recovery.level === 'recovery' || recovery.level === 'watch' ? 'warn' : ''}">${esc(recovery.badge)}</span>
            <strong style="font-size:15.5px">${esc(recovery.headline)}</strong>
          </div>
          <div class="hl-kpi-sub" style="margin-top:4px">${esc(mealRec.aiNote || recovery.advice)}</div>
          ${recovery.signals.length ? `<div class="hl-signals">${recovery.signals.map(s => `<span class="hl-chip">${esc(s)}</span>`).join('')}</div>` : ''}
        </div>
      </div>
    </section>

    <section class="hl-kpis">
      <article class="hl-kpi">
        <div class="hl-kpi-top">
          <div>
            <div class="hl-kpi-lbl" style="color:var(--hl-steps)">👟 Steg idag</div>
            <div class="hl-kpi-val">${fmtSteps(sum.todaySteps)}</div>
          </div>
          ${progressRingSvg(effectiveStepsPct, meta.accent, 64)}
        </div>
        <div class="hl-kpi-sub">
          ${recovery.softenGoalFactor < 1
            ? `Återhämtningstempo ${fmtSteps(effectiveStepGoal)} (normalt ${fmtSteps(sum.goals.steps_goal)})`
            : `Mål ${fmtSteps(sum.goals.steps_goal)} · 7d-snitt <strong>${fmtSteps(sum.stepsAvg7)}</strong>`}
          ${sum.streak >= 2 ? `<div style="margin-top:6px"><span class="hl-chip good">🔥 ${sum.streak} dagar i rad över målet</span></div>` : ''}
        </div>
      </article>

      <article class="hl-kpi">
        <div class="hl-kpi-top">
          <div>
            <div class="hl-kpi-lbl" style="color:var(--hl-sleep)">🌙 Sömn</div>
            <div class="hl-kpi-val">${fmtSleep(sum.latestSleep?.sleep_min)}</div>
          </div>
          ${sleepQuality}
        </div>
        <div class="hl-bar-track"><div class="hl-bar-fill" style="width:${sleepPct}%;background:var(--hl-sleep)"></div></div>
        <div class="hl-kpi-sub">
          Mål ${fmtSleep(sum.goals.sleep_goal_min)} · 7d-snitt <strong>${fmtSleep(sum.sleepAvg7)}</strong>
          ${sum.latestSleep && sum.latestSleep.day !== sum.today ? ` · ${fmtShortDay(sum.latestSleep.day)}` : ''}
        </div>
      </article>

      <article class="hl-kpi">
        <div class="hl-kpi-top">
          <div>
            <div class="hl-kpi-lbl" style="color:var(--hl-hr)">❤️ Vilopuls</div>
            <div class="hl-kpi-val">${sum.latestHr?.resting_hr != null ? `${sum.latestHr.resting_hr} <span style="font-size:15px;font-weight:650;color:var(--mut)">bpm</span>` : '—'}</div>
          </div>
          ${hrBadge}
        </div>
        <div class="hl-kpi-sub">
          7d-snitt <strong>${sum.hrAvg7 != null ? `${sum.hrAvg7} bpm` : '—'}</strong>
          ${sum.latestHr && sum.latestHr.day !== sum.today ? ` · ${fmtShortDay(sum.latestHr.day)}` : ''}
        </div>
      </article>

      <article class="hl-kpi">
        <div class="hl-kpi-top">
          <div>
            <div class="hl-kpi-lbl" style="color:var(--hl-weight)">⚖️ Vikt</div>
            <div class="hl-kpi-val">${sum.latestWeight?.weight_kg != null ? `${Number(sum.latestWeight.weight_kg).toFixed(1)} <span style="font-size:15px;font-weight:650;color:var(--mut)">kg</span>` : '—'}</div>
          </div>
          ${wtBadge}
        </div>
        <div class="hl-kpi-sub">
          ${sum.goals.weight_goal_kg != null ? `Mål <strong>${Number(sum.goals.weight_goal_kg).toFixed(1)} kg</strong>` : 'Inget målvärde satt'}
          ${sum.latestWeight ? ` · ${fmtShortDay(sum.latestWeight.day)}` : ''}
        </div>
      </article>
    </section>

    <section class="hl-card">
      <div class="hl-card-h">
        <div>
          <h3>🧪 2-veckorsexperiment</h3>
          <div class="hl-kpi-sub">Testa en liten vana i 14 dagar och jämför din faktiska sömn &amp; vilopuls på Ja- respektive Nej-dagar</div>
        </div>
        <button type="button" class="hl-btn sm hl-pri" data-hl-open-exp="${personKey}">+ Nytt 14-dagarstest</button>
      </div>

      ${activeExp && activeEval ? `<div class="hl-exp-card">
        <div class="hl-exp-top">
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <span class="hl-chip good">Dag ${activeEval.dayNumber} av ${activeEval.duration}</span>
              <strong style="font-size:16px">${esc(activeExp.title)}</strong>
            </div>
            ${activeExp.hypothesis ? `<div class="hl-kpi-sub" style="margin-top:3px">${esc(activeExp.hypothesis)}</div>` : ''}
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="hl-btn sm ${activeEval.todayChecked === 'yes' ? 'hl-pri' : ''}" data-hl-exp-check="${esc(activeExp.id)}:${sum.today}:yes">✓ Ja idag</button>
            <button type="button" class="hl-btn sm ${activeEval.todayChecked === 'no' ? 'hl-dng' : ''}" data-hl-exp-check="${esc(activeExp.id)}:${sum.today}:no">✕ Nej idag</button>
            ${activeEval.isFinished ? `<button type="button" class="hl-btn sm" data-hl-exp-done="${esc(activeExp.id)}">Slutför</button>` : ''}
            <button type="button" class="hl-btn sm hl-dng" data-hl-exp-del="${esc(activeExp.id)}" aria-label="Ta bort experiment">✕</button>
          </div>
        </div>

        <div class="hl-exp-dots" role="group" aria-label="14-dagars avstämning (tryck på en dag för att ändra)">
          ${activeEval.days.map(d => `<button type="button" class="hl-exp-dot ${d.state} ${d.day === sum.today ? 'today' : ''}"
            ${d.state === 'future' ? 'disabled' : `data-hl-exp-cycle="${esc(activeExp.id)}:${d.day}:${d.state}"`}
            title="${esc(fmtShortDay(d.day))} (${d.state === 'yes' ? 'Ja' : d.state === 'no' ? 'Nej' : 'Ej loggad'})">${d.state === 'yes' ? '✓' : d.state === 'no' ? '✕' : d.index}</button>`).join('')}
        </div>

        <div class="hl-exp-impact">
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
            <span class="hl-chip ${activeEval.verdictTone === 'good' ? 'good' : ''}">${esc(activeEval.verdict)}</span>
            <span class="hl-kpi-sub">${activeEval.yesCount} Ja · ${activeEval.noCount} Nej</span>
          </div>
          <div style="display:flex;gap:7px;flex-wrap:wrap">
            ${activeEval.sleepDelta != null ? `<span class="hl-chip ${activeEval.sleepDelta >= 10 ? 'good' : ''}">🌙 ${activeEval.sleepDelta >= 0 ? '+' : ''}${activeEval.sleepDelta} min sömn</span>` : ''}
            ${activeEval.hrDelta != null ? `<span class="hl-chip ${activeEval.hrDelta <= -1 ? 'good' : ''}">❤️ ${activeEval.hrDelta > 0 ? '+' : ''}${activeEval.hrDelta} bpm vilopuls</span>` : ''}
            ${activeEval.stepsDelta != null ? `<span class="hl-chip ${activeEval.stepsDelta >= 500 ? 'good' : ''}">👟 ${activeEval.stepsDelta >= 0 ? '+' : ''}${fmtSteps(activeEval.stepsDelta)} steg</span>` : ''}
          </div>
        </div>
      </div>` : `<div class="hl-chart-empty">
        Inget aktivt 2-veckorsexperiment för ${esc(meta.label)} just nu. Välj t.ex. <strong>”Inget koffein efter kl 14:00”</strong> och låt siffrorna visa vad som faktiskt gör skillnad!
      </div>`}

      ${pastExps.length ? `<div style="margin-top:12px;display:flex;flex-wrap:wrap;gap:8px">
        ${pastExps.map(pe => {
          const ev = evaluateExperiment(pe, rows, sum.today);
          return `<span class="hl-chip">${esc(pe.title)} · ${ev.sleepDelta != null ? `${ev.sleepDelta >= 0 ? '+' : ''}${ev.sleepDelta}m sömn` : `${ev.yesCount}/${ev.duration} dagar`}</span>`;
        }).join('')}
      </div>` : ''}
    </section>

    <section class="hl-card">
      <div class="hl-card-h">
        <div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <h3>🍽️ Middagsförslag för din dagsform</h3>
            <span class="hl-chip good">${esc(mealRec.modeTitle)}</span>
            ${mealRec.fromAi ? '<span class="hl-chip">✨ Gemini AI</span>' : ''}
          </div>
          <div class="hl-kpi-sub" style="margin-top:3px">${esc(mealRec.modeReason)}</div>
        </div>
        <button type="button" class="hl-btn sm" data-hl-ai-refresh="${personKey}" ${ui.aiBusy ? 'disabled' : ''}>${ui.aiBusy ? 'Tänker…' : '✨ Nya AI-förslag'}</button>
      </div>
      ${ui.aiUnconfigured ? `<div class="hl-kpi-sub" style="margin-bottom:10px;padding:8px 12px;border-radius:11px;background:var(--hl-soft)">Använder inbyggd smart måltidsmatchning (fungerar även offline). För live Gemini AI-förslag krävs inloggning + <code>GEMINI_API_KEY</code> på Workern.</div>` : ''}
      <div class="hl-meals">
        ${mealRec.meals.map((meal, idx) => `<article class="hl-meal">
          <div style="display:flex;gap:5px;flex-wrap:wrap">${(meal.tags || []).map(tg => `<span class="hl-chip ${meal.fromLibrary ? 'good' : ''}">${esc(tg)}</span>`).join('')}</div>
          <h4>${esc(meal.title)}</h4>
          <div class="hl-kpi-sub">${esc(meal.why)}</div>
          <div class="hl-meal-acts">
            <button type="button" class="hl-btn sm hl-pri" data-hl-plan-meal="${personKey}:${idx}">+ Till Matsedel</button>
            ${meal.ingredients?.length ? `<button type="button" class="hl-btn sm" data-hl-shop-meal="${personKey}:${idx}">🛒 + Ingredienser</button>` : ''}
          </div>
        </article>`).join('')}
      </div>
    </section>

    <section class="hl-grid2">
      <article class="hl-card">
        <div class="hl-card-h">
          <div><h3>Steg</h3><div class="hl-kpi-sub">Streckad linje = mål (${fmtSteps(sum.goals.steps_goal)})</div></div>
          <span class="hl-chip">${ui.range}d</span>
        </div>
        ${barChartSvg(sum.series, 'steps', { color: meta.accent, goal: sum.goals.steps_goal, fmt: v => `${fmtSteps(v)} steg` })}
      </article>

      <article class="hl-card">
        <div class="hl-card-h">
          <div><h3>Sömnlängd</h3><div class="hl-kpi-sub">Streckad linje = mål (${fmtSleep(sum.goals.sleep_goal_min)})</div></div>
          <span class="hl-chip">${ui.range}d</span>
        </div>
        ${barChartSvg(sum.series, 'sleep_min', { color: '#8b5cf6', goal: sum.goals.sleep_goal_min, fmt: fmtSleep })}
      </article>

      <article class="hl-card">
        <div class="hl-card-h">
          <div><h3>Vilopuls</h3><div class="hl-kpi-sub">Lägre och jämn trend tyder på god återhämtning</div></div>
          <span class="hl-chip">${sum.hrAvg7 != null ? `7d-snitt ${sum.hrAvg7} bpm` : `${ui.range}d`}</span>
        </div>
        ${lineChartSvg(sum.series, 'resting_hr', { color: '#f43f5e', fmt: v => `${v} bpm`, uid: `hr-${personKey}` })}
      </article>

      <article class="hl-card">
        <div class="hl-card-h">
          <div><h3>Vikttrend</h3><div class="hl-kpi-sub">${sum.goals.weight_goal_kg != null ? `Streckad linje = målvikt (${Number(sum.goals.weight_goal_kg).toFixed(1)} kg)` : 'Logga några dagar för att följa trenden i lugn takt'}</div></div>
          <span class="hl-chip">${ui.range}d</span>
        </div>
        ${lineChartSvg(sum.series, 'weight_kg', { color: '#0ea5e9', goal: sum.goals.weight_goal_kg, fmt: fmtWeight, uid: `wt-${personKey}` })}
      </article>
    </section>

    <section class="hl-card">
      <div class="hl-card-h">
        <div><h3>Senaste dagarna</h3><div class="hl-kpi-sub">Nyast överst — tryck på valfri rad för att ändra eller komplettera</div></div>
        <button type="button" class="hl-btn sm" data-hl-log="${personKey}:${sum.today}">+ Logga dag</button>
      </div>
      ${recent.length ? `<div class="hl-table-wrap"><table class="hl-table">
        <thead><tr><th>Dag</th><th>Steg</th><th>Sömn</th><th>Vilopuls</th><th>Vikt</th><th>Källa</th><th></th></tr></thead>
        <tbody>
          ${recent.map(r => `<tr>
            <td><strong>${esc(fmtShortDay(r.day))}</strong>${r.note ? `<div class="hl-kpi-sub">${esc(r.note)}</div>` : ''}</td>
            <td>${fmtSteps(r.steps)}</td>
            <td>${fmtSleep(r.sleep_min)}</td>
            <td>${r.resting_hr != null ? `${r.resting_hr} bpm` : '—'}</td>
            <td>${fmtWeight(r.weight_kg)}</td>
            <td><span class="hl-chip">${esc(srcBadge(r.source))}</span></td>
            <td style="text-align:right"><button type="button" class="hl-btn sm" data-hl-log="${personKey}:${esc(r.day)}">Ändra</button></td>
          </tr>`).join('')}
        </tbody>
      </table></div>` : `<div class="hl-chart-empty">Inga sparade dagar för ${esc(meta.label)} än. Tryck på <strong>+ Logga idag</strong> eller <strong>📱 Koppla Android</strong> ovan!</div>`}
    </section>`;
  }

  // ---------- Together Household View
  function renderTogether(state) {
    const nRows = state.daily.filter(r => r.person === 'niklas');
    const sRows = state.daily.filter(r => r.person === 'sambo');
    const nSum = summarizePerson(nRows, state.profiles.niklas, ui.range);
    const sSum = summarizePerson(sRows, state.profiles.sambo, ui.range);
    const nRec = detectRecoverySignal(nRows, state.profiles.niklas, nSum.today);
    const sRec = detectRecoverySignal(sRows, state.profiles.sambo, sSum.today);
    const combinedWeek = nSum.weekStepsTotal + sSum.weekStepsTotal;
    const approxKm = (combinedWeek * 0.00075).toFixed(1);

    const cardFor = (key, sum, rec) => {
      const m = PEOPLE[key];
      const prof = state.profiles[key];
      const exp = (state.experiments || []).find(e => e.person === key && e.status === 'active');
      return `<article class="hl-person-card">
        <div class="hl-card-h" style="margin-bottom:0">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            <span class="hl-dot" style="width:12px;height:12px;background:${m.accent}"></span>
            <h3 style="font-size:20px">${esc(m.label)}</h3>
            <span class="hl-chip ${rec.level === 'ready' ? 'good' : rec.level === 'recovery' || rec.level === 'watch' ? 'warn' : ''}">${esc(rec.badge)}</span>
          </div>
          <div style="display:flex;gap:8px;align-items:center">
            <button type="button" class="hl-btn sm" data-hl-who="${key}">Öppna trender ↗</button>
            <button type="button" class="hl-btn sm hl-pri" data-hl-log="${key}:${sum.today}">+ Logga</button>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:16px">
          ${progressRingSvg(sum.stepsPct, m.accent, 74)}
          <div>
            <div class="hl-kpi-lbl">Steg idag</div>
            <div style="font-size:28px;font-weight:850;letter-spacing:-.025em;font-variant-numeric:tabular-nums">${fmtSteps(sum.todaySteps)}</div>
            <div class="hl-kpi-sub">Mål ${fmtSteps(sum.goals.steps_goal)} · 7d-snitt ${fmtSteps(sum.stepsAvg7)}</div>
          </div>
        </div>
        <div class="hl-mini-grid">
          <div class="hl-mini"><small>🌙 Sömn</small><b>${fmtSleep(sum.latestSleep?.sleep_min)}</b><span class="hl-kpi-sub">7d-snitt ${fmtSleep(sum.sleepAvg7)}</span></div>
          <div class="hl-mini"><small>❤️ Vilopuls</small><b>${sum.latestHr?.resting_hr != null ? `${sum.latestHr.resting_hr} bpm` : '—'}</b><span class="hl-kpi-sub">7d-snitt ${sum.hrAvg7 != null ? `${sum.hrAvg7} bpm` : '—'}</span></div>
          <div class="hl-mini"><small>⚖️ Vikt</small><b>${fmtWeight(sum.latestWeight?.weight_kg)}</b><span class="hl-kpi-sub">${sum.weightDelta != null ? `${sum.weightDelta > 0 ? '+' : ''}${sum.weightDelta} kg (${ui.range}d)` : 'Senaste'}</span></div>
          <div class="hl-mini"><small>🧪 Aktivt test</small><b style="font-size:13.5px;margin-top:6px;line-height:1.25">${exp ? esc(exp.title) : 'Inget aktivt'}</b><span class="hl-kpi-sub">${prof?.last_sync_at ? `Synkad ${relTimeAgo(prof.last_sync_at)}` : 'Redo att synka'}</span></div>
        </div>
      </article>`;
    };

    return `<section class="hl-together-hero">
      <div>
        <div class="hl-kpi-lbl" style="color:var(--hl-accent)">HUSHÅLLETS PULS · SENASTE 7 DAGARNA</div>
        <h2 style="margin:4px 0 4px;font-size:clamp(24px,3vw,32px);font-weight:850;letter-spacing:-.025em">${fmtSteps(combinedWeek)} steg tillsammans</h2>
        <div class="hl-kpi-sub">Motsvarar ungefär <strong>${approxKm.replace('.', ',')} km</strong> promenerat tillsammans senaste veckan.</div>
      </div>
      <button type="button" class="hl-btn hl-pri" data-hl-open-connect="niklas">📱 Koppla Android-mobiler</button>
    </section>

    <section class="hl-grid2">
      ${cardFor('niklas', nSum, nRec)}
      ${cardFor('sambo', sSum, sRec)}
    </section>`;
  }

  // ---------- Modals
  function renderModal(state) {
    if (!ui.modal) return '';
    const m = ui.modal;

    if (m.kind === 'experiment') {
      const person = m.person || 'niklas';
      return `<div class="hl-modal-bg" data-hl-modal-bg>
        <div class="hl-modal" role="dialog" aria-modal="true" aria-label="Starta ett 2-veckorsexperiment">
          <div class="hl-card-h">
            <div><h3>Starta 2-veckorsexperiment — ${esc(PEOPLE[person].label)}</h3><div class="hl-kpi-sub">Välj ett färdigt förslag eller skriv ett eget 14-dagarstest</div></div>
            <button type="button" class="hl-btn sm" data-hl-act="closeModal">Avbryt</button>
          </div>
          <div class="hl-presets" style="margin-bottom:14px">
            ${EXPERIMENT_PRESETS.map((pr, i) => `<button type="button" class="hl-preset" data-hl-preset="${i}">${esc(pr.title)}</button>`).join('')}
          </div>
          <form data-hl-form="startExperiment" data-person="${person}" style="display:flex;flex-direction:column;gap:12px">
            <div class="hl-fld"><label>Vana att testa</label><input class="hl-in" name="title" placeholder="T.ex. Inget koffein efter kl 14:00" maxlength="120" required></div>
            <div class="hl-fld"><label>Vad hoppas du ska förbättras? (valfritt)</label><input class="hl-in" name="hypothesis" placeholder="Bättre sömn och lägre vilopuls under natten" maxlength="180"></div>
            <div class="hl-form-grid">
              <div class="hl-fld"><label>Startdatum</label><input class="hl-in" type="date" name="start_date" value="${stockholmToday()}" required></div>
              <div class="hl-fld"><label>Längd (dagar)</label><input class="hl-in" type="number" name="duration_days" min="7" max="30" value="14" required></div>
            </div>
            <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:6px">
              <button type="button" class="hl-btn" data-hl-act="closeModal">Avbryt</button>
              <button type="submit" class="hl-btn hl-pri">Starta 14-dagarstest 🧪</button>
            </div>
          </form>
        </div>
      </div>`;
    }

    if (m.kind === 'askShop') {
      const meal = m.meal;
      return `<div class="hl-modal-bg" data-hl-modal-bg>
        <div class="hl-modal" role="dialog" aria-modal="true" aria-label="Lägg till ingredienser i Inköp">
          <div class="hl-card-h">
            <div><h3>🛒 Lägga till ingredienser i Inköp?</h3><div class="hl-kpi-sub">${esc(meal.title)} ligger nu på Matsedel (${esc(fmtShortDay(m.day))}).</div></div>
            <button type="button" class="hl-btn sm" data-hl-act="closeModal">Hoppa över</button>
          </div>
          <div class="hl-kpi-sub" style="margin-bottom:14px">Vill du även lägga till receptets ${meal.ingredients.length} ingredienser på inköpslistan?</div>
          <div style="padding:10px 14px;border-radius:13px;background:var(--bg);border:1px solid var(--line);font-size:13px;margin-bottom:16px">${esc(meal.ingredients.join(' · '))}</div>
          <div style="display:flex;justify-content:flex-end;gap:8px">
            <button type="button" class="hl-btn" data-hl-act="closeModal">Nej, bara matsedeln</button>
            <button type="button" class="hl-btn hl-pri" data-hl-confirm-shop>🛒 Ja, lägg till i Inköp</button>
          </div>
        </div>
      </div>`;
    }

    if (m.kind === 'planMeal') {
      const meal = m.meal;
      const t = stockholmToday();
      const days = Array.from({ length: 7 }, (_, i) => addDaysIso(t, i));
      const planned = new Map((getMealPlan?.() || []).map(mp => [mp.date, mp.recipe_id]));
      const recMap = new Map((getRecipes?.() || []).map(r => [r.id, r.title]));

      return `<div class="hl-modal-bg" data-hl-modal-bg>
        <div class="hl-modal" role="dialog" aria-modal="true" aria-label="Planera på Matsedel">
          <div class="hl-card-h">
            <div><h3>Lägg på Matsedel</h3><div class="hl-kpi-sub">${esc(meal.title)}</div></div>
            <button type="button" class="hl-btn sm" data-hl-act="closeModal">Avbryt</button>
          </div>
          <div class="hl-kpi-sub" style="margin-bottom:12px">Välj vilken kväll ni vill äta rätten.${meal.fromLibrary ? '' : ' Receptet sparas även i er receptbok!'}</div>
          <div class="hl-day-picks">
            ${days.map(d => {
              const curTitle = planned.has(d) ? recMap.get(planned.get(d)) : '';
              return `<button type="button" class="hl-btn" style="height:auto;padding:10px 12px;border-radius:14px;flex-direction:column;align-items:flex-start;gap:2px" data-hl-pick-meal-day="${d}">
                <strong>${esc(fmtShortDay(d))}</strong>
                <span class="hl-kpi-sub" style="font-size:11px;white-space:normal;text-align:left">${curTitle ? `Ersätter: ${esc(curTitle)}` : 'Ledig kväll'}</span>
              </button>`;
            }).join('')}
          </div>
          ${meal.ingredients?.length ? `<div style="margin-top:16px;padding-top:12px;border-top:1px solid var(--line);display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
            <span class="hl-kpi-sub">Ingredienser: ${esc(meal.ingredients.join(', '))}</span>
          </div>` : ''}
        </div>
      </div>`;
    }

    if (m.kind === 'log') {
      const person = m.person || 'niklas';
      const day = m.day || stockholmToday();
      const existing = state.daily.find(r => r.person === person && r.day === day);
      const sleepH = existing?.sleep_min != null ? Math.floor(existing.sleep_min / 60) : '';
      const sleepM = existing?.sleep_min != null ? existing.sleep_min % 60 : '';

      return `<div class="hl-modal-bg" data-hl-modal-bg>
        <div class="hl-modal" role="dialog" aria-modal="true" aria-label="Logga dagens hälsa">
          <div class="hl-card-h">
            <div><h3>Logga dagens puls — ${esc(PEOPLE[person].label)}</h3><div class="hl-kpi-sub">Fyll i de värden du vill; tomma fält lämnas orörda</div></div>
            <button type="button" class="hl-btn sm" data-hl-act="closeModal">Avbryt</button>
          </div>
          <form data-hl-form="logDay" style="display:flex;flex-direction:column;gap:13px">
            <div class="hl-form-grid">
              <div class="hl-fld"><label>Person</label>
                <select class="hl-sel" name="person">
                  <option value="niklas" ${person === 'niklas' ? 'selected' : ''}>Hubby</option>
                  <option value="sambo" ${person === 'sambo' ? 'selected' : ''}>Wifey</option>
                </select>
              </div>
              <div class="hl-fld"><label>Dag</label>
                <input class="hl-in" type="date" name="day" value="${esc(day)}" max="${stockholmToday()}" required>
              </div>
            </div>
            <div class="hl-form-grid">
              <div class="hl-fld"><label>👟 Steg</label><input class="hl-in" type="number" name="steps" min="0" max="250000" step="1" placeholder="T.ex. 8500" value="${existing?.steps ?? ''}"></div>
              <div class="hl-fld"><label>❤️ Vilopuls (bpm)</label><input class="hl-in" type="number" name="resting_hr" min="25" max="220" step="1" placeholder="T.ex. 58" value="${existing?.resting_hr ?? ''}"></div>
            </div>
            <div class="hl-form-grid">
              <div class="hl-fld"><label>🌙 Sömn (timmar &amp; minuter)</label>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
                  <input class="hl-in" type="number" name="sleep_h" min="0" max="23" placeholder="Tim (t.ex. 7)" value="${sleepH}">
                  <input class="hl-in" type="number" name="sleep_m" min="0" max="59" placeholder="Min (t.ex. 30)" value="${sleepM}">
                </div>
              </div>
              <div class="hl-fld"><label>⚖️ Vikt (kg)</label><input class="hl-in" type="number" name="weight_kg" min="20" max="350" step="0.1" placeholder="T.ex. 78,5" value="${existing?.weight_kg ?? ''}"></div>
            </div>
            <div class="hl-fld"><label>Kort notering (valfritt)</label><input class="hl-in" name="note" maxlength="140" placeholder="Morgonpromenad, sen kväll, pigg…" value="${esc(existing?.note || '')}"></div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:6px">
              ${existing ? `<button type="button" class="hl-btn sm hl-dng" data-hl-del-day="${person}:${esc(day)}">Ta bort dag</button>` : '<span></span>'}
              <div style="display:flex;gap:8px">
                <button type="button" class="hl-btn" data-hl-act="closeModal">Avbryt</button>
                <button type="submit" class="hl-btn hl-pri">Spara dagens puls ✓</button>
              </div>
            </div>
          </form>
        </div>
      </div>`;
    }

    if (m.kind === 'connect') {
      const tab = m.tab || 'android';
      const person = m.person || 'niklas';
      const prof = state.profiles[person];
      const fresh = ui.freshTokens[person] || '';
      const fullUrl = fresh ? `${webhookOrigin()}/api/health/ingest?token=${fresh}` : '';

      return `<div class="hl-modal-bg" data-hl-modal-bg>
        <div class="hl-modal" role="dialog" aria-modal="true" aria-label="Koppla Android Health Connect och mål">
          <div class="hl-card-h">
            <div><h3>Hälsosynk &amp; Mål</h3><div class="hl-kpi-sub">Koppla Android Health Connect, importera historik eller ställ in dagsmål</div></div>
            <button type="button" class="hl-btn sm" data-hl-act="closeModal">Stäng</button>
          </div>

          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px;margin-bottom:16px">
            <div class="hl-seg">
              <button type="button" class="hl-seg-btn ${tab === 'android' ? 'on' : ''}" data-hl-ctab="android">📱 Android-synk</button>
              <button type="button" class="hl-seg-btn ${tab === 'import' ? 'on' : ''}" data-hl-ctab="import">📄 Importera fil</button>
              <button type="button" class="hl-seg-btn ${tab === 'goals' ? 'on' : ''}" data-hl-ctab="goals">🎯 Dagsmål</button>
            </div>
            <div class="hl-seg">
              <button type="button" class="hl-seg-btn ${person === 'niklas' ? 'on' : ''}" data-hl-cperson="niklas"><span class="hl-dot" style="background:${PEOPLE.niklas.accent}"></span>Hubby</button>
              <button type="button" class="hl-seg-btn ${person === 'sambo' ? 'on' : ''}" data-hl-cperson="sambo"><span class="hl-dot" style="background:${PEOPLE.sambo.accent}"></span>Wifey</button>
            </div>
          </div>

          ${tab === 'android' ? `
            <div style="display:flex;flex-direction:column;gap:12px">
              <div class="hl-kpi-sub">
                Varje person får en privat 256-bitars webhook-länk. Din Android-mobil skickar Steg, Sömn, Vilopuls &amp; Vikt från <strong>Health Connect</strong> (Fitbit, Samsung Health, Pixel Watch, Garmin m.fl.) direkt till Familjeskärmen i bakgrunden.
              </div>
              ${fullUrl ? `
                <div style="padding:12px 14px;border-radius:14px;background:color-mix(in srgb,#10b981 10%,var(--bg));border:1px solid color-mix(in srgb,#10b981 35%,var(--line))">
                  <div style="font-size:12px;font-weight:750;color:#059669;margin-bottom:6px">NY SYNKLÄNK FÖR ${esc(PEOPLE[person].label.toUpperCase())} — KOPIERA NU (VISAS ENDAST EN GÅNG)</div>
                  <div class="hl-codebox">${esc(fullUrl)}</div>
                  <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px">
                    <button type="button" class="hl-btn sm hl-pri" data-hl-copy="${esc(fullUrl)}">Kopiera webhook-URL</button>
                    <button type="button" class="hl-btn sm" data-hl-test-webhook="${person}" ${ui.testing ? 'disabled' : ''}>${ui.testing ? 'Testar…' : 'Skicka testanrop'}</button>
                  </div>
                </div>
              ` : `
                <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding:12px 14px;border-radius:14px;background:var(--bg);border:1px solid var(--line)">
                  <div>
                    <strong>${prof?.token_hint ? `Aktiv synklänk (slutar på …${esc(prof.token_hint)})` : `Ingen mobil kopplad än för ${esc(PEOPLE[person].label)}`}</strong>
                    <div class="hl-kpi-sub">${prof?.last_sync_at ? `Senast synkad ${relTimeAgo(prof.last_sync_at)} (${esc(prof.last_sync_source || 'health_connect')})` : 'Skapa en privat webhook-länk för att koppla din Android-mobil'}</div>
                  </div>
                  <div style="display:flex;gap:8px">
                    <button type="button" class="hl-btn sm hl-pri" data-hl-rotate="${person}">${prof?.token_hint ? 'Byt länk' : 'Skapa synklänk'}</button>
                    ${prof?.token_hint ? `<button type="button" class="hl-btn sm hl-dng" data-hl-revoke="${person}">Spärra</button>` : ''}
                  </div>
                </div>
              `}

              <div style="padding:14px 16px;border-radius:14px;background:var(--bg);border:1px solid var(--line)">
                <strong style="font-size:13.5px">Koppla Android Health Connect på 4 steg</strong>
                <ol class="hl-steps-guide">
                  <li>Öppna <strong>Inställningar → Health Connect</strong> på din mobil och slå på synk från <strong>Fitbit</strong>, <strong>Samsung Health</strong>, <strong>Pixel Watch</strong> eller <strong>Garmin</strong>.</li>
                  <li>Installera <strong>HC Webhook</strong> (eller <strong>Tasker / MacroDroid</strong>) och ge läsbehörighet för <em>Steg, Sömn, Puls och Vikt</em>.</li>
                  <li>Klistra in din personliga webhook-URL ovan (Metod: <code>POST</code>, JSON) med synk var 1–3:e timme.</li>
                  <li>Tryck på <strong>Test Webhook</strong> — Familjeskärmen uppdateras direkt!</li>
                </ol>
              </div>
            </div>
          ` : tab === 'import' ? `
            <form data-hl-form="importFile" style="display:flex;flex-direction:column;gap:12px">
              <div class="hl-kpi-sub">
                Importera historik för <strong>${esc(PEOPLE[person].label)}</strong> från <strong>Google Fit Takeout</strong> (<code>Daily activity metrics.csv</code>), Samsung Health CSV eller Health Connect JSON. Befintliga dagar slås ihop snyggt.
              </div>
              <div class="hl-fld"><label>Välj CSV- eller JSON-fil</label>
                <input class="hl-in" type="file" name="file" accept=".csv,.json,text/csv,application/json" style="padding-top:7px" required>
              </div>
              <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:4px">
                <button type="submit" class="hl-btn hl-pri">Importera till ${esc(PEOPLE[person].label)}s historik</button>
              </div>
            </form>
          ` : `
            <form data-hl-form="saveGoals" style="display:flex;flex-direction:column;gap:12px">
              <div class="hl-form-grid">
                <div class="hl-fld"><label>👟 Dagligt stegmål</label><input class="hl-in" type="number" name="steps_goal" min="500" max="100000" step="100" value="${prof?.steps_goal ?? 8000}" required></div>
                <div class="hl-fld"><label>⚖️ Målvikt i kg (valfritt)</label><input class="hl-in" type="number" name="weight_goal_kg" min="30" max="250" step="0.1" placeholder="Valfritt" value="${prof?.weight_goal_kg ?? ''}"></div>
              </div>
              <div class="hl-form-grid">
                <div class="hl-fld"><label>🌙 Sömnmål — timmar</label><input class="hl-in" type="number" name="sleep_h" min="3" max="12" value="${Math.floor((prof?.sleep_goal_min ?? 450) / 60)}" required></div>
                <div class="hl-fld"><label>🌙 Sömnmål — minuter</label><input class="hl-in" type="number" name="sleep_m" min="0" max="59" value="${(prof?.sleep_goal_min ?? 450) % 60}" required></div>
              </div>
              <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:6px">
                <button type="submit" class="hl-btn hl-pri">Spara mål för ${esc(PEOPLE[person].label)} ✓</button>
              </div>
            </form>
          `}
        </div>
      </div>`;
    }
    return '';
  }

  // ---------- Main Paint
  function paint() {
    const state = hstore.getState();
    const activePerson = ui.who === 'together' ? 'niklas' : ui.who;
    const body = ui.who === 'together' ? renderTogether(state) : renderPerson(state, ui.who);

    host.innerHTML = `<div class="hl-shell">
      <div class="hl-top-wrap">
        <header class="hl-top">
          <div class="hl-seg" role="tablist" aria-label="Hushållsmedlem">
            <button type="button" class="hl-seg-btn ${ui.who === 'niklas' ? 'on' : ''}" data-hl-who="niklas"><span class="hl-dot" style="background:${PEOPLE.niklas.accent}"></span>Hubby</button>
            <button type="button" class="hl-seg-btn ${ui.who === 'sambo' ? 'on' : ''}" data-hl-who="sambo"><span class="hl-dot" style="background:${PEOPLE.sambo.accent}"></span>Wifey</button>
            <button type="button" class="hl-seg-btn ${ui.who === 'together' ? 'on' : ''}" data-hl-who="together">Tillsammans</button>
          </div>
          <div class="hl-actions">
            <div class="hl-seg" role="group" aria-label="Tidsperiod">
              ${[7, 14, 30, 90].map(d => `<button type="button" class="hl-seg-btn ${ui.range === d ? 'on' : ''}" data-hl-range="${d}">${d}d</button>`).join('')}
            </div>
            <button type="button" class="hl-btn sm" data-hl-open-connect="${activePerson}">📱 Koppla Android</button>
            <button type="button" class="hl-btn sm hl-pri" data-hl-log="${activePerson}:${stockholmToday()}">+ Logga idag</button>
          </div>
        </header>
      </div>
      ${body}
      ${renderModal(state)}
    </div>`;
  }

  // Helper to resolve meal object by person + index
  function mealAt(personKey, idx) {
    const state = hstore.getState();
    const rows = state.daily.filter(r => r.person === personKey);
    const sum = summarizePerson(rows, state.profiles[personKey], ui.range);
    const recovery = detectRecoverySignal(rows, state.profiles[personKey], sum.today);
    const rec = currentMealsFor(state, personKey, sum, recovery);
    return rec.meals[idx] || null;
  }

  // ---------- Delegated Events (zero inline onclick)
  host.addEventListener('click', async e => {
    const who = e.target.closest('[data-hl-who]');
    if (who) { ui.who = who.dataset.hlWho; paint(); host.scrollTop = 0; return; }

    const rng = e.target.closest('[data-hl-range]');
    if (rng) { ui.range = Number(rng.dataset.hlRange) || 14; return paint(); }

    const logBtn = e.target.closest('[data-hl-log]');
    if (logBtn) {
      const [person, day] = logBtn.dataset.hlLog.split(':');
      ui.modal = { kind: 'log', person, day: day || stockholmToday() };
      return paint();
    }

    const connBtn = e.target.closest('[data-hl-open-connect]');
    if (connBtn) {
      ui.modal = { kind: 'connect', tab: 'android', person: connBtn.dataset.hlOpenConnect || 'niklas' };
      return paint();
    }

    const expOpen = e.target.closest('[data-hl-open-exp]');
    if (expOpen) {
      ui.modal = { kind: 'experiment', person: expOpen.dataset.hlOpenExp || 'niklas' };
      return paint();
    }

    const presetBtn = e.target.closest('[data-hl-preset]');
    if (presetBtn) {
      const pr = EXPERIMENT_PRESETS[Number(presetBtn.dataset.hlPreset)];
      const f = host.querySelector('[data-hl-form="startExperiment"]');
      if (pr && f) {
        f.elements.title.value = pr.title;
        f.elements.hypothesis.value = pr.hypothesis;
        f.elements.title.focus();
      }
      return;
    }

    const expCheck = e.target.closest('[data-hl-exp-check]');
    if (expCheck) {
      const [id, day, val] = expCheck.dataset.hlExpCheck.split(':');
      await hstore.checkInExperiment(id, day, val === 'yes');
      if (val === 'yes') celebrate?.(expCheck);
      toast(val === 'yes' ? 'Loggade Ja för idag 🧪' : 'Loggade Nej — båda behövs för jämförelse!');
      return paint();
    }

    const expCycle = e.target.closest('[data-hl-exp-cycle]');
    if (expCycle) {
      const [id, day, cur] = expCycle.dataset.hlExpCycle.split(':');
      const next = cur === 'empty' ? true : cur === 'yes' ? false : null;
      await hstore.checkInExperiment(id, day, next);
      return paint();
    }

    const expDone = e.target.closest('[data-hl-exp-done]');
    if (expDone) {
      await hstore.setExperimentStatus(expDone.dataset.hlExpDone, 'completed');
      toast('Experiment slutfört & sparat! 🧪');
      return paint();
    }

    const expDel = e.target.closest('[data-hl-exp-del]');
    if (expDel) {
      if (!confirm('Ta bort detta 2-veckorsexperiment?')) return;
      await hstore.deleteExperiment(expDel.dataset.hlExpDel);
      toast('Experiment borttaget');
      return paint();
    }

    const planBtn = e.target.closest('[data-hl-plan-meal]');
    if (planBtn) {
      const [p, i] = planBtn.dataset.hlPlanMeal.split(':');
      const meal = mealAt(p, Number(i));
      if (meal) { ui.modal = { kind: 'planMeal', meal }; paint(); }
      return;
    }

    const pickDay = e.target.closest('[data-hl-pick-meal-day]');
    if (pickDay && ui.modal?.kind === 'planMeal') {
      const day = pickDay.dataset.hlPickMealDay;
      const meal = ui.modal.meal;
      try {
        if (onPlanMeal) await onPlanMeal(day, meal);
        celebrate?.(pickDay);
        toast(`Lade till ”${meal.title}” på Matsedel (${fmtShortDay(day)}) ✓`);
        ui.modal = meal.ingredients?.length ? { kind: 'askShop', meal, day } : null;
        paint();
      } catch (err) { toast(err?.message || 'Kunde inte uppdatera Matsedel', true); }
      return;
    }

    if (e.target.closest('[data-hl-confirm-shop]') && ui.modal?.kind === 'askShop') {
      const meal = ui.modal.meal;
      if (meal?.ingredients?.length && onAddShoppingItems) {
        const added = await onAddShoppingItems(meal.ingredients, `Hälsa · ${meal.title}`);
        toast(added ? `${added} ${added === 1 ? 'vara' : 'varor'} lades i Inköp ✓` : 'Alla ingredienser finns redan i Inköp');
      }
      ui.modal = null;
      return paint();
    }

    const shopMeal = e.target.closest('[data-hl-shop-meal]');
    if (shopMeal) {
      const [p, i] = shopMeal.dataset.hlShopMeal.split(':');
      const meal = mealAt(p, Number(i));
      if (meal?.ingredients?.length && onAddShoppingItems) {
        const added = await onAddShoppingItems(meal.ingredients, `Hälsa · ${meal.title}`);
        celebrate?.(shopMeal);
        toast(added ? `${added} ${added === 1 ? 'vara' : 'varor'} lades i Inköp ✓` : 'Alla ingredienser finns redan i Inköp');
      }
      return;
    }

    const aiBtn = e.target.closest('[data-hl-ai-refresh]');
    if (aiBtn) {
      const p = aiBtn.dataset.hlAiRefresh;
      const token = await appStore.getAccessToken?.();
      if (!token) {
        ui.aiUnconfigured = true;
        toast('Live Gemini AI kräver inloggad session + GEMINI_API_KEY på Workern');
        return paint();
      }
      ui.aiBusy = true; ui.aiUnconfigured = false; paint();
      try {
        const state = hstore.getState();
        const rows = state.daily.filter(r => r.person === p);
        const sum = summarizePerson(rows, state.profiles[p], 14);
        const recovery = detectRecoverySignal(rows, state.profiles[p], sum.today);
        const exp = (state.experiments || []).find(x => x.person === p && x.status === 'active');
        const expEval = exp ? evaluateExperiment(exp, rows, sum.today) : null;
        const res = await fetch('/api/health/coach', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            recoveryLevel: recovery.level,
            signals: recovery.signals,
            stepsAvg7: sum.stepsAvg7,
            stepsGoal: sum.goals.steps_goal,
            sleepAvg7Min: sum.sleepAvg7,
            hrAvg7: sum.hrAvg7,
            weightGoalKg: sum.goals.weight_goal_kg,
            activeExperiment: exp ? { title: exp.title, day: expEval?.dayNumber, sleepDeltaMin: expEval?.sleepDelta, hrDelta: expEval?.hrDelta } : null,
            existingRecipes: (getRecipes?.() || []).map(r => r.title).slice(0, 20),
          }),
        });
        const j = await res.json().catch(() => ({}));
        if (j.status === 'unconfigured') {
          ui.aiUnconfigured = true;
          toast('Använder inbyggda smarta förslag (lägg till GEMINI_API_KEY för live AI)');
        } else if (res.ok && j.status === 'ok') {
          ui.aiCoach[p] = { coachNote: j.coachNote, meals: j.meals };
          celebrate?.(aiBtn);
          toast('Nya AI-middagsförslag klara! ✨');
        } else {
          toast(j.error || 'Kunde inte nå AI-coachen just nu', true);
        }
      } catch {
        toast('AI-coachen är ej nåbar offline — visar inbyggda förslag');
      } finally {
        ui.aiBusy = false; paint();
      }
      return;
    }

    const ctab = e.target.closest('[data-hl-ctab]');
    if (ctab && ui.modal?.kind === 'connect') { ui.modal.tab = ctab.dataset.hlCtab; return paint(); }

    const cper = e.target.closest('[data-hl-cperson]');
    if (cper && ui.modal?.kind === 'connect') { ui.modal.person = cper.dataset.hlCperson; return paint(); }

    const rot = e.target.closest('[data-hl-rotate]');
    if (rot) {
      const p = rot.dataset.hlRotate;
      try {
        ui.freshTokens[p] = await hstore.rotateWebhookToken(p);
        toast(`Skapade ny synklänk för ${PEOPLE[p].label} ✓`);
        paint();
      } catch (err) { toast(err?.message || 'Kunde inte skapa synklänk', true); }
      return;
    }

    const rev = e.target.closest('[data-hl-revoke]');
    if (rev) {
      const p = rev.dataset.hlRevoke;
      if (!confirm(`Spärra ${PEOPLE[p].label}s Android-synklänk? Mobilen slutar synka tills en ny länk klistras in.`)) return;
      try {
        await hstore.revokeWebhookToken(p);
        delete ui.freshTokens[p];
        toast('Synklänken spärrades');
        paint();
      } catch (err) { toast(err?.message || 'Kunde inte spärra länken', true); }
      return;
    }

    const cpy = e.target.closest('[data-hl-copy]');
    if (cpy) {
      try { await navigator.clipboard.writeText(cpy.dataset.hlCopy); toast('Webhook-URL kopierad ✓'); }
      catch { toast('Markera och kopiera länken ur rutan'); }
      return;
    }

    const testBtn = e.target.closest('[data-hl-test-webhook]');
    if (testBtn) {
      const p = testBtn.dataset.hlTestWebhook;
      const tok = ui.freshTokens[p];
      if (!tok) return;
      ui.testing = true; paint();
      try {
        const res = await fetch('/api/health/ingest?token=' + encodeURIComponent(tok), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ test: true, source: 'test_ping' }),
        });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
        await hstore.load(true);
        celebrate?.(testBtn);
        toast(`Webhook verifierad för ${PEOPLE[p].label}! ✓`);
      } catch (err) {
        toast(`Testanrop misslyckades: ${err?.message || 'nätverksfel'}`, true);
      } finally {
        ui.testing = false; paint();
      }
      return;
    }

    const delDay = e.target.closest('[data-hl-del-day]');
    if (delDay) {
      const [p, d] = delDay.dataset.hlDelDay.split(':');
      if (!confirm(`Ta bort ${PEOPLE[p].label}s hälsorad för ${d}?`)) return;
      await hstore.deleteDay(p, d);
      ui.modal = null;
      toast('Dagen togs bort');
      return paint();
    }

    if (e.target.matches('[data-hl-modal-bg]')) { ui.modal = null; return paint(); }
    const act = e.target.closest('[data-hl-act]')?.dataset.hlAct;
    if (act === 'closeModal') { ui.modal = null; return paint(); }
  });

  host.addEventListener('submit', async e => {
    const form = e.target.closest('[data-hl-form]');
    if (!form) return;
    e.preventDefault();
    const kind = form.dataset.hlForm;
    const fd = new FormData(form);

    if (kind === 'startExperiment') {
      const person = form.dataset.person || 'niklas';
      try {
        await hstore.startExperiment(person, {
          title: fd.get('title'),
          hypothesis: fd.get('hypothesis'),
          start_date: fd.get('start_date'),
          duration_days: fd.get('duration_days'),
        });
        celebrate?.(form.querySelector('button[type="submit"]'));
        ui.modal = null;
        toast('Startade ditt 2-veckorsexperiment! 🧪');
        paint();
      } catch (err) { toast(err?.message || 'Kunde inte starta experiment', true); }
      return;
    }

    if (kind === 'logDay') {
      const person = String(fd.get('person') || 'niklas');
      const day = String(fd.get('day') || stockholmToday());
      const sh = String(fd.get('sleep_h') || '').trim();
      const sm = String(fd.get('sleep_m') || '').trim();
      const sleepMin = (sh !== '' || sm !== '') ? (Number(sh || 0) * 60 + Number(sm || 0)) : null;
      try {
        await hstore.upsertDay(person, {
          day,
          steps: fd.get('steps'),
          sleep_min: sleepMin,
          resting_hr: fd.get('resting_hr'),
          weight_kg: fd.get('weight_kg'),
          note: fd.get('note'),
          source: 'manual',
        });
        celebrate?.(form.querySelector('button[type="submit"]'));
        ui.modal = null;
        if (ui.who !== 'together') ui.who = person;
        toast(`Sparade ${PEOPLE[person].label}s dagspuls ✓`);
        paint();
      } catch (err) { toast(err?.message || 'Kunde inte spara', true); }
      return;
    }

    if (kind === 'saveGoals') {
      const person = ui.modal?.person || 'niklas';
      const sleepMin = Number(fd.get('sleep_h') || 7) * 60 + Number(fd.get('sleep_m') || 30);
      try {
        await hstore.saveGoals(person, {
          steps_goal: fd.get('steps_goal'),
          sleep_goal_min: sleepMin,
          weight_goal_kg: fd.get('weight_goal_kg'),
        });
        toast(`Dagsmål uppdaterade för ${PEOPLE[person].label} ✓`);
        ui.modal = null;
        paint();
      } catch (err) { toast(err?.message || 'Kunde inte spara mål', true); }
      return;
    }

    if (kind === 'importFile') {
      const person = ui.modal?.person || 'niklas';
      const file = fd.get('file');
      if (!file || !file.size) return;
      try {
        const text = await file.text();
        let rows = [];
        if (/\.json$/i.test(file.name) || text.trim().startsWith('{') || text.trim().startsWith('[')) {
          rows = parseHealthPayload(JSON.parse(text));
        } else {
          rows = parseHealthCsv(text);
        }
        if (!rows.length) return toast('Hittade inga giltiga datum eller hälsovärden i filen', true);
        const n = await hstore.importRows(person, rows, 'import');
        celebrate?.(form.querySelector('button[type="submit"]'));
        ui.modal = null;
        if (ui.who !== 'together') ui.who = person;
        toast(`Importerade ${n} ${n === 1 ? 'dag' : 'dagar'} för ${PEOPLE[person].label} ✓`);
        paint();
      } catch (err) { toast(`Importen misslyckades: ${err?.message || 'ogiltig fil'}`, true); }
    }
  });

  return { open };
}
