// Unified Supabase + localStorage store for Rose & Root, with automatic legacy migration
// and native bridges to Familjeskärmen's Shopping List and dated Calendar Todos.
import {
  STOCKHOLM_TODAY, freshGarden, normalizeGarden, nextRecurrenceDate,
  resolvePlant, needsSoilCheck, dayNum, seasonKeyFor,
} from './catalog.js';

const CACHE_KEY = 'familjeskarm:rr:v2';
const LEGACY_KEY = 'rose-and-root-v1';

export const uid = () => (globalThis.crypto?.randomUUID
  ? crypto.randomUUID()
  : Date.now().toString(36) + Math.random().toString(36).slice(2, 8));

function readJson(key) {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
}

function writeCache(g) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(g)); } catch {}
}

function isMissingTable(err) {
  return /PGRST205|42P01|does not exist|schema cache/i.test(String(err?.message || err?.code || ''));
}

export function createGardenStore(appStore) {
  const sb = appStore?.kind === 'supabase' ? appStore.client : null;
  let state = normalizeGarden(readJson(CACHE_KEY) || readJson(LEGACY_KEY));
  let remoteOk = !!sb;
  let syncMode = sb ? 'supabase' : 'local';

  async function pushRemote() {
    writeCache(state);
    if (!sb || !remoteOk) return;
    const { error } = await sb.from('garden_state').upsert({
      id: 'main',
      plants: state.plants,
      profiles: state.profiles,
      logs: state.logs,
      entries: state.entries,
      tasks: state.tasks,
      fika: state.fika,
      bloom: state.bloom,
      updated_at: new Date().toISOString(),
    });
    if (error) {
      if (isMissingTable(error)) { remoteOk = false; syncMode = 'needs_migration'; }
      else throw error;
    }
  }

  async function load() {
    const local = readJson(CACHE_KEY) || readJson(LEGACY_KEY);
    if (local) state = normalizeGarden(local);

    if (!sb) { syncMode = 'local'; writeCache(state); return state; }

    try {
      const { data, error } = await sb.from('garden_state').select('*').eq('id', 'main').maybeSingle();
      if (error) throw error;
      remoteOk = true;
      syncMode = 'supabase';
      if (data) {
        state = normalizeGarden(data);
        writeCache(state);
      } else {
        // First time on Supabase: preserve any legacy browser-local garden or seed starter plants
        state = normalizeGarden(local || freshGarden());
        await pushRemote();
      }
    } catch (err) {
      if (isMissingTable(err)) { remoteOk = false; syncMode = 'needs_migration'; }
      else { console.warn('Rose & Root offline, using cache:', err?.message); syncMode = 'local'; }
    }
    return state;
  }

  function addBloom(pts, extra = {}) {
    const sKey = seasonKeyFor();
    if (state.bloom.seasonKey !== sKey) {
      state.bloom = { ...state.bloom, seasonKey: sKey, points: 0, dismissedQuests: [] };
    }
    state.bloom.points = (state.bloom.points || 0) + pts;
    if (extra.fika) state.bloom.fikas = (state.bloom.fikas || 0) + 1;
    if (extra.task) state.bloom.tasksDone = (state.bloom.tasksDone || 0) + 1;
  }

  async function mutate(fn) {
    fn(state);
    state = normalizeGarden(state);
    await pushRemote();
    return state;
  }

  async function logCare(plantId, { type, date = STOCKHOLM_TODAY(), note = '', followUpDate = '' }) {
    const id = uid();
    const rec = { id, plantId, type, date, note: String(note || '').trim() };
    if (type === 'attention' && followUpDate) rec.reminder = { date: followUpDate, channel: 'app' };
    await mutate(s => {
      s.logs.push(rec);
      addBloom(type === 'attention' ? 1 : 2);
    });
    return rec;
  }

  async function undoLog(logId) {
    await mutate(s => { s.logs = s.logs.filter(l => l.id !== logId); });
  }

  async function resolveWhoopsie(logId, resolved = true) {
    await mutate(s => {
      const l = s.logs.find(x => x.id === logId);
      if (l) {
        if (resolved) { l.resolvedOn = STOCKHOLM_TODAY(); addBloom(3); }
        else delete l.resolvedOn;
      }
    });
  }

  async function addTask({ title, plantId = '', dueDate = '', recurrence = 'none', supply = '', showOnCalendar = false, questId = '' }) {
    const task = {
      id: uid(),
      title: String(title || '').trim(),
      plantId,
      dueDate,
      recurrence,
      supply: String(supply || '').trim(),
      showOnCalendar: Boolean(showOnCalendar && dueDate),
      questId,
      done: false,
      doneOn: '',
      createdAt: new Date().toISOString(),
    };
    await mutate(s => {
      s.tasks.unshift(task);
      if (questId && !s.bloom.dismissedQuests.includes(questId)) s.bloom.dismissedQuests.push(questId);
    });
    return task;
  }

  async function toggleTask(taskId, explicitDone) {
    let updated = null;
    let spawned = null;
    await mutate(s => {
      const t = s.tasks.find(x => x.id === taskId);
      if (!t) return;
      const nextDone = explicitDone !== undefined ? !!explicitDone : !t.done;
      t.done = nextDone;
      t.doneOn = nextDone ? STOCKHOLM_TODAY() : '';
      updated = { ...t };
      if (nextDone) {
        addBloom(2, { task: true });
        if (t.recurrence && t.recurrence !== 'none' && !t._spawnedNext) {
          const baseDate = t.dueDate || STOCKHOLM_TODAY();
          const nextDue = nextRecurrenceDate(baseDate, t.recurrence);
          if (nextDue) {
            t._spawnedNext = true;
            spawned = {
              id: uid(),
              title: t.title,
              plantId: t.plantId || '',
              dueDate: nextDue,
              recurrence: t.recurrence,
              supply: t.supply || '',
              showOnCalendar: !!t.showOnCalendar,
              done: false,
              doneOn: '',
              createdAt: new Date().toISOString(),
            };
            s.tasks.unshift(spawned);
          }
        }
      }
    });
    return { updated, spawned };
  }

  async function deleteTask(taskId) {
    await mutate(s => { s.tasks = s.tasks.filter(t => t.id !== taskId); });
  }

  async function dismissQuest(questId) {
    await mutate(s => {
      if (!s.bloom.dismissedQuests.includes(questId)) s.bloom.dismissedQuests.push(questId);
    });
  }

  async function startFika() {
    const t = STOCKHOLM_TODAY();
    if (state.fika?.date === t && state.fika.ids?.length) return state.fika;
    const all = state.plants.map(p => resolvePlant(state, p)).filter(Boolean);
    if (!all.length) return null;
    const due = all.filter(p => needsSoilCheck(state, p, t));
    const offset = Math.floor(dayNum(t)) % all.length;
    const ordered = [...due, ...all.slice(offset), ...all.slice(0, offset)];
    const ids = [...new Set(ordered.map(p => p.id))].slice(0, 3);
    await mutate(s => { s.fika = { date: t, ids, visited: [] }; });
    return state.fika;
  }

  async function recordFikaVisit(plantId, visit, observation = '') {
    const t = STOCKHOLM_TODAY();
    let completed = false;
    await mutate(s => {
      if (!s.fika || s.fika.date !== t) return;
      if (visit === 'water' || visit === 'check') {
        s.logs.push({ id: uid(), plantId, type: visit, date: t, note: 'Plant fika visit' });
      }
      if (observation.trim()) {
        const p = s.plants.find(x => x.id === plantId);
        s.entries.push({
          id: uid(), plantId, date: t,
          title: `Fika with ${p?.nickname || p?.name || 'a leafy friend'}`,
          text: observation.trim(), tag: 'A little moment', photo: '',
        });
      }
      if (!s.fika.visited.includes(plantId)) s.fika.visited.push(plantId);
      completed = s.fika.visited.length >= s.fika.ids.length;
      addBloom(completed ? 3 : 1, { fika: completed });
    });
    return { fika: state.fika, completed };
  }

  async function savePlant(data, editId = '') {
    await mutate(s => {
      if (editId) {
        const idx = s.plants.findIndex(p => p.id === editId);
        if (idx >= 0) s.plants[idx] = { ...s.plants[idx], ...data };
      } else {
        s.plants.unshift({ id: uid(), ...data });
        addBloom(2);
      }
    });
  }

  async function saveCustomProfile(profile) {
    await mutate(s => {
      if (!s.profiles.some(x => x.id === profile.id)) s.profiles.push(profile);
    });
  }

  async function deletePlant(plantId) {
    await mutate(s => {
      s.plants = s.plants.filter(p => p.id !== plantId);
      s.logs = s.logs.filter(l => l.plantId !== plantId);
      s.entries = s.entries.filter(e => e.plantId !== plantId);
      s.tasks = s.tasks.filter(t => t.plantId !== plantId);
      if (s.fika?.ids) {
        s.fika.ids = s.fika.ids.filter(id => id !== plantId);
        s.fika.visited = s.fika.visited.filter(id => id !== plantId);
      }
    });
  }

  async function saveEntry(data, editId = '') {
    await mutate(s => {
      if (editId) {
        const idx = s.entries.findIndex(e => e.id === editId);
        if (idx >= 0) s.entries[idx] = { ...s.entries[idx], ...data };
      } else {
        s.entries.unshift({ id: uid(), ...data });
        addBloom(data.photo ? 3 : 2);
      }
    });
  }

  async function deleteEntry(entryId) {
    await mutate(s => { s.entries = s.entries.filter(e => e.id !== entryId); });
  }

  async function importBackup(obj) {
    state = normalizeGarden(obj);
    await pushRemote();
    return state;
  }

  return {
    getState: () => state,
    getSyncMode: () => syncMode,
    load,
    logCare,
    undoLog,
    resolveWhoopsie,
    addTask,
    toggleTask,
    deleteTask,
    dismissQuest,
    startFika,
    recordFikaVisit,
    savePlant,
    saveCustomProfile,
    deletePlant,
    saveEntry,
    deleteEntry,
    importBackup,
  };
}
