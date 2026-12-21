// Ask Ruthy AI client + photo resize utility (reuses /api/rose-and-root/chat & /plant-profile).
import {
  PLANTS, SEASONS, STOCKHOLM_TODAY, currentSeasonIdx,
  resolvePlant, plantRecords, nextCheckDate, needsSoilCheck, seasonalPlantTip,
} from './catalog.js';

const KEY_STORAGE = 'familjeskarm:rr:ruthy-key';
const LEGACY_EMAIL_KEY = 'rose-and-root-email-v1';
const API_BASE = '/api/rose-and-root';
const TIMEOUT_MS = 45_000;

export function getRuthyKey() {
  try {
    const direct = localStorage.getItem(KEY_STORAGE);
    if (direct && direct.trim().length >= 16) return direct.trim();
    const legacy = JSON.parse(localStorage.getItem(LEGACY_EMAIL_KEY) || 'null');
    if (legacy?.accessKey && String(legacy.accessKey).trim().length >= 16) {
      return String(legacy.accessKey).trim();
    }
  } catch {}
  return '';
}

export function setRuthyKey(key) {
  const clean = String(key || '').trim();
  if (!clean) { localStorage.removeItem(KEY_STORAGE); return; }
  if (clean.length < 16) throw new Error('Access key should be at least 16 characters.');
  localStorage.setItem(KEY_STORAGE, clean);
}

export async function resizePhotoFile(file, maxDim = 760, quality = 0.74) {
  if (!file || !file.size) return '';
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Please choose a JPG, PNG, or WebP photo.');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Please choose a photo smaller than 15 MB.');
  }
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * scale));
  c.height = Math.max(1, Math.round(bmp.height * scale));
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f8f5ed';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return c.toDataURL('image/jpeg', quality);
}

export function buildRuthyContext(garden, plantId = '') {
  const t = STOCKHOLM_TODAY();
  const sIdx = currentSeasonIdx(t);
  const seasonName = SEASONS[sIdx].name;
  const raw = plantId ? garden.plants.find(p => p.id === plantId) : null;
  const chosen = raw ? resolvePlant(garden, raw) : null;

  if (chosen) {
    return {
      today: t,
      timeZone: 'Europe/Stockholm',
      season: seasonName,
      selectedPlant: {
        name: chosen.nickname || chosen.name,
        profileName: chosen.name,
        latinName: chosen.latin,
        type: chosen.type,
        location: chosen.location || '',
        homeSince: chosen.acquired || '',
        story: (chosen.story || '').slice(0, 1200),
        light: chosen.light,
        water: chosen.water,
        soil: chosen.soil,
        extraCare: chosen.extra,
        seasonalNote: seasonalPlantTip(chosen, sIdx),
        nextSoilCheck: nextCheckDate(garden, chosen, t),
      },
      recentCare: plantRecords(garden, chosen.id).slice(0, 10).map(l => ({
        date: l.date, type: l.type, note: l.note, resolvedOn: l.resolvedOn || '',
      })),
      recentStories: (garden.entries || [])
        .filter(e => e.plantId === chosen.id)
        .slice(0, 4)
        .map(e => ({ date: e.date, title: e.title, tag: e.tag, text: (e.text || '').slice(0, 400) })),
    };
  }

  const all = garden.plants.map(p => resolvePlant(garden, p)).filter(Boolean);
  const openWhoopsies = (garden.logs || []).filter(l => l.type === 'attention' && !l.resolvedOn).length;
  return {
    today: t,
    timeZone: 'Europe/Stockholm',
    season: seasonName,
    gardenSummary: {
      plantCount: all.length,
      openWhoopsies,
      openTasks: (garden.tasks || []).filter(x => !x.done).map(x => x.title).slice(0, 10),
      plants: all.slice(0, 40).map(p => ({
        name: p.nickname || p.name,
        profileName: p.name,
        latinName: p.latin,
        type: p.type,
        location: p.location || '',
        nextSoilCheck: nextCheckDate(garden, p, t),
        needsSoilCheck: needsSoilCheck(garden, p, t),
      })),
    },
  };
}

async function postRuthy(path, payload) {
  const key = getRuthyKey();
  if (!key) throw new Error('Connect your Ruthy access key first to chat.');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(API_BASE + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Rose-Reminder-Key': key },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    });
    let body = {};
    try { body = await res.json(); } catch {}
    if (!res.ok) throw new Error(body.error || `Ruthy returned ${res.status}.`);
    return body;
  } catch (err) {
    if (err.name === 'AbortError') throw new Error('Ruthy took too long to answer. Please try again.');
    if (err instanceof TypeError) throw new Error('Could not reach Ruthy right now. Check your connection.');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function askRuthy(garden, { message, history = [], plantId = '', image = null }) {
  const context = buildRuthyContext(garden, plantId);
  const res = await postRuthy('/chat', { message, history: history.slice(-8), context, image });
  if (!res.answer) throw new Error('Ruthy did not return an answer.');
  return res;
}

export async function suggestPlantProfile(garden, name) {
  const catalog = [...PLANTS, ...(garden.profiles || [])].map(p => ({ id: p.id, name: p.name, latin: p.latin || '' }));
  return postRuthy('/plant-profile', { name, catalog });
}
