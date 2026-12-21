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
  if (!s || s === 'manual') return '✏️ Manual';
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
      : sum.latestSleep.sleep_min >= sum.goals.sleep_goal_min ? '<span class="hl-chip good">Well rested</span>'
        : sum.latestSleep.sleep_min >= sum.goals.sleep_goal_min - 45 ? '<span class="hl-chip">On track</span>'
          : '<span class="hl-chip warn">Short night</span>';

    const hrBadge = sum.hrDelta == null ? ''
      : sum.hrDelta <= -2 ? `<span class="hl-chip good">${sum.hrDelta} bpm vs 30d</span>`
        : sum.hrDelta >= 4 ? `<span class="hl-chip warn">+${sum.hrDelta} bpm vs 30d</span>`
          : `<span class="hl-chip">${sum.hrDelta >= 0 ? '+' : ''}${sum.hrDelta} bpm vs 30d</span>`;

    const wtBadge = sum.weightDelta == null ? ''
      : `<span class="hl-chip">${sum.weightDelta > 0 ? '+' : ''}${sum.weightDelta.toFixed(1)} kg (${ui.range}d)</span>`;

    const syncConnected = !!profile?.token_hint;
    const syncText = profile?.last_sync_at
      ? `Android synced · ${relTimeAgo(profile.last_sync_at)}`
      : syncConnected
        ? `Webhook ready (…${profile.token_hint}) · awaiting first sync`
        : 'Connect Android Health Connect ↗';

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
      <div><h2>${esc(meta.label)}’s Daily Pulse</h2></div>
      <button type="button" class="hl-sync-pill ${profile?.last_sync_at ? 'ok' : ''}" data-hl-open-connect="${personKey}">
        <span>${profile?.last_sync_at ? '●' : '○'}</span>
        <span>${esc(syncText)}</span>
      </button>
    </div>

    <section class="hl-recovery ${recovery.level}" aria-label="Recovery and burnout signal">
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
            <div class="hl-kpi-lbl" style="color:var(--hl-steps)">👟 Steps today</div>
            <div class="hl-kpi-val">${fmtSteps(sum.todaySteps)}</div>
          </div>
          ${progressRingSvg(effectiveStepsPct, meta.accent, 64)}
        </div>
        <div class="hl-kpi-sub">
          ${recovery.softenGoalFactor < 1
            ? `Recovery pace ${fmtSteps(effectiveStepGoal)} (normal ${fmtSteps(sum.goals.steps_goal)})`
            : `Goal ${fmtSteps(sum.goals.steps_goal)} · 7d avg <strong>${fmtSteps(sum.stepsAvg7)}</strong>`}
          ${sum.streak >= 2 ? `<div style="margin-top:6px"><span class="hl-chip good">🔥 ${sum.streak}-day goal streak</span></div>` : ''}
        </div>
      </article>

      <article class="hl-kpi">
        <div class="hl-kpi-top">
          <div>
            <div class="hl-kpi-lbl" style="color:var(--hl-sleep)">🌙 Sleep</div>
            <div class="hl-kpi-val">${fmtSleep(sum.latestSleep?.sleep_min)}</div>
          </div>
          ${sleepQuality}
        </div>
        <div class="hl-bar-track"><div class="hl-bar-fill" style="width:${sleepPct}%;background:var(--hl-sleep)"></div></div>
        <div class="hl-kpi-sub">
          Goal ${fmtSleep(sum.goals.sleep_goal_min)} · 7d avg <strong>${fmtSleep(sum.sleepAvg7)}</strong>
          ${sum.latestSleep && sum.latestSleep.day !== sum.today ? ` · ${fmtShortDay(sum.latestSleep.day)}` : ''}
        </div>
      </article>

      <article class="hl-kpi">
        <div class="hl-kpi-top">
          <div>
            <div class="hl-kpi-lbl" style="color:var(--hl-hr)">❤️ Resting HR</div>
            <div class="hl-kpi-val">${sum.latestHr?.resting_hr != null ? `${sum.latestHr.resting_hr} <span style="font-size:15px;font-weight:650;color:var(--mut)">bpm</span>` : '—'}</div>
          </div>
          ${hrBadge}
        </div>
        <div class="hl-kpi-sub">
          7d avg <strong>${sum.hrAvg7 != null ? `${sum.hrAvg7} bpm` : '—'}</strong>
          ${sum.latestHr && sum.latestHr.day !== sum.today ? ` · ${fmtShortDay(sum.latestHr.day)}` : ''}
        </div>
      </article>

      <article class="hl-kpi">
        <div class="hl-kpi-top">
          <div>
            <div class="hl-kpi-lbl" style="color:var(--hl-weight)">⚖️ Weight</div>
            <div class="hl-kpi-val">${sum.latestWeight?.weight_kg != null ? `${Number(sum.latestWeight.weight_kg).toFixed(1)} <span style="font-size:15px;font-weight:650;color:var(--mut)">kg</span>` : '—'}</div>
          </div>
          ${wtBadge}
        </div>
        <div class="hl-kpi-sub">
          ${sum.goals.weight_goal_kg != null ? `Goal <strong>${Number(sum.goals.weight_goal_kg).toFixed(1)} kg</strong>` : 'No target set'}
          ${sum.latestWeight ? ` · ${fmtShortDay(sum.latestWeight.day)}` : ''}
        </div>
      </article>
    </section>

    <section class="hl-card">
      <div class="hl-card-h">
        <div>
          <h3>🧪 2-Week Habit Experiments</h3>
          <div class="hl-kpi-sub">Test one small habit for 14 days and compare your real sleep &amp; resting HR on Yes vs No days</div>
        </div>
        <button type="button" class="hl-btn sm hl-pri" data-hl-open-exp="${personKey}">+ New 14-day test</button>
      </div>

      ${activeExp && activeEval ? `<div class="hl-exp-card">
        <div class="hl-exp-top">
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <span class="hl-chip good">Day ${activeEval.dayNumber} of ${activeEval.duration}</span>
              <strong style="font-size:16px">${esc(activeExp.title)}</strong>
            </div>
            ${activeExp.hypothesis ? `<div class="hl-kpi-sub" style="margin-top:3px">${esc(activeExp.hypothesis)}</div>` : ''}
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="hl-btn sm ${activeEval.todayChecked === 'yes' ? 'hl-pri' : ''}" data-hl-exp-check="${esc(activeExp.id)}:${sum.today}:yes">✓ Yes today</button>
            <button type="button" class="hl-btn sm ${activeEval.todayChecked === 'no' ? 'hl-dng' : ''}" data-hl-exp-check="${esc(activeExp.id)}:${sum.today}:no">✕ No today</button>
            ${activeEval.isFinished ? `<button type="button" class="hl-btn sm" data-hl-exp-done="${esc(activeExp.id)}">Finish</button>` : ''}
            <button type="button" class="hl-btn sm hl-dng" data-hl-exp-del="${esc(activeExp.id)}" aria-label="Delete experiment">✕</button>
          </div>
        </div>

        <div class="hl-exp-dots" role="group" aria-label="14-day check-ins (click any past day to toggle)">
          ${activeEval.days.map(d => `<button type="button" class="hl-exp-dot ${d.state} ${d.day === sum.today ? 'today' : ''}"
            ${d.state === 'future' ? 'disabled' : `data-hl-exp-cycle="${esc(activeExp.id)}:${d.day}:${d.state}"`}
            title="${esc(fmtShortDay(d.day))} (${d.state})">${d.state === 'yes' ? '✓' : d.state === 'no' ? '✕' : d.index}</button>`).join('')}
        </div>

        <div class="hl-exp-impact">
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
            <span class="hl-chip ${activeEval.verdictTone === 'good' ? 'good' : ''}">${esc(activeEval.verdict)}</span>
            <span class="hl-kpi-sub">${activeEval.yesCount} Yes · ${activeEval.noCount} No</span>
          </div>
          <div style="display:flex;gap:7px;flex-wrap:wrap">
            ${activeEval.sleepDelta != null ? `<span class="hl-chip ${activeEval.sleepDelta >= 10 ? 'good' : ''}">🌙 ${activeEval.sleepDelta >= 0 ? '+' : ''}${activeEval.sleepDelta} min sleep</span>` : ''}
            ${activeEval.hrDelta != null ? `<span class="hl-chip ${activeEval.hrDelta <= -1 ? 'good' : ''}">❤️ ${activeEval.hrDelta > 0 ? '+' : ''}${activeEval.hrDelta} bpm HR</span>` : ''}
            ${activeEval.stepsDelta != null ? `<span class="hl-chip ${activeEval.stepsDelta >= 500 ? 'good' : ''}">👟 ${activeEval.stepsDelta >= 0 ? '+' : ''}${fmtSteps(activeEval.stepsDelta)} steps</span>` : ''}
          </div>
        </div>
      </div>` : `<div class="hl-chart-empty">
        No active 2-week experiment for ${esc(meta.label)} yet. Pick a habit like <strong>“No caffeine after 14:00”</strong> and let your data prove if it actually helps!
      </div>`}

      ${pastExps.length ? `<div style="margin-top:12px;display:flex;flex-wrap:wrap;gap:8px">
        ${pastExps.map(pe => {
          const ev = evaluateExperiment(pe, rows, sum.today);
          return `<span class="hl-chip">${esc(pe.title)} · ${ev.sleepDelta != null ? `${ev.sleepDelta >= 0 ? '+' : ''}${ev.sleepDelta}m sleep` : `${ev.yesCount}/${ev.duration} days`}</span>`;
        }).join('')}
      </div>` : ''}
    </section>

    <section class="hl-card">
      <div class="hl-card-h">
        <div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <h3>🍽️ Health-Aware Matsedel</h3>
            <span class="hl-chip good">${esc(mealRec.modeTitle)}</span>
            ${mealRec.fromAi ? '<span class="hl-chip">✨ Gemini AI</span>' : ''}
          </div>
          <div class="hl-kpi-sub" style="margin-top:3px">${esc(mealRec.modeReason)}</div>
        </div>
        <button type="button" class="hl-btn sm" data-hl-ai-refresh="${personKey}" ${ui.aiBusy ? 'disabled' : ''}>${ui.aiBusy ? 'Thinking…' : '✨ Fresh AI ideas'}</button>
      </div>
      ${ui.aiUnconfigured ? `<div class="hl-kpi-sub" style="margin-bottom:10px;padding:8px 12px;border-radius:11px;background:var(--hl-soft)">Using built-in smart Nordic meal matching (works offline!). To unlock live Gemini AI Chef ideas too, add a <code>GEMINI_API_KEY</code> secret to your Cloudflare Worker <code>familjeskarm</code>.</div>` : ''}
      <div class="hl-meals">
        ${mealRec.meals.map((meal, idx) => `<article class="hl-meal">
          <div style="display:flex;gap:5px;flex-wrap:wrap">${(meal.tags || []).map(tg => `<span class="hl-chip ${meal.fromLibrary ? 'good' : ''}">${esc(tg)}</span>`).join('')}</div>
          <h4>${esc(meal.title)}</h4>
          <div class="hl-kpi-sub">${esc(meal.why)}</div>
          <div class="hl-meal-acts">
            <button type="button" class="hl-btn sm hl-pri" data-hl-plan-meal="${personKey}:${idx}">+ Add to Matsedel</button>
            ${meal.ingredients?.length ? `<button type="button" class="hl-btn sm" data-hl-shop-meal="${personKey}:${idx}">🛒 + Ingredients</button>` : ''}
          </div>
        </article>`).join('')}
      </div>
    </section>

    <section class="hl-grid2">
      <article class="hl-card">
        <div class="hl-card-h">
          <div><h3>Steps</h3><div class="hl-kpi-sub">Dashed line = ${fmtSteps(sum.goals.steps_goal)} goal</div></div>
          <span class="hl-chip">${ui.range}d</span>
        </div>
        ${barChartSvg(sum.series, 'steps', { color: meta.accent, goal: sum.goals.steps_goal, fmt: v => `${fmtSteps(v)} steps` })}
      </article>

      <article class="hl-card">
        <div class="hl-card-h">
          <div><h3>Sleep duration</h3><div class="hl-kpi-sub">Dashed line = ${fmtSleep(sum.goals.sleep_goal_min)} goal</div></div>
          <span class="hl-chip">${ui.range}d</span>
        </div>
        ${barChartSvg(sum.series, 'sleep_min', { color: '#8b5cf6', goal: sum.goals.sleep_goal_min, fmt: fmtSleep })}
      </article>

      <article class="hl-card">
        <div class="hl-card-h">
          <div><h3>Resting heart rate</h3><div class="hl-kpi-sub">Lower trend generally signals good recovery</div></div>
          <span class="hl-chip">${sum.hrAvg7 != null ? `7d avg ${sum.hrAvg7} bpm` : `${ui.range}d`}</span>
        </div>
        ${lineChartSvg(sum.series, 'resting_hr', { color: '#f43f5e', fmt: v => `${v} bpm`, uid: `hr-${personKey}` })}
      </article>

      <article class="hl-card">
        <div class="hl-card-h">
          <div><h3>Weight trend</h3><div class="hl-kpi-sub">${sum.goals.weight_goal_kg != null ? `Dashed line = ${Number(sum.goals.weight_goal_kg).toFixed(1)} kg target` : 'Log a few days to see your gentle trend'}</div></div>
          <span class="hl-chip">${ui.range}d</span>
        </div>
        ${lineChartSvg(sum.series, 'weight_kg', { color: '#0ea5e9', goal: sum.goals.weight_goal_kg, fmt: fmtWeight, uid: `wt-${personKey}` })}
      </article>
    </section>

    <section class="hl-card">
      <div class="hl-card-h">
        <div><h3>Recent days</h3><div class="hl-kpi-sub">Newest first — tap any day to edit or fill in a missing metric</div></div>
        <button type="button" class="hl-btn sm" data-hl-log="${personKey}:${sum.today}">+ Log day</button>
      </div>
      ${recent.length ? `<div class="hl-table-wrap"><table class="hl-table">
        <thead><tr><th>Day</th><th>Steps</th><th>Sleep</th><th>Resting HR</th><th>Weight</th><th>Source</th><th></th></tr></thead>
        <tbody>
          ${recent.map(r => `<tr>
            <td><strong>${esc(fmtShortDay(r.day))}</strong>${r.note ? `<div class="hl-kpi-sub">${esc(r.note)}</div>` : ''}</td>
            <td>${fmtSteps(r.steps)}</td>
            <td>${fmtSleep(r.sleep_min)}</td>
            <td>${r.resting_hr != null ? `${r.resting_hr} bpm` : '—'}</td>
            <td>${fmtWeight(r.weight_kg)}</td>
            <td><span class="hl-chip">${esc(srcBadge(r.source))}</span></td>
            <td style="text-align:right"><button type="button" class="hl-btn sm" data-hl-log="${personKey}:${esc(r.day)}">Edit</button></td>
          </tr>`).join('')}
        </tbody>
      </table></div>` : `<div class="hl-chart-empty">No entries for ${esc(meta.label)} yet. Click <strong>+ Log today</strong> or <strong>📱 Connect Android</strong> above to start syncing!</div>`}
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
            <button type="button" class="hl-btn sm" data-hl-who="${key}">Open trends ↗</button>
            <button type="button" class="hl-btn sm hl-pri" data-hl-log="${key}:${sum.today}">+ Log</button>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:16px">
          ${progressRingSvg(sum.stepsPct, m.accent, 74)}
          <div>
            <div class="hl-kpi-lbl">Steps today</div>
            <div style="font-size:28px;font-weight:850;letter-spacing:-.025em;font-variant-numeric:tabular-nums">${fmtSteps(sum.todaySteps)}</div>
            <div class="hl-kpi-sub">Goal ${fmtSteps(sum.goals.steps_goal)} · 7d avg ${fmtSteps(sum.stepsAvg7)}</div>
          </div>
        </div>
        <div class="hl-mini-grid">
          <div class="hl-mini"><small>🌙 Sleep</small><b>${fmtSleep(sum.latestSleep?.sleep_min)}</b><span class="hl-kpi-sub">7d avg ${fmtSleep(sum.sleepAvg7)}</span></div>
          <div class="hl-mini"><small>❤️ Resting HR</small><b>${sum.latestHr?.resting_hr != null ? `${sum.latestHr.resting_hr} bpm` : '—'}</b><span class="hl-kpi-sub">7d avg ${sum.hrAvg7 != null ? `${sum.hrAvg7} bpm` : '—'}</span></div>
          <div class="hl-mini"><small>⚖️ Weight</small><b>${fmtWeight(sum.latestWeight?.weight_kg)}</b><span class="hl-kpi-sub">${sum.weightDelta != null ? `${sum.weightDelta > 0 ? '+' : ''}${sum.weightDelta} kg (${ui.range}d)` : 'Latest'}</span></div>
          <div class="hl-mini"><small>🧪 Active test</small><b style="font-size:13.5px;margin-top:6px;line-height:1.25">${exp ? esc(exp.title) : 'None yet'}</b><span class="hl-kpi-sub">${prof?.last_sync_at ? `Synced ${relTimeAgo(prof.last_sync_at)}` : 'Ready to sync'}</span></div>
        </div>
      </article>`;
    };

    return `<section class="hl-together-hero">
      <div>
        <div class="hl-kpi-lbl" style="color:var(--hl-accent)">HOUSEHOLD PULSE · LAST 7 DAYS</div>
        <h2 style="margin:4px 0 4px;font-size:clamp(24px,3vw,32px);font-weight:850;letter-spacing:-.025em">${fmtSteps(combinedWeek)} steps together</h2>
        <div class="hl-kpi-sub">Roughly <strong>${approxKm} km</strong> walked by Hubby &amp; Wifey over the past 7 days.</div>
      </div>
      <button type="button" class="hl-btn hl-pri" data-hl-open-connect="niklas">📱 Connect Android Phones</button>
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
        <div class="hl-modal" role="dialog" aria-modal="true" aria-label="Start a 2-week habit experiment">
          <div class="hl-card-h">
            <div><h3>Start a 2-Week Experiment — ${esc(PEOPLE[person].label)}</h3><div class="hl-kpi-sub">Pick a proven preset or write your own 14-day self-test</div></div>
            <button type="button" class="hl-btn sm" data-hl-act="closeModal">Cancel</button>
          </div>
          <div class="hl-presets" style="margin-bottom:14px">
            ${EXPERIMENT_PRESETS.map((pr, i) => `<button type="button" class="hl-preset" data-hl-preset="${i}">${esc(pr.title)}</button>`).join('')}
          </div>
          <form data-hl-form="startExperiment" data-person="${person}" style="display:flex;flex-direction:column;gap:12px">
            <div class="hl-fld"><label>Habit to test</label><input class="hl-in" name="title" placeholder="e.g. No caffeine after 14:00" maxlength="120" required></div>
            <div class="hl-fld"><label>What do you hope improves? (optional)</label><input class="hl-in" name="hypothesis" placeholder="Better sleep & lower resting HR overnight" maxlength="180"></div>
            <div class="hl-form-grid">
              <div class="hl-fld"><label>Start date</label><input class="hl-in" type="date" name="start_date" value="${stockholmToday()}" required></div>
              <div class="hl-fld"><label>Length (days)</label><input class="hl-in" type="number" name="duration_days" min="7" max="30" value="14" required></div>
            </div>
            <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:6px">
              <button type="button" class="hl-btn" data-hl-act="closeModal">Cancel</button>
              <button type="submit" class="hl-btn hl-pri">Start 14-day experiment 🧪</button>
            </div>
          </form>
        </div>
      </div>`;
    }

    if (m.kind === 'askShop') {
      const meal = m.meal;
      return `<div class="hl-modal-bg" data-hl-modal-bg>
        <div class="hl-modal" role="dialog" aria-modal="true" aria-label="Add ingredients to Inköp">
          <div class="hl-card-h">
            <div><h3>🛒 Add ingredients to Inköp?</h3><div class="hl-kpi-sub">${esc(meal.title)} is now on Matsedel (${esc(fmtShortDay(m.day))}).</div></div>
            <button type="button" class="hl-btn sm" data-hl-act="closeModal">Skip</button>
          </div>
          <div class="hl-kpi-sub" style="margin-bottom:14px">Would you also like to add its ${meal.ingredients.length} ingredients to your shopping list?</div>
          <div style="padding:10px 14px;border-radius:13px;background:var(--bg);border:1px solid var(--line);font-size:13px;margin-bottom:16px">${esc(meal.ingredients.join(' · '))}</div>
          <div style="display:flex;justify-content:flex-end;gap:8px">
            <button type="button" class="hl-btn" data-hl-act="closeModal">No, Matsedel only</button>
            <button type="button" class="hl-btn hl-pri" data-hl-confirm-shop>🛒 Yes, add to Inköp</button>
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
        <div class="hl-modal" role="dialog" aria-modal="true" aria-label="Add meal to Matsedel">
          <div class="hl-card-h">
            <div><h3>Add to Matsedel</h3><div class="hl-kpi-sub">${esc(meal.title)}</div></div>
            <button type="button" class="hl-btn sm" data-hl-act="closeModal">Cancel</button>
          </div>
          <div class="hl-kpi-sub" style="margin-bottom:12px">Pick which evening to schedule this dinner. ${meal.fromLibrary ? '' : 'It will also be saved in your Recept library!'}</div>
          <div class="hl-day-picks">
            ${days.map(d => {
              const curTitle = planned.has(d) ? recMap.get(planned.get(d)) : '';
              return `<button type="button" class="hl-btn" style="height:auto;padding:10px 12px;border-radius:14px;flex-direction:column;align-items:flex-start;gap:2px" data-hl-pick-meal-day="${d}">
                <strong>${esc(fmtShortDay(d))}</strong>
                <span class="hl-kpi-sub" style="font-size:11px;white-space:normal;text-align:left">${curTitle ? `Replaces: ${esc(curTitle)}` : 'Open evening'}</span>
              </button>`;
            }).join('')}
          </div>
          ${meal.ingredients?.length ? `<div style="margin-top:16px;padding-top:12px;border-top:1px solid var(--line);display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
            <span class="hl-kpi-sub">Ingredients: ${esc(meal.ingredients.join(', '))}</span>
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
        <div class="hl-modal" role="dialog" aria-modal="true" aria-label="Log daily health">
          <div class="hl-card-h">
            <div><h3>Log Daily Pulse — ${esc(PEOPLE[person].label)}</h3><div class="hl-kpi-sub">Fill in whichever metrics you want; empty fields stay blank</div></div>
            <button type="button" class="hl-btn sm" data-hl-act="closeModal">Cancel</button>
          </div>
          <form data-hl-form="logDay" style="display:flex;flex-direction:column;gap:13px">
            <div class="hl-form-grid">
              <div class="hl-fld"><label>Person</label>
                <select class="hl-sel" name="person">
                  <option value="niklas" ${person === 'niklas' ? 'selected' : ''}>Hubby</option>
                  <option value="sambo" ${person === 'sambo' ? 'selected' : ''}>Wifey</option>
                </select>
              </div>
              <div class="hl-fld"><label>Day</label>
                <input class="hl-in" type="date" name="day" value="${esc(day)}" max="${stockholmToday()}" required>
              </div>
            </div>
            <div class="hl-form-grid">
              <div class="hl-fld"><label>👟 Steps</label><input class="hl-in" type="number" name="steps" min="0" max="250000" step="1" placeholder="e.g. 8500" value="${existing?.steps ?? ''}"></div>
              <div class="hl-fld"><label>❤️ Resting HR (bpm)</label><input class="hl-in" type="number" name="resting_hr" min="25" max="220" step="1" placeholder="e.g. 58" value="${existing?.resting_hr ?? ''}"></div>
            </div>
            <div class="hl-form-grid">
              <div class="hl-fld"><label>🌙 Sleep (hours &amp; minutes)</label>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
                  <input class="hl-in" type="number" name="sleep_h" min="0" max="23" placeholder="Hours (e.g. 7)" value="${sleepH}">
                  <input class="hl-in" type="number" name="sleep_m" min="0" max="59" placeholder="Min (e.g. 30)" value="${sleepM}">
                </div>
              </div>
              <div class="hl-fld"><label>⚖️ Weight (kg)</label><input class="hl-in" type="number" name="weight_kg" min="20" max="350" step="0.1" placeholder="e.g. 78.5" value="${existing?.weight_kg ?? ''}"></div>
            </div>
            <div class="hl-fld"><label>Short note (optional)</label><input class="hl-in" name="note" maxlength="140" placeholder="Morning run, late bedtime, feeling great…" value="${esc(existing?.note || '')}"></div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:6px">
              ${existing ? `<button type="button" class="hl-btn sm hl-dng" data-hl-del-day="${person}:${esc(day)}">Delete day</button>` : '<span></span>'}
              <div style="display:flex;gap:8px">
                <button type="button" class="hl-btn" data-hl-act="closeModal">Cancel</button>
                <button type="submit" class="hl-btn hl-pri">Save daily pulse ✓</button>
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
        <div class="hl-modal" role="dialog" aria-modal="true" aria-label="Connect Android Health Connect and Goals">
          <div class="hl-card-h">
            <div><h3>Health Sync &amp; Goals</h3><div class="hl-kpi-sub">Connect Android Health Connect, import Google Takeout, or set daily goals</div></div>
            <button type="button" class="hl-btn sm" data-hl-act="closeModal">Close</button>
          </div>

          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px;margin-bottom:16px">
            <div class="hl-seg">
              <button type="button" class="hl-seg-btn ${tab === 'android' ? 'on' : ''}" data-hl-ctab="android">📱 Android Sync</button>
              <button type="button" class="hl-seg-btn ${tab === 'import' ? 'on' : ''}" data-hl-ctab="import">📄 Import File</button>
              <button type="button" class="hl-seg-btn ${tab === 'goals' ? 'on' : ''}" data-hl-ctab="goals">🎯 Goals</button>
            </div>
            <div class="hl-seg">
              <button type="button" class="hl-seg-btn ${person === 'niklas' ? 'on' : ''}" data-hl-cperson="niklas"><span class="hl-dot" style="background:${PEOPLE.niklas.accent}"></span>Hubby</button>
              <button type="button" class="hl-seg-btn ${person === 'sambo' ? 'on' : ''}" data-hl-cperson="sambo"><span class="hl-dot" style="background:${PEOPLE.sambo.accent}"></span>Wifey</button>
            </div>
          </div>

          ${tab === 'android' ? `
            <div style="display:flex;flex-direction:column;gap:12px">
              <div class="hl-kpi-sub">
                Each person gets a private 256-bit webhook link. Your Android phone pushes Steps, Sleep, Resting HR &amp; Weight from <strong>Health Connect</strong> straight into Familjeskärmen — completely automatic, no Google OAuth review required.
              </div>
              ${fullUrl ? `
                <div style="padding:12px 14px;border-radius:14px;background:color-mix(in srgb,#10b981 10%,var(--bg));border:1px solid color-mix(in srgb,#10b981 35%,var(--line))">
                  <div style="font-size:12px;font-weight:750;color:#059669;margin-bottom:6px">NEW SYNC LINK FOR ${esc(PEOPLE[person].label.toUpperCase())} — COPY IT NOW (ONLY SHOWN ONCE)</div>
                  <div class="hl-codebox">${esc(fullUrl)}</div>
                  <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px">
                    <button type="button" class="hl-btn sm hl-pri" data-hl-copy="${esc(fullUrl)}">Copy webhook URL</button>
                    <button type="button" class="hl-btn sm" data-hl-test-webhook="${person}" ${ui.testing ? 'disabled' : ''}>${ui.testing ? 'Testing…' : 'Send test ping'}</button>
                  </div>
                </div>
              ` : `
                <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding:12px 14px;border-radius:14px;background:var(--bg);border:1px solid var(--line)">
                  <div>
                    <strong>${prof?.token_hint ? `Active sync link (ends in …${esc(prof.token_hint)})` : `No phone linked yet for ${esc(PEOPLE[person].label)}`}</strong>
                    <div class="hl-kpi-sub">${prof?.last_sync_at ? `Last synced ${relTimeAgo(prof.last_sync_at)} (${esc(prof.last_sync_source || 'health_connect')})` : 'Generate a private webhook link to connect your Android phone'}</div>
                  </div>
                  <div style="display:flex;gap:8px">
                    <button type="button" class="hl-btn sm hl-pri" data-hl-rotate="${person}">${prof?.token_hint ? 'Rotate link' : 'Generate sync link'}</button>
                    ${prof?.token_hint ? `<button type="button" class="hl-btn sm hl-dng" data-hl-revoke="${person}">Revoke</button>` : ''}
                  </div>
                </div>
              `}

              <div style="padding:14px 16px;border-radius:14px;background:var(--bg);border:1px solid var(--line)">
                <strong style="font-size:13.5px">4-step Android Health Connect setup</strong>
                <ol class="hl-steps-guide">
                  <li>Open <strong>Settings → Health Connect</strong> on your Android phone and enable sync from <strong>Google Fit</strong>, <strong>Samsung Health</strong>, <strong>Pixel Watch</strong>, or <strong>Fitbit / Garmin</strong>.</li>
                  <li>Install <strong>HC Webhook</strong> (or <strong>Tasker / MacroDroid</strong>) on your phone and grant read permission for <em>Steps, Sleep, Heart Rate, and Weight</em>.</li>
                  <li>Paste your personal webhook URL above (Method: <code>POST</code>, JSON) and set background sync to every 1–3 hours.</li>
                  <li>Tap <strong>Test Webhook</strong> — Familjeskärmen updates in real time!</li>
                </ol>
              </div>
            </div>
          ` : tab === 'import' ? `
            <form data-hl-form="importFile" style="display:flex;flex-direction:column;gap:12px">
              <div class="hl-kpi-sub">
                Import historical data for <strong>${esc(PEOPLE[person].label)}</strong> from <strong>Google Fit Takeout</strong> (<code>Daily activity metrics.csv</code>), Samsung Health CSV, or a Health Connect JSON export. Existing days merge cleanly without losing other fields.
              </div>
              <div class="hl-fld"><label>Choose CSV or JSON file</label>
                <input class="hl-in" type="file" name="file" accept=".csv,.json,text/csv,application/json" style="padding-top:7px" required>
              </div>
              <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:4px">
                <button type="submit" class="hl-btn hl-pri">Import into ${esc(PEOPLE[person].label)}’s history</button>
              </div>
            </form>
          ` : `
            <form data-hl-form="saveGoals" style="display:flex;flex-direction:column;gap:12px">
              <div class="hl-form-grid">
                <div class="hl-fld"><label>👟 Daily steps goal</label><input class="hl-in" type="number" name="steps_goal" min="500" max="100000" step="100" value="${prof?.steps_goal ?? 8000}" required></div>
                <div class="hl-fld"><label>⚖️ Target weight in kg (optional)</label><input class="hl-in" type="number" name="weight_goal_kg" min="30" max="250" step="0.1" placeholder="Optional" value="${prof?.weight_goal_kg ?? ''}"></div>
              </div>
              <div class="hl-form-grid">
                <div class="hl-fld"><label>🌙 Sleep goal — hours</label><input class="hl-in" type="number" name="sleep_h" min="3" max="12" value="${Math.floor((prof?.sleep_goal_min ?? 450) / 60)}" required></div>
                <div class="hl-fld"><label>🌙 Sleep goal — minutes</label><input class="hl-in" type="number" name="sleep_m" min="0" max="59" value="${(prof?.sleep_goal_min ?? 450) % 60}" required></div>
              </div>
              <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:6px">
                <button type="submit" class="hl-btn hl-pri">Save ${esc(PEOPLE[person].label)}’s goals ✓</button>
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
          <div class="hl-seg" role="tablist" aria-label="Household member">
            <button type="button" class="hl-seg-btn ${ui.who === 'niklas' ? 'on' : ''}" data-hl-who="niklas"><span class="hl-dot" style="background:${PEOPLE.niklas.accent}"></span>Hubby</button>
            <button type="button" class="hl-seg-btn ${ui.who === 'sambo' ? 'on' : ''}" data-hl-who="sambo"><span class="hl-dot" style="background:${PEOPLE.sambo.accent}"></span>Wifey</button>
            <button type="button" class="hl-seg-btn ${ui.who === 'together' ? 'on' : ''}" data-hl-who="together">Together</button>
          </div>
          <div class="hl-actions">
            <div class="hl-seg" role="group" aria-label="Time range">
              ${[7, 14, 30, 90].map(d => `<button type="button" class="hl-seg-btn ${ui.range === d ? 'on' : ''}" data-hl-range="${d}">${d}d</button>`).join('')}
            </div>
            <button type="button" class="hl-btn sm" data-hl-open-connect="${activePerson}">📱 Connect Android</button>
            <button type="button" class="hl-btn sm hl-pri" data-hl-log="${activePerson}:${stockholmToday()}">+ Log today</button>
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
      toast(val === 'yes' ? 'Logged Yes for today 🧪' : 'Logged No — comparing both helps!');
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
      toast('Experiment completed & saved! 🧪');
      return paint();
    }

    const expDel = e.target.closest('[data-hl-exp-del]');
    if (expDel) {
      if (!confirm('Remove this 2-week experiment?')) return;
      await hstore.deleteExperiment(expDel.dataset.hlExpDel);
      toast('Experiment removed');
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
        toast(`Added "${meal.title}" to Matsedel (${fmtShortDay(day)}) ✓`);
        ui.modal = meal.ingredients?.length ? { kind: 'askShop', meal, day } : null;
        paint();
      } catch (err) { toast(err?.message || 'Could not update Matsedel', true); }
      return;
    }

    if (e.target.closest('[data-hl-confirm-shop]') && ui.modal?.kind === 'askShop') {
      const meal = ui.modal.meal;
      if (meal?.ingredients?.length && onAddShoppingItems) {
        const added = await onAddShoppingItems(meal.ingredients, `Hälsa · ${meal.title}`);
        toast(added ? `Added ${added} ingredient${added === 1 ? '' : 's'} to Inköp ✓` : 'All ingredients are already on Inköp');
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
        toast(added ? `Added ${added} ingredient${added === 1 ? '' : 's'} to Inköp ✓` : 'All ingredients are already on Inköp');
      }
      return;
    }

    const aiBtn = e.target.closest('[data-hl-ai-refresh]');
    if (aiBtn) {
      const p = aiBtn.dataset.hlAiRefresh;
      const token = await appStore.getAccessToken?.();
      if (!token) {
        ui.aiUnconfigured = true;
        toast('Live Gemini AI needs a signed-in session + GEMINI_API_KEY on the Worker');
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
          toast('Using built-in smart suggestions (add GEMINI_API_KEY to enable live AI)');
        } else if (res.ok && j.status === 'ok') {
          ui.aiCoach[p] = { coachNote: j.coachNote, meals: j.meals };
          celebrate?.(aiBtn);
          toast('Fresh AI dinner ideas ready! ✨');
        } else {
          toast(j.error || 'Could not reach AI coach right now', true);
        }
      } catch {
        toast('AI coach unavailable offline — using built-in smart suggestions');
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
        toast(`Generated new Android sync link for ${PEOPLE[p].label} ✓`);
        paint();
      } catch (err) { toast(err?.message || 'Could not generate sync link', true); }
      return;
    }

    const rev = e.target.closest('[data-hl-revoke]');
    if (rev) {
      const p = rev.dataset.hlRevoke;
      if (!confirm(`Revoke ${PEOPLE[p].label}’s Android sync link? Their phone will stop syncing until you paste a new link.`)) return;
      try {
        await hstore.revokeWebhookToken(p);
        delete ui.freshTokens[p];
        toast('Sync link revoked');
        paint();
      } catch (err) { toast(err?.message || 'Could not revoke link', true); }
      return;
    }

    const cpy = e.target.closest('[data-hl-copy]');
    if (cpy) {
      try { await navigator.clipboard.writeText(cpy.dataset.hlCopy); toast('Webhook URL copied ✓'); }
      catch { toast('Select and copy the URL from the box'); }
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
        toast(`Webhook verified for ${PEOPLE[p].label}! ✓`);
      } catch (err) {
        toast(`Test ping failed: ${err?.message || 'network error'}`, true);
      } finally {
        ui.testing = false; paint();
      }
      return;
    }

    const delDay = e.target.closest('[data-hl-del-day]');
    if (delDay) {
      const [p, d] = delDay.dataset.hlDelDay.split(':');
      if (!confirm(`Delete ${PEOPLE[p].label}’s health entry for ${d}?`)) return;
      await hstore.deleteDay(p, d);
      ui.modal = null;
      toast('Entry removed');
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
        toast('Started your 2-week habit experiment! 🧪');
        paint();
      } catch (err) { toast(err?.message || 'Could not start experiment', true); }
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
        toast(`Saved ${PEOPLE[person].label}’s pulse ✓`);
        paint();
      } catch (err) { toast(err?.message || 'Could not save', true); }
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
        toast(`${PEOPLE[person].label}’s daily goals updated ✓`);
        ui.modal = null;
        paint();
      } catch (err) { toast(err?.message || 'Could not save goals', true); }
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
        if (!rows.length) return toast('No recognizable date + health metrics found in that file', true);
        const n = await hstore.importRows(person, rows, 'import');
        celebrate?.(form.querySelector('button[type="submit"]'));
        ui.modal = null;
        if (ui.who !== 'together') ui.who = person;
        toast(`Imported ${n} day${n === 1 ? '' : 's'} for ${PEOPLE[person].label} ✓`);
        paint();
      } catch (err) { toast(`Import failed: ${err?.message || 'invalid file'}`, true); }
    }
  });

  return { open };
}
