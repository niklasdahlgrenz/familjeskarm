// Pure Health metrics, Android Health Connect / HC Webhook payload normalization,
// Google Fit / Samsung Health CSV import, trend summaries, and crisp inline SVG charts.

export const TZ = 'Europe/Stockholm';

export const PEOPLE = {
  niklas: { key: 'niklas', label: 'Hubby', accent: '#10b981', soft: 'rgba(16, 185, 129, .14)' },
  sambo: { key: 'sambo', label: 'Wifey', accent: '#3b82f6', soft: 'rgba(59, 130, 246, .14)' },
};

export const DEFAULT_GOALS = {
  steps_goal: 8000,
  sleep_goal_min: 450, // 7h 30m
  weight_goal_kg: null,
};

export function stockholmToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
}

export function isoInStockholm(ts) {
  if (!ts) return '';
  if (typeof ts === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(ts.trim())) return ts.trim();
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  return stockholmToday(d);
}

export function addDaysIso(iso, delta) {
  const d = new Date(iso + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

export function dateRange(days, endIso = stockholmToday()) {
  const out = [];
  for (let i = days - 1; i >= 0; i--) out.push(addDaysIso(endIso, -i));
  return out;
}

export function fmtSleep(min) {
  if (min == null || !Number.isFinite(Number(min))) return '—';
  const m = Math.max(0, Math.round(Number(min)));
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h ? `${h}h ${String(r).padStart(2, '0')}m` : `${r}m`;
}

export function fmtSteps(n) {
  if (n == null || !Number.isFinite(Number(n))) return '—';
  return Math.round(Number(n)).toLocaleString('sv-SE');
}

export function fmtWeight(kg) {
  if (kg == null || !Number.isFinite(Number(kg))) return '—';
  return `${Number(kg).toFixed(1)} kg`;
}

export function fmtShortDay(iso) {
  try {
    return new Date(iso + 'T12:00:00Z').toLocaleDateString('sv-SE', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '');
  } catch { return iso; }
}

export function fmtTinyDay(iso) {
  try {
    return new Date(iso + 'T12:00:00Z').toLocaleDateString('sv-SE', { day: 'numeric', month: 'short' }).replace(/\./g, '');
  } catch { return iso.slice(5); }
}

export function relTimeAgo(isoTs) {
  if (!isoTs) return '';
  const diff = Math.max(0, Date.now() - Date.parse(isoTs));
  if (!Number.isFinite(diff)) return '';
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'nyss';
  if (m < 60) return `${m} min sedan`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} tim sedan`;
  return `${Math.floor(h / 24)} d sedan`;
}

// ---------- Crypto helpers for per-person webhook token
export function generateWebhookToken() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return 'fsh_' + [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function sha256Hex(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// ---------- Normalizer for Android Health Connect / HC Webhook / flat JSON payloads
const numOrNull = v => {
  if (v === '' || v == null || typeof v === 'boolean') return null;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

function weightToKg(rec) {
  if (rec == null) return null;
  if (typeof rec === 'number') return rec;
  const kg = numOrNull(rec.weight_kg ?? rec.weightKg ?? rec.inKilograms ?? rec.kilograms);
  if (kg != null) return kg;
  const lbs = numOrNull(rec.weight_lbs ?? rec.inPounds ?? rec.pounds);
  if (lbs != null) return lbs * 0.45359237;
  const g = numOrNull(rec.inGrams ?? rec.grams);
  if (g != null) return g / 1000;
  const val = numOrNull(rec.weight ?? rec.value ?? rec.mass);
  if (val == null) return null;
  const unit = String(rec.unit || '').toLowerCase();
  if (unit.includes('lb') || unit.includes('pound')) return val * 0.45359237;
  if (unit === 'g' || unit.includes('gram')) return val / 1000;
  return val > 400 ? val / 1000 : val; // guard against grams without unit
}

function sleepSessionMinutes(s) {
  const direct = numOrNull(s.duration_minutes ?? s.durationMinutes ?? s.sleep_min ?? s.sleepMin);
  if (direct != null) return direct;
  const hrs = numOrNull(s.sleep_hours ?? s.sleepHours ?? s.hours);
  if (hrs != null) return hrs * 60;
  const st = Date.parse(s.start_time ?? s.startTime ?? '');
  const en = Date.parse(s.end_time ?? s.endTime ?? '');
  if (!Number.isFinite(st) || !Number.isFinite(en) || en <= st) return null;
  if (Array.isArray(s.stages) && s.stages.length) {
    let asleepMs = 0;
    for (const g of s.stages) {
      const stage = String(g.stage ?? g.type ?? '').toUpperCase();
      if (stage === 'AWAKE' || stage === 'AWAKE_IN_BED' || stage === 'OUT_OF_BED' || stage === '1' || stage === '3') continue;
      const gs = Date.parse(g.start_time ?? g.startTime ?? '');
      const ge = Date.parse(g.end_time ?? g.endTime ?? '');
      if (Number.isFinite(gs) && Number.isFinite(ge) && ge > gs) asleepMs += (ge - gs);
    }
    if (asleepMs > 0) return asleepMs / 60000;
  }
  return (en - st) / 60000;
}

export function parseHealthPayload(payload) {
  if (!payload || typeof payload !== 'object') return [];
  const byDay = new Map();
  const bucket = day => {
    if (!day) return null;
    let b = byDay.get(day);
    if (!b) { b = { day, steps: 0, hasSteps: false, sleep: 0, hasSleep: false, rhr: [], hr: [], weight: null, weightTs: -1 }; byDay.set(day, b); }
    return b;
  };

  // Case 1: Flat daily row or array of daily rows ({ day/date, steps, sleep_min/sleep_hours, resting_hr, weight_kg })
  const flatList = Array.isArray(payload)
    ? payload
    : Array.isArray(payload.days) ? payload.days
      : Array.isArray(payload.records) ? payload.records
        : (payload.day || payload.date || payload.steps != null && !Array.isArray(payload.steps) || payload.sleep_min != null || payload.sleep_hours != null || payload.resting_hr != null || payload.weight_kg != null)
          ? [payload] : [];

  for (const r of flatList) {
    if (!r || typeof r !== 'object') continue;
    const day = isoInStockholm(r.day || r.date || r.time || r.timestamp || stockholmToday());
    const b = bucket(day);
    if (!b) continue;
    const st = numOrNull(r.steps ?? r.step_count);
    if (st != null && st >= 0 && st <= 250000) { b.steps = Math.round(st); b.hasSteps = true; }
    const sl = numOrNull(r.sleep_min ?? r.sleepMin) ?? (numOrNull(r.sleep_hours ?? r.sleepHours) != null ? numOrNull(r.sleep_hours ?? r.sleepHours) * 60 : null);
    if (sl != null && sl >= 0 && sl <= 1440) { b.sleep = Math.round(sl); b.hasSleep = true; }
    const hr = numOrNull(r.resting_hr ?? r.restingHr ?? r.resting_heart_rate ?? r.rhr);
    if (hr != null && hr >= 25 && hr <= 220) b.rhr.push(hr);
    const w = weightToKg(r);
    if (w != null && w >= 20 && w <= 350) { b.weight = Number(w.toFixed(2)); b.weightTs = Date.now(); }
  }

  // Case 2: HC Webhook / Health Connect structured envelope ({ steps: [...], sleep: [...], heart_rate: [...], resting_heart_rate: [...], weight: [...] })
  const root = payload.data && typeof payload.data === 'object' && !Array.isArray(payload.data) ? payload.data : payload;

  const stepsArr = Array.isArray(root.steps) ? root.steps : Array.isArray(root.StepsRecord) ? root.StepsRecord : [];
  for (const s of stepsArr) {
    const day = isoInStockholm(s.end_time ?? s.endTime ?? s.start_time ?? s.startTime ?? s.date ?? s.day);
    const cnt = numOrNull(s.count ?? s.steps ?? s.value);
    const b = bucket(day);
    if (b && cnt != null && cnt >= 0) { b.steps += Math.round(cnt); b.hasSteps = true; }
  }

  const sleepArr = Array.isArray(root.sleep) ? root.sleep : Array.isArray(root.sleep_sessions) ? root.sleep_sessions : Array.isArray(root.SleepSessionRecord) ? root.SleepSessionRecord : [];
  for (const s of sleepArr) {
    // Attribute night sleep to the wake-up date (end_time)
    const day = isoInStockholm(s.end_time ?? s.endTime ?? s.date ?? s.day ?? s.start_time ?? s.startTime);
    const mins = sleepSessionMinutes(s);
    const b = bucket(day);
    if (b && mins != null && mins > 0 && mins <= 1440) { b.sleep += Math.round(mins); b.hasSleep = true; }
  }

  const rhrArr = Array.isArray(root.resting_heart_rate) ? root.resting_heart_rate : Array.isArray(root.RestingHeartRateRecord) ? root.RestingHeartRateRecord : [];
  for (const h of rhrArr) {
    const day = isoInStockholm(h.time ?? h.timestamp ?? h.date ?? h.day);
    const bpm = numOrNull(h.beats_per_minute ?? h.beatsPerMinute ?? h.bpm ?? h.value);
    const b = bucket(day);
    if (b && bpm != null && bpm >= 25 && bpm <= 220) b.rhr.push(bpm);
  }

  const hrArr = Array.isArray(root.heart_rate) ? root.heart_rate : Array.isArray(root.HeartRateRecord) ? root.HeartRateRecord : [];
  for (const h of hrArr) {
    if (Array.isArray(h.samples)) {
      for (const sm of h.samples) {
        const day = isoInStockholm(sm.time ?? h.start_time ?? h.startTime);
        const bpm = numOrNull(sm.beats_per_minute ?? sm.beatsPerMinute ?? sm.bpm);
        const b = bucket(day);
        if (b && bpm != null && bpm >= 25 && bpm <= 220) b.hr.push(bpm);
      }
    } else {
      const day = isoInStockholm(h.time ?? h.timestamp ?? h.date ?? h.day);
      const bpm = numOrNull(h.beats_per_minute ?? h.beatsPerMinute ?? h.bpm ?? h.value);
      const b = bucket(day);
      if (b && bpm != null && bpm >= 25 && bpm <= 220) b.hr.push(bpm);
    }
  }

  const weightArr = Array.isArray(root.weight) ? root.weight : Array.isArray(root.WeightRecord) ? root.WeightRecord : [];
  for (const w of weightArr) {
    const ts = Date.parse(w.time ?? w.timestamp ?? w.date ?? '') || 0;
    const day = isoInStockholm(w.time ?? w.timestamp ?? w.date ?? w.day);
    const kg = weightToKg(w);
    const b = bucket(day);
    if (b && kg != null && kg >= 20 && kg <= 350 && ts >= b.weightTs) {
      b.weight = Number(kg.toFixed(2));
      b.weightTs = ts;
    }
  }

  const out = [];
  for (const b of byDay.values()) {
    const row = { day: b.day };
    if (b.hasSteps && b.steps <= 250000) row.steps = Math.round(b.steps);
    if (b.hasSleep && b.sleep <= 1440) row.sleep_min = Math.round(b.sleep);
    if (b.rhr.length) {
      row.resting_hr = Math.round(b.rhr.reduce((a, x) => a + x, 0) / b.rhr.length);
    } else if (b.hr.length) {
      // Approximate resting HR using the 10th percentile of daily heart rate samples
      const sorted = b.hr.slice().sort((a, x) => a - x);
      const idx = Math.floor(sorted.length * 0.1);
      row.resting_hr = Math.round(sorted[idx]);
    }
    if (b.weight != null) row.weight_kg = b.weight;
    if (row.steps != null || row.sleep_min != null || row.resting_hr != null || row.weight_kg != null) out.push(row);
  }
  return out.sort((a, b) => a.day.localeCompare(b.day));
}

// ---------- CSV import (Google Fit Takeout "Daily activity metrics.csv" & generic CSV)
function splitCsvLine(line, sep) {
  const cells = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
    else if (ch === sep && !q) { cells.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

export function parseHealthCsv(text) {
  const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim());
  if (lines.length < 2) return [];
  const sep = (lines[0].match(/;/g) || []).length > (lines[0].match(/,/g) || []).length ? ';' : ',';
  const hdr = splitCsvLine(lines[0], sep).map(h => h.toLowerCase());
  const findCol = pats => hdr.findIndex(h => pats.some(p => p.test(h)));

  const iDay = findCol([/^date$/, /^day$/, /datum/, /start_time/]);
  const iSteps = findCol([/step\s*count/, /^steps$/, /steg/]);
  const iSleepMs = findCol([/sleep.*\(ms\)/, /sleeping duration.*ms/]);
  const iSleepMin = findCol([/sleep.*min/, /sömn.*min/, /^sleep_min$/]);
  const iSleepHr = findCol([/sleep.*hour/, /sleep.*hr/, /^sleep_hours$/]);
  const iHr = findCol([/resting.*heart/, /average heart rate/, /min heart rate/, /^resting_hr$/, /vilopuls/]);
  const iWeight = findCol([/average weight/, /^weight/, /vikt/]);

  if (iDay < 0) return [];
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const c = splitCsvLine(lines[i], sep);
    const day = isoInStockholm(c[iDay]);
    if (!day) continue;
    const row = { day };
    if (iSteps >= 0) { const v = numOrNull(c[iSteps]); if (v != null && v >= 0 && v <= 250000) row.steps = Math.round(v); }
    if (iSleepMin >= 0) { const v = numOrNull(c[iSleepMin]); if (v != null && v > 0 && v <= 1440) row.sleep_min = Math.round(v); }
    else if (iSleepMs >= 0) { const v = numOrNull(c[iSleepMs]); if (v != null && v > 0) row.sleep_min = Math.min(1440, Math.round(v / 60000)); }
    else if (iSleepHr >= 0) { const v = numOrNull(c[iSleepHr]); if (v != null && v > 0 && v <= 24) row.sleep_min = Math.round(v * 60); }
    if (iHr >= 0) { const v = numOrNull(c[iHr]); if (v != null && v >= 25 && v <= 220) row.resting_hr = Math.round(v); }
    if (iWeight >= 0) { const v = numOrNull(c[iWeight]); if (v != null && v >= 20 && v <= 350) row.weight_kg = Number(v.toFixed(2)); }
    if (row.steps != null || row.sleep_min != null || row.resting_hr != null || row.weight_kg != null) rows.push(row);
  }
  return rows.sort((a, b) => a.day.localeCompare(b.day));
}

// ---------- Trend & Pulse Summaries
const avg = arr => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null;

export function summarizePerson(allRows, profile, rangeDays = 14, today = stockholmToday()) {
  const goals = { ...DEFAULT_GOALS, ...(profile || {}) };
  const map = new Map((allRows || []).map(r => [r.day, r]));
  const series = dateRange(rangeDays, today).map(day => ({
    day,
    ...(map.get(day) || {}),
  }));
  const last7 = dateRange(7, today).map(d => map.get(d)).filter(Boolean);
  const todayRow = map.get(today) || null;
  const sortedDesc = [...(allRows || [])].sort((a, b) => b.day.localeCompare(a.day));

  const latestOf = key => sortedDesc.find(r => r[key] != null) || null;
  const latestSleep = todayRow?.sleep_min != null ? todayRow : latestOf('sleep_min');
  const latestHr = todayRow?.resting_hr != null ? todayRow : latestOf('resting_hr');
  const latestWeight = todayRow?.weight_kg != null ? todayRow : latestOf('weight_kg');

  // Step goal streak (counting backwards from today or yesterday if today not finished yet)
  let streak = 0;
  const startOffset = (todayRow?.steps ?? 0) >= goals.steps_goal ? 0 : -1;
  for (let i = startOffset; i >= -60; i--) {
    const r = map.get(addDaysIso(today, i));
    if (r && r.steps != null && r.steps >= goals.steps_goal) streak++;
    else break;
  }

  const stepsAvg7 = avg(last7.map(r => r.steps).filter(v => v != null));
  const sleepAvg7 = avg(last7.map(r => r.sleep_min).filter(v => v != null));
  const hrAvg7 = avg(last7.map(r => r.resting_hr).filter(v => v != null));

  // Weight delta across current range (first vs latest weight in window)
  const weightsInRange = series.filter(r => r.weight_kg != null);
  const weightDelta = weightsInRange.length >= 2
    ? Number((weightsInRange[weightsInRange.length - 1].weight_kg - weightsInRange[0].weight_kg).toFixed(1))
    : null;

  // Resting HR delta (latest vs 30d avg)
  const last30Hr = dateRange(30, today).map(d => map.get(d)?.resting_hr).filter(v => v != null);
  const hrBase = avg(last30Hr);
  const hrDelta = latestHr?.resting_hr != null && hrBase != null && last30Hr.length >= 3
    ? Math.round(latestHr.resting_hr - hrBase)
    : null;

  const weekStepsTotal = last7.reduce((s, r) => s + (r.steps || 0), 0);

  return {
    today,
    goals,
    series,
    todaySteps: todayRow?.steps ?? null,
    stepsPct: todayRow?.steps != null ? Math.min(100, Math.round((todayRow.steps / Math.max(1, goals.steps_goal)) * 100)) : 0,
    stepsAvg7: stepsAvg7 != null ? Math.round(stepsAvg7) : null,
    weekStepsTotal,
    streak,
    latestSleep,
    sleepAvg7: sleepAvg7 != null ? Math.round(sleepAvg7) : null,
    latestHr,
    hrAvg7: hrAvg7 != null ? Math.round(hrAvg7) : null,
    hrDelta,
    latestWeight,
    weightDelta,
  };
}

// ---------- Pure Inline SVG Visualizations (responsive, dark-mode safe, zero dependencies)
export function progressRingSvg(pct, color = '#10b981', size = 68) {
  const r = 26, c = 2 * Math.PI * r;
  const dash = ((Math.max(0, Math.min(100, pct)) / 100) * c).toFixed(1);
  return `<svg class="hl-ring" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true">
    <circle cx="32" cy="32" r="${r}" fill="none" stroke="currentColor" stroke-opacity=".12" stroke-width="6.5"/>
    <circle cx="32" cy="32" r="${r}" fill="none" stroke="${color}" stroke-width="6.5" stroke-linecap="round"
      stroke-dasharray="${dash} ${c.toFixed(1)}" transform="rotate(-90 32 32)"/>
    <text x="32" y="36" text-anchor="middle" font-size="12.5" font-weight="750" fill="currentColor">${Math.round(pct)}%</text>
  </svg>`;
}

export function barChartSvg(series, key, { color, goal = null, fmt = v => String(v) }) {
  const W = 440, H = 152, PL = 10, PR = 10, PT = 14, PB = 26;
  const vals = series.map(d => d[key]).filter(v => v != null);
  if (!vals.length) {
    return `<div class="hl-chart-empty">No readings in this window yet — log a day or connect Android Health Connect.</div>`;
  }
  const maxV = Math.max(...vals, goal || 0) * 1.12 || 1;
  const plotW = W - PL - PR, plotH = H - PT - PB;
  const step = plotW / Math.max(1, series.length);
  const bw = Math.max(4, Math.min(26, step * 0.64));
  const yOf = v => PT + plotH - (v / maxV) * plotH;

  const goalLine = goal != null && goal > 0 ? (() => {
    const gy = yOf(goal).toFixed(1);
    return `<line x1="${PL}" y1="${gy}" x2="${W - PR}" y2="${gy}" stroke="${color}" stroke-opacity=".42" stroke-width="1.2" stroke-dasharray="4 4"/>`;
  })() : '';

  const bars = series.map((d, i) => {
    const v = d[key];
    const x = (PL + i * step + (step - bw) / 2).toFixed(1);
    if (v == null) {
      return `<rect x="${x}" y="${(PT + plotH - 3).toFixed(1)}" width="${bw.toFixed(1)}" height="3" rx="1.5" fill="currentColor" fill-opacity=".1"/>`;
    }
    const y = yOf(v);
    const h = Math.max(4, PT + plotH - y);
    const hit = goal != null && v >= goal;
    return `<rect x="${x}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="${Math.min(6, bw / 2).toFixed(1)}" fill="${color}" fill-opacity="${hit ? '0.95' : '0.58'}"><title>${fmtTinyDay(d.day)}: ${fmt(v)}</title></rect>`;
  }).join('');

  const labelIdx = series.length <= 7
    ? series.map((_, i) => i)
    : [0, Math.floor((series.length - 1) / 3), Math.floor(((series.length - 1) * 2) / 3), series.length - 1];
  const labels = [...new Set(labelIdx)].map(i => {
    const x = (PL + i * step + step / 2).toFixed(1);
    return `<text x="${x}" y="${H - 6}" text-anchor="middle" font-size="10.5" fill="currentColor" fill-opacity=".55">${fmtTinyDay(series[i].day)}</text>`;
  }).join('');

  return `<svg class="hl-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Trend chart">${goalLine}${bars}${labels}</svg>`;
}

export function lineChartSvg(series, key, { color, goal = null, fmt = v => String(v), uid = 'ln' }) {
  const W = 440, H = 152, PL = 12, PR = 12, PT = 18, PB = 26;
  const pts = series.map((d, i) => (d[key] != null ? { i, day: d.day, v: Number(d[key]) } : null)).filter(Boolean);
  if (!pts.length) {
    return `<div class="hl-chart-empty">No readings in this window yet — log a day or connect Android Health Connect.</div>`;
  }
  const vals = pts.map(p => p.v);
  if (goal != null) vals.push(Number(goal));
  const rawMin = Math.min(...vals), rawMax = Math.max(...vals);
  const pad = Math.max(rawMax === rawMin ? 2 : (rawMax - rawMin) * 0.22, 0.5);
  const minV = rawMin - pad, maxV = rawMax + pad;
  const plotW = W - PL - PR, plotH = H - PT - PB;
  const xOf = i => PL + (series.length <= 1 ? plotW / 2 : (i / (series.length - 1)) * plotW);
  const yOf = v => PT + plotH - ((v - minV) / Math.max(0.01, maxV - minV)) * plotH;

  const coords = pts.map(p => ({ ...p, x: xOf(p.i), y: yOf(p.v) }));
  const pathD = coords.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaD = coords.length > 1
    ? `${pathD} L${coords[coords.length - 1].x.toFixed(1)},${(PT + plotH).toFixed(1)} L${coords[0].x.toFixed(1)},${(PT + plotH).toFixed(1)} Z`
    : '';

  const goalLine = goal != null ? (() => {
    const gy = yOf(Number(goal)).toFixed(1);
    return `<line x1="${PL}" y1="${gy}" x2="${W - PR}" y2="${gy}" stroke="${color}" stroke-opacity=".42" stroke-width="1.2" stroke-dasharray="4 4"/>`;
  })() : '';

  const dots = coords.map(p => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${coords.length > 25 ? 2.8 : 4}" fill="${color}" stroke="var(--solid)" stroke-width="1.6"><title>${fmtTinyDay(p.day)}: ${fmt(p.v)}</title></circle>`).join('');

  const labelIdx = [0, Math.floor((series.length - 1) / 2), series.length - 1];
  const labels = [...new Set(labelIdx)].map(i => `<text x="${xOf(i).toFixed(1)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === series.length - 1 ? 'end' : 'middle'}" font-size="10.5" fill="currentColor" fill-opacity=".55">${fmtTinyDay(series[i].day)}</text>`).join('');

  return `<svg class="hl-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Trend line chart">
    <defs><linearGradient id="g-${uid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${color}" stop-opacity=".28"/><stop offset="100%" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
    ${goalLine}
    ${areaD ? `<path d="${areaD}" fill="url(#g-${uid})"/>` : ''}
    ${coords.length > 1 ? `<path d="${pathD}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>` : ''}
    ${dots}
    ${labels}
  </svg>`;
}
