// Native Health (Hälsa) view inside Familjeskärmen:
// Shared household Daily Pulse (Hubby / Wifey / Together), 7d / 30d / 90d trends,
// Steps, Sleep, Resting HR, Weight, quick daily check-in, CSV/JSON import,
// and per-person Android Health Connect webhook setup.
import './health.css';
import {
  PEOPLE, stockholmToday, fmtSleep, fmtSteps, fmtWeight, fmtShortDay,
  relTimeAgo, summarizePerson, progressRingSvg, barChartSvg, lineChartSvg,
  parseHealthPayload, parseHealthCsv,
} from './metrics.js';
import { createHealthStore } from './store.js';

const srcBadge = s => {
  if (!s || s === 'manual') return '✏️ Manual';
  if (s.includes('health_connect') || s.includes('webhook') || s.includes('hc')) return '📱 Health Connect';
  if (s.includes('import') || s.includes('csv')) return '📄 Import';
  return `📱 ${s}`;
};

export function mountHealthView(host, appStore, { toast, icon, esc, celebrate }) {
  const hstore = createHealthStore(appStore);

  const ui = {
    who: 'niklas', // 'niklas' | 'sambo' | 'together'
    range: 14, // 7 | 14 | 30 | 90
    modal: null, // null | { kind: 'log', person, day } | { kind: 'connect', tab: 'android'|'import'|'goals', person }
    freshTokens: {}, // { niklas: 'fsh_...', sambo: 'fsh_...' } — shown once right after generation
    testing: false,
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

  // ---------- Person Pulse View
  function renderPerson(state, personKey) {
    const meta = PEOPLE[personKey];
    const profile = state.profiles[personKey];
    const rows = state.daily.filter(r => r.person === personKey);
    const sum = summarizePerson(rows, profile, ui.range);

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

    const recent = [...rows].sort((a, b) => b.day.localeCompare(a.day)).slice(0, 14);

    return `<div class="hl-head">
      <div>
        <h2>${esc(meta.label)}’s Daily Pulse</h2>
      </div>
      <button type="button" class="hl-sync-pill ${profile?.last_sync_at ? 'ok' : ''}" data-hl-open-connect="${personKey}">
        <span>${profile?.last_sync_at ? '●' : '○'}</span>
        <span>${esc(syncText)}</span>
      </button>
    </div>

    <section class="hl-kpis">
      <article class="hl-kpi">
        <div class="hl-kpi-top">
          <div>
            <div class="hl-kpi-lbl" style="color:var(--hl-steps)">👟 Steps today</div>
            <div class="hl-kpi-val">${fmtSteps(sum.todaySteps)}</div>
          </div>
          ${progressRingSvg(sum.stepsPct, meta.accent, 64)}
        </div>
        <div class="hl-kpi-sub">
          Goal ${fmtSteps(sum.goals.steps_goal)} · 7d avg <strong>${fmtSteps(sum.stepsAvg7)}</strong>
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
        <div><h3>Recent days</h3><div class="hl-kpi-sub">Tap any day to edit or fill in a missing metric</div></div>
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
    const nSum = summarizePerson(state.daily.filter(r => r.person === 'niklas'), state.profiles.niklas, ui.range);
    const sSum = summarizePerson(state.daily.filter(r => r.person === 'sambo'), state.profiles.sambo, ui.range);
    const combinedWeek = nSum.weekStepsTotal + sSum.weekStepsTotal;
    const approxKm = (combinedWeek * 0.00075).toFixed(1);

    const cardFor = (key, sum) => {
      const m = PEOPLE[key];
      const prof = state.profiles[key];
      return `<article class="hl-person-card">
        <div class="hl-card-h" style="margin-bottom:0">
          <div style="display:flex;align-items:center;gap:10px">
            <span class="hl-dot" style="width:12px;height:12px;background:${m.accent}"></span>
            <h3 style="font-size:20px">${esc(m.label)}</h3>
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
          <div class="hl-mini"><small>📱 Phone sync</small><b style="font-size:14.5px;margin-top:7px">${prof?.last_sync_at ? relTimeAgo(prof.last_sync_at) : prof?.token_hint ? 'Ready' : 'Not linked'}</b><span class="hl-kpi-sub"><button type="button" style="background:none;border:0;padding:0;color:var(--hl-accent);font-weight:700;cursor:pointer" data-hl-open-connect="${key}">Configure ↗</button></span></div>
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
      ${cardFor('niklas', nSum)}
      ${cardFor('sambo', sSum)}
    </section>`;
  }

  // ---------- Modals
  function renderModal(state) {
    if (!ui.modal) return '';
    const m = ui.modal;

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
