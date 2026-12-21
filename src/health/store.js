// Unified Supabase + localStorage cache store for Familjeskärmen Health (Hälsa).
// Supports real-time updates when an Android phone pushes new Health Connect payloads.
import {
  DEFAULT_GOALS, stockholmToday, addDaysIso, generateWebhookToken, sha256Hex,
} from './metrics.js';

const CACHE_KEY = 'familjeskarm:health:v1';

function readCache() {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    if (c && Array.isArray(c.experiments)) {
      for (const e of c.experiments) {
        if (e.id === 'demo-exp-1' && e.title === 'No caffeine after 14:00') {
          e.title = 'Inget koffein efter kl 14:00';
          e.hypothesis = 'Bättre sömnlängd och lägre vilopuls under natten';
        }
      }
    }
    if (c && Array.isArray(c.daily)) {
      for (const d of c.daily) if (d.note === 'Morning walk') d.note = 'Morgonpromenad';
    }
    return c;
  } catch { return null; }
}
function writeCache(state) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(state)); } catch {}
}

function emptyState() {
  return {
    profiles: {
      niklas: { person: 'niklas', ...DEFAULT_GOALS, token_hint: '', last_sync_at: null, last_sync_source: '' },
      sambo: { person: 'sambo', ...DEFAULT_GOALS, token_hint: '', last_sync_at: null, last_sync_source: '' },
    },
    daily: [],
    experiments: [],
  };
}

// Friendly starter data used ONLY in offline/local preview mode (never written to live Supabase!)
function demoSeed() {
  const t = stockholmToday();
  const s = emptyState();
  s.profiles.niklas.weight_goal_kg = 78.0;
  s.profiles.sambo.steps_goal = 9000;
  s.profiles.niklas.last_sync_at = new Date(Date.now() - 18 * 60e3).toISOString();
  s.profiles.niklas.last_sync_source = 'health_connect';
  s.profiles.niklas.token_hint = 'demo';

  const nSteps = [6820, 9410, 7540, 10280, 8190, 6120, 11340, 8850, 7210, 9630, 8450, 10910, 7890, 6420];
  const nSleep = [435, 462, 420, 478, 455, 410, 492, 460, 444, 470, 430, 485, 452, 468];
  const nHr = [59, 58, 60, 57, 58, 61, 56, 57, 58, 56, 59, 56, 57, 56];
  const nWeight = [79.8, null, 79.6, null, 79.5, null, 79.3, null, 79.4, null, 79.1, null, 79.0, 78.9];

  const sSteps = [8920, 10450, 9120, 7840, 9600, 11200, 9850, 8300, 9410, 10120, 8760, 9540, 10890, 7350];
  const sSleep = [470, 485, 455, 440, 475, 495, 480, 462, 468, 450, 478, 490, 465, 472];
  const sHr = [63, 62, 63, 64, 62, 61, 61, 62, 63, 62, 61, 60, 61, 61];
  const sWeight = [null, 62.4, null, null, 62.3, null, null, 62.2, null, null, 62.1, null, null, 62.2];

  for (let i = 0; i < 14; i++) {
    const day = addDaysIso(t, -(13 - i));
    s.daily.push({ person: 'niklas', day, steps: nSteps[i], sleep_min: nSleep[i], resting_hr: nHr[i], weight_kg: nWeight[i], note: i === 13 ? 'Morgonpromenad' : '', source: 'health_connect' });
    s.daily.push({ person: 'sambo', day, steps: sSteps[i], sleep_min: sSleep[i], resting_hr: sHr[i], weight_kg: sWeight[i], note: '', source: 'health_connect' });
  }
  const expStart = addDaysIso(t, -6);
  const expChecks = {};
  [true, true, false, true, true, false].forEach((v, idx) => { expChecks[addDaysIso(expStart, idx)] = v; });
  s.experiments.push({
    id: 'demo-exp-1',
    person: 'niklas',
    title: 'Inget koffein efter kl 14:00',
    hypothesis: 'Bättre sömnlängd och lägre vilopuls under natten',
    start_date: expStart,
    duration_days: 14,
    checkins: expChecks,
    status: 'active',
  });
  return s;
}

export function createHealthStore(appStore) {
  const sb = appStore?.kind === 'supabase' ? appStore.client : null;
  let state = readCache() || (sb ? emptyState() : demoSeed());
  let loaded = false;
  const listeners = new Set();

  const notify = () => listeners.forEach(fn => { try { fn(state); } catch {} });

  if (appStore?.subscribe) {
    appStore.subscribe(table => {
      if (!table || table === 'health_daily' || table === 'health_profiles' || table === 'health_experiments') {
        if (loaded) load(true).catch(() => {});
      }
    });
  }

  function mergeDailyLocal(person, rows, source = 'manual') {
    const idx = new Map(state.daily.map(r => [`${r.person}:${r.day}`, r]));
    for (const r of rows) {
      const key = `${person}:${r.day}`;
      const prev = idx.get(key) || { person, day: r.day, steps: null, sleep_min: null, resting_hr: null, weight_kg: null, note: '', source };
      idx.set(key, {
        ...prev,
        steps: r.steps !== undefined ? r.steps : prev.steps,
        sleep_min: r.sleep_min !== undefined ? r.sleep_min : prev.sleep_min,
        resting_hr: r.resting_hr !== undefined ? r.resting_hr : prev.resting_hr,
        weight_kg: r.weight_kg !== undefined ? r.weight_kg : prev.weight_kg,
        note: r.note !== undefined ? r.note : prev.note,
        source: r.source || source || prev.source,
        synced_at: new Date().toISOString(),
      });
    }
    state.daily = [...idx.values()].sort((a, b) => b.day.localeCompare(a.day));
    writeCache(state);
    notify();
  }

  async function load(silent = false) {
    if (!sb) {
      loaded = true;
      writeCache(state);
      if (!silent) notify();
      return state;
    }
    try {
      const since = addDaysIso(stockholmToday(), -120);
      const [pRes, dRes, eRes] = await Promise.all([
        sb.from('health_profiles').select('person,steps_goal,sleep_goal_min,weight_goal_kg,token_hint,last_sync_at,last_sync_source,updated_at'),
        sb.from('health_daily').select('id,person,day,steps,sleep_min,resting_hr,weight_kg,note,source,synced_at').gte('day', since).order('day', { ascending: false }).limit(500),
        sb.from('health_experiments').select('*').order('start_date', { ascending: false }).limit(40),
      ]);
      if (pRes.error) throw pRes.error;
      if (dRes.error) throw dRes.error;

      const next = emptyState();
      for (const p of pRes.data || []) {
        if (next.profiles[p.person]) next.profiles[p.person] = { ...next.profiles[p.person], ...p };
      }
      next.daily = (dRes.data || []).map(r => ({
        ...r,
        weight_kg: r.weight_kg != null ? Number(r.weight_kg) : null,
      }));
      next.experiments = eRes?.error ? [] : (eRes?.data || []);
      state = next;
      loaded = true;
      writeCache(state);
      notify();
    } catch (err) {
      console.warn('Health load offline/cache:', err?.message);
      loaded = true;
    }
    return state;
  }

  async function upsertDay(person, { day, steps, sleep_min, resting_hr, weight_kg, note = '', source = 'manual' }) {
    const clean = {
      person,
      day,
      steps: steps === '' || steps == null ? null : Math.round(Number(steps)),
      sleep_min: sleep_min === '' || sleep_min == null ? null : Math.round(Number(sleep_min)),
      resting_hr: resting_hr === '' || resting_hr == null ? null : Math.round(Number(resting_hr)),
      weight_kg: weight_kg === '' || weight_kg == null ? null : Number(Number(weight_kg).toFixed(2)),
      note: String(note || '').trim().slice(0, 140),
      source,
      synced_at: new Date().toISOString(),
    };
    mergeDailyLocal(person, [clean], source);
    if (!sb) return clean;
    const { error } = await sb.from('health_daily').upsert(clean, { onConflict: 'person,day' });
    if (error) throw error;
    return clean;
  }

  async function importRows(person, rows, source = 'import') {
    if (!rows.length) return 0;
    const existing = new Map(state.daily.filter(r => r.person === person).map(r => [r.day, r]));
    const payload = rows.map(r => {
      const prev = existing.get(r.day);
      return {
        person,
        day: r.day,
        steps: r.steps != null ? Math.round(r.steps) : (prev?.steps ?? null),
        sleep_min: r.sleep_min != null ? Math.round(r.sleep_min) : (prev?.sleep_min ?? null),
        resting_hr: r.resting_hr != null ? Math.round(r.resting_hr) : (prev?.resting_hr ?? null),
        weight_kg: r.weight_kg != null ? Number(Number(r.weight_kg).toFixed(2)) : (prev?.weight_kg ?? null),
        note: prev?.note || '',
        source,
        synced_at: new Date().toISOString(),
      };
    });
    mergeDailyLocal(person, payload, source);
    if (sb) {
      for (let i = 0; i < payload.length; i += 100) {
        const { error } = await sb.from('health_daily').upsert(payload.slice(i, i + 100), { onConflict: 'person,day' });
        if (error) throw error;
      }
    }
    return payload.length;
  }

  async function deleteDay(person, day) {
    state.daily = state.daily.filter(r => !(r.person === person && r.day === day));
    writeCache(state);
    notify();
    if (!sb) return;
    const { error } = await sb.from('health_daily').delete().eq('person', person).eq('day', day);
    if (error) throw error;
  }

  async function saveGoals(person, { steps_goal, sleep_goal_min, weight_goal_kg }) {
    const patch = {
      person,
      steps_goal: Math.max(500, Math.min(100000, Math.round(Number(steps_goal) || DEFAULT_GOALS.steps_goal))),
      sleep_goal_min: Math.max(180, Math.min(720, Math.round(Number(sleep_goal_min) || DEFAULT_GOALS.sleep_goal_min))),
      weight_goal_kg: weight_goal_kg === '' || weight_goal_kg == null ? null : Number(Number(weight_goal_kg).toFixed(1)),
      updated_at: new Date().toISOString(),
    };
    state.profiles[person] = { ...state.profiles[person], ...patch };
    writeCache(state);
    notify();
    if (!sb) return state.profiles[person];
    const { error } = await sb.from('health_profiles').upsert(patch, { onConflict: 'person' });
    if (error) throw error;
    return state.profiles[person];
  }

  async function rotateWebhookToken(person) {
    const token = generateWebhookToken();
    const hash = await sha256Hex(token);
    const hint = token.slice(-4);
    state.profiles[person] = { ...state.profiles[person], token_hint: hint, updated_at: new Date().toISOString() };
    writeCache(state);
    notify();
    if (sb) {
      const { error } = await sb.from('health_profiles').upsert({
        person,
        webhook_token_hash: hash,
        token_hint: hint,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'person' });
      if (error) throw error;
    }
    return token;
  }

  async function revokeWebhookToken(person) {
    state.profiles[person] = { ...state.profiles[person], token_hint: '', updated_at: new Date().toISOString() };
    writeCache(state);
    notify();
    if (sb) {
      const { error } = await sb.from('health_profiles').update({
        webhook_token_hash: null,
        token_hint: '',
        updated_at: new Date().toISOString(),
      }).eq('person', person);
      if (error) throw error;
    }
  }

  async function startExperiment(person, { title, hypothesis = '', duration_days = 14, start_date = stockholmToday() }) {
    const clean = {
      person,
      title: String(title || '').trim().slice(0, 120),
      hypothesis: String(hypothesis || '').trim().slice(0, 180),
      start_date,
      duration_days: Math.max(7, Math.min(30, Number(duration_days) || 14)),
      checkins: {},
      status: 'active',
    };
    if (!clean.title) throw new Error('Title required');
    if (sb) {
      const { data, error } = await sb.from('health_experiments').insert(clean).select().single();
      if (error) throw error;
      state.experiments = [data, ...(state.experiments || [])];
      writeCache(state); notify();
      return data;
    }
    const localRow = { id: 'exp_' + Date.now().toString(36), ...clean };
    state.experiments = [localRow, ...(state.experiments || [])];
    writeCache(state); notify();
    return localRow;
  }

  async function checkInExperiment(id, day, value) {
    const exp = (state.experiments || []).find(e => e.id === id);
    if (!exp) return null;
    const nextChecks = { ...(exp.checkins || {}) };
    if (value === null || value === undefined) delete nextChecks[day];
    else nextChecks[day] = !!value;
    exp.checkins = nextChecks;
    exp.updated_at = new Date().toISOString();
    writeCache(state); notify();
    if (sb) {
      const { error } = await sb.from('health_experiments')
        .update({ checkins: nextChecks, updated_at: exp.updated_at })
        .eq('id', id);
      if (error) throw error;
    }
    return exp;
  }

  async function setExperimentStatus(id, status) {
    const exp = (state.experiments || []).find(e => e.id === id);
    if (!exp) return;
    exp.status = status;
    exp.updated_at = new Date().toISOString();
    writeCache(state); notify();
    if (sb) {
      const { error } = await sb.from('health_experiments')
        .update({ status, updated_at: exp.updated_at })
        .eq('id', id);
      if (error) throw error;
    }
  }

  async function deleteExperiment(id) {
    state.experiments = (state.experiments || []).filter(e => e.id !== id);
    writeCache(state); notify();
    if (sb) {
      const { error } = await sb.from('health_experiments').delete().eq('id', id);
      if (error) throw error;
    }
  }

  return {
    getState: () => state,
    isSupabase: () => !!sb,
    load,
    upsertDay,
    importRows,
    deleteDay,
    saveGoals,
    rotateWebhookToken,
    revokeWebhookToken,
    startExperiment,
    checkInExperiment,
    setExperimentStatus,
    deleteExperiment,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}
