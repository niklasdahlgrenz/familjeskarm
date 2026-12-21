// Native Rose & Root experience inside Familjeskärmen:
// Warm illustrated botanical journal aesthetic (Fraunces editorial serif, arched windowsill hero,
// warm paper/sage/dusty-rose/honey palette, linen care pinboard, love note) paired with native
// Supabase sync, Garden To-Do & Quests + Calendar/Shopping bridges, Seasonal Bloom Jar, Plant Fika,
// Before/After Growth Slider, and Ask Ruthy.
import './garden.css';
import windowsillImg from './assets/windowsill.webp';
import {
  PLANTS, PERSONALITIES, SEASONS, GARDEN_PROMPTS, MILESTONES,
  STOCKHOLM_TODAY, currentSeasonIdx, resolvePlant, plantRecords, nextCheckDate,
  needsSoilCheck, plantMood, seasonalPlantTip, bloomJarSvg, botanicalSvg,
  dayNum, addDaysIso,
} from './catalog.js';
import { createGardenStore } from './store.js';
import {
  getRuthyKey, setRuthyKey, resizePhotoFile, askRuthy, suggestPlantProfile,
} from './ruthy.js';

const fmtDate = d => {
  if (!d) return '';
  try { return new Date(d + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); }
  catch { return d; }
};
const fmtTodayLong = d => {
  try { return new Date(d + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }); }
  catch { return d; }
};
const shortDue = d => {
  if (!d) return '';
  const t = STOCKHOLM_TODAY();
  if (d === t) return 'Today';
  if (d === addDaysIso(t, 1)) return 'Tomorrow';
  try { return new Date(d + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); }
  catch { return d; }
};
const greeting = () => {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Stockholm', hour: '2-digit', hour12: false }).format(new Date()));
  return h < 11 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
};

export function mountGardenView(host, appStore, { toast, icon, esc, celebrate, onAddShopping, onSyncTaskTodo, onRemoveTaskTodo }) {
  const gstore = createGardenStore(appStore);

  const ui = {
    tab: 'today', // 'today' | 'plants' | 'memories'
    plantFilter: 'all', // 'all' | 'due' | 'whoopsies' | 'room:<name>'
    search: '',
    showDoneTasks: false,
    memPlant: 'all',
    comparePlant: '',
    compareBefore: '',
    compareAfter: '',
    compareReveal: 50,
    promptOffset: 0,
    promptHiddenDay: '',
    modal: null, // null | { kind: 'detail'|'care'|'fika'|'plantForm'|'storyForm'|'taskForm'|'bloom', ... }
    ruthyOpen: false,
    ruthyPlantId: '',
    ruthyMsgs: [],
    ruthyPhoto: '',
    ruthyPhotoName: '',
    ruthyBusy: false,
    loaded: false,
  };

  let loadPromise = null;
  async function ensureLoaded() {
    if (ui.loaded) return;
    if (loadPromise) return loadPromise;
    loadPromise = (async () => {
      await gstore.load();
      ui.loaded = true;
    })();
    try { await loadPromise; } finally { loadPromise = null; }
  }

  async function open() {
    paint();
    await ensureLoaded();
    paint();
  }

  async function applyExternalTaskCheck(taskId, done) {
    await ensureLoaded();
    const { spawned } = await gstore.toggleTask(taskId, done);
    if (spawned && spawned.showOnCalendar && onSyncTaskTodo) {
      await onSyncTaskTodo(spawned);
    }
    if (!host.hidden) paint();
  }

  const picture = p => (p.photo
    ? `<img src="${esc(p.photo)}" alt="${esc(p.nickname || p.name)}" loading="lazy">`
    : botanicalSvg(p.art || 'pilea'));

  const plantName = (g, id) => {
    const p = g.plants.find(x => x.id === id);
    return p ? (p.nickname || p.name) : '';
  };

  function celebrateBtn(el) {
    try { celebrate?.(el); } catch {}
  }

  // ---------- Tab 1: Today & Garden Quests
  function renderToday(g) {
    const t = STOCKHOLM_TODAY();
    const sIdx = currentSeasonIdx(t);
    const season = SEASONS[sIdx];
    const all = g.plants.map(p => resolvePlant(g, p)).filter(Boolean);
    const duePlants = all.filter(p => needsSoilCheck(g, p, t)).sort((a, b) => nextCheckDate(g, a, t).localeCompare(nextCheckDate(g, b, t)));
    const whoopsies = (g.logs || []).filter(l => l.type === 'attention' && !l.resolvedOn);
    const openTasks = (g.tasks || []).filter(x => !x.done).sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'));
    const doneTasks = (g.tasks || []).filter(x => x.done);
    const thriving = Math.max(0, all.length - duePlants.length);

    const fika = g.fika;
    const fikaToday = fika?.date === t;
    const fikaDone = fikaToday && fika.ids?.length > 0 && fika.visited?.length >= fika.ids.length;

    const pts = g.bloom?.points || 0;
    const unlockedCount = MILESTONES.filter(m => m.check(g)).length;
    const activeQuests = season.quests.filter(q => !(g.bloom?.dismissedQuests || []).includes(q.id));

    return `<section class="rr-hero">
      <div class="rr-hero-copy">
        <div class="rr-eyebrow">${greeting()}, Mary Rose · ${season.swedish} in Sweden</div>
        <h1>Good things take a little <em>growing.</em></h1>
        <p class="rr-hero-lead">${season.blurb}</p>
        <div class="rr-hero-acts">
          <button type="button" class="rr-btn rr-pri" data-rr-act="startFika">${fikaDone ? 'Revisit Plant Fika' : fikaToday ? 'Continue Plant Fika' : 'Start Plant Fika'} ↗</button>
          <button type="button" class="rr-btn" data-rr-act="openAddPlant">+ Welcome a plant</button>
          <button type="button" class="rr-btn rr-sage" data-rr-tab="plants">Browse all ${all.length}</button>
        </div>
      </div>
      <div class="rr-hero-art">
        <img src="${esc(windowsillImg)}" alt="A sunny Swedish windowsill lined with leafy potted houseplants">
      </div>
    </section>

    <section class="rr-stats" aria-label="Garden overview">
      <div class="rr-stat">
        <div class="rr-stat-ico" aria-hidden="true">🌿</div>
        <div><strong>${thriving}</strong><small>Thriving friends</small></div>
      </div>
      <div class="rr-stat">
        <div class="rr-stat-ico" aria-hidden="true">💧</div>
        <div><strong>${duePlants.length}</strong><small>Ready to check</small></div>
      </div>
      <div class="rr-stat">
        <div class="rr-stat-ico" aria-hidden="true">✿</div>
        <div><strong>${openTasks.length + whoopsies.length}</strong><small>Open quests</small></div>
      </div>
      <div class="rr-stat">
        <div class="rr-stat-ico" aria-hidden="true">${season.symbol}</div>
        <div><strong>${season.swedish}</strong><small>Swedish ${season.name.toLowerCase()}</small></div>
      </div>
    </section>

    <section class="rr-fika">
      <div class="rr-fika-stamp" aria-hidden="true">☕</div>
      <div class="rr-fika-copy">
        <div class="rr-fika-lbl">A two-minute morning ritual</div>
        <h2>${fikaDone ? 'Plant Fika complete — lovely work.' : 'Your coffee. Their company.'}</h2>
        <p>${fikaDone ? 'Your 3-plant round is tucked away for today. Come back anytime for a quiet hello.' : 'Take two calm minutes with your mug to visit three leafy friends, check their soil, and notice something small.'}</p>
      </div>
      <div class="rr-fika-acts">
        <button type="button" class="rr-btn rr-pri" data-rr-act="startFika">${fikaDone ? 'Revisit Fika' : fikaToday ? 'Continue Fika' : 'Start a little fika'} ↗</button>
      </div>
    </section>

    <div class="rr-journal-grid">
      <div class="rr-col">
        <section class="rr-card">
          <div class="rr-card-h">
            <div>
              <h3>Garden quests &amp; to-do</h3>
              <div class="rr-sub">Repotting, cuttings, supplies &amp; gentle seasonal rhythms</div>
            </div>
            <button type="button" class="rr-btn rr-sage sm" data-rr-act="openTaskModal">+ Plan task</button>
          </div>

          <form class="rr-quickbar" data-rr-form="addTask">
            <input class="rr-in" name="title" placeholder="Jot a quick plant task, e.g. Repot Mona or wipe leaves…" required maxlength="140" autocomplete="off">
            <button type="submit" class="rr-btn rr-pri sm">+ Add</button>
          </form>

          <div class="rr-list">
            ${whoopsies.map(l => {
              const p = resolvePlant(g, g.plants.find(x => x.id === l.plantId));
              if (!p) return '';
              return `<div class="rr-row whoopsie">
                <div class="rr-row-main">
                  <div class="rr-thumb">${picture(p)}</div>
                  <div style="min-width:0">
                    <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap">
                      <span class="rr-tag warn">🩹 Rescue mission</span>
                      <strong>${esc(p.nickname || p.name)}</strong>
                    </div>
                    <div class="rr-sub">${esc(l.note)}${l.reminder?.date ? ` · Follow up ${shortDue(l.reminder.date)}` : ''}</div>
                  </div>
                </div>
                <div class="rr-row-acts">
                  <button type="button" class="rr-btn xs" data-rr-ruthy="${esc(p.id)}">❧ Ask Ruthy</button>
                  <button type="button" class="rr-btn xs rr-pri" data-rr-resolve="${esc(l.id)}">All better ✓</button>
                </div>
              </div>`;
            }).join('')}

            ${openTasks.map(task => {
              const pName = plantName(g, task.plantId);
              const late = task.dueDate && task.dueDate < t;
              return `<div class="rr-row">
                <div class="rr-row-main">
                  <button type="button" class="rr-chk" data-rr-toggle-task="${esc(task.id)}" aria-label="Complete ${esc(task.title)}">${icon('check')}</button>
                  <div style="min-width:0">
                    <div style="font-weight:550;font-size:14.5px">${esc(task.title)}</div>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px">
                      ${pName ? `<span class="rr-tag ok">🌿 ${esc(pName)}</span>` : ''}
                      ${task.dueDate ? `<span class="rr-tag ${late ? 'warn' : ''}">📅 ${esc(shortDue(task.dueDate))}${late ? ' · overdue' : ''}</span>` : ''}
                      ${task.recurrence && task.recurrence !== 'none' ? `<span class="rr-tag">↻ ${esc(task.recurrence)}</span>` : ''}
                      ${task.showOnCalendar ? '<span class="rr-tag ok">On family schedule</span>' : ''}
                    </div>
                  </div>
                </div>
                <div class="rr-row-acts">
                  ${task.supply ? `<button type="button" class="rr-btn xs rr-sage" data-rr-shop="${esc(task.supply)}" title="Add to Familjeskärmen Shopping List">🛒 + ${esc(task.supply)}</button>` : ''}
                  <button type="button" class="rr-btn ico" data-rr-del-task="${esc(task.id)}" aria-label="Remove task">${icon('x')}</button>
                </div>
              </div>`;
            }).join('')}

            ${!openTasks.length && !whoopsies.length ? '<div class="rr-sub" style="padding:6px 2px">A quiet day in the garden — jot a note above or pick a seasonal idea below.</div>' : ''}
          </div>

          ${doneTasks.length ? `<div style="margin-top:14px">
            <button type="button" class="rr-btn xs" data-rr-act="toggleDoneTasks">${ui.showDoneTasks ? 'Hide' : 'Show'} completed (${doneTasks.length})</button>
            ${ui.showDoneTasks ? `<div class="rr-list" style="margin-top:9px">${doneTasks.slice(0, 8).map(task => `<div class="rr-row done">
              <div class="rr-row-main">
                <button type="button" class="rr-chk on" data-rr-toggle-task="${esc(task.id)}" aria-label="Reopen ${esc(task.title)}">${icon('check')}</button>
                <span style="text-decoration:line-through;font-size:14px">${esc(task.title)}</span>
              </div>
              <button type="button" class="rr-btn ico" data-rr-del-task="${esc(task.id)}" aria-label="Delete">${icon('x')}</button>
            </div>`).join('')}</div>` : ''}
          </div>` : ''}
        </section>

        ${activeQuests.length ? `<section class="rr-postcard">
          <div class="rr-postcard-h">
            <div>
              <div class="rr-eyebrow">${season.symbol} ${season.swedish} POSTCARD</div>
              <h3>Little ideas for a Swedish ${season.name.toLowerCase()}</h3>
            </div>
            <span class="rr-ornament" aria-hidden="true">✿</span>
          </div>
          <div class="rr-list">
            ${activeQuests.map(q => `<div class="rr-row">
              <div style="min-width:0">
                <div style="font-weight:550;font-size:14px">${esc(q.title)}</div>
                ${q.supply ? `<div class="rr-sub" style="font-size:12px">Handy supply: ${esc(q.supply)}</div>` : ''}
              </div>
              <div class="rr-row-acts">
                <button type="button" class="rr-btn xs rr-pri" data-rr-adopt-quest="${esc(q.id)}">+ Add</button>
                <button type="button" class="rr-btn ico" data-rr-dismiss-quest="${esc(q.id)}" aria-label="Dismiss">${icon('x')}</button>
              </div>
            </div>`).join('')}
          </div>
        </section>` : ''}
      </div>

      <aside class="rr-col">
        <section class="rr-pinboard">
          <h3>A little care today</h3>
          <div class="rr-pin-date">${fmtTodayLong(t)}</div>
          ${duePlants.slice(0, 6).map(p => `<div class="rr-care-item">
            <div class="rr-care-art" data-rr-detail="${esc(p.id)}">${picture(p)}</div>
            <div class="rr-care-info" data-rr-detail="${esc(p.id)}">
              <b>${esc(p.nickname || p.name)}</b>
              <small>${esc(p.location || p.name)}</small>
            </div>
            <div class="rr-care-btns">
              <button type="button" class="rr-dot-btn water" data-rr-quick-water="${esc(p.id)}" title="Watered today" aria-label="Watered ${esc(p.nickname || p.name)}">💧</button>
              <button type="button" class="rr-dot-btn" data-rr-quick-damp="${esc(p.id)}" title="Still damp — check in 2 days" aria-label="Still damp ${esc(p.nickname || p.name)}">✋</button>
            </div>
          </div>`).join('') || '<div class="rr-sub" style="padding:6px 0">Everyone’s soil feels happy today. Enjoy the quiet! 🌿</div>'}
          ${duePlants.length > 6 ? `<button type="button" class="rr-btn rr-sage sm" data-rr-tab="plants" style="width:100%;margin-top:12px">See all ${duePlants.length} ready plants ↗</button>` : ''}
          <p class="rr-care-whisper">A reminder to feel the soil, not a rule to water.</p>
        </section>

        <button type="button" class="rr-bloom-card" data-rr-act="openBloom" aria-label="Open Seasonal Bloom Jar and milestones">
          ${bloomJarSvg(pts)}
          <div>
            <div class="rr-eyebrow">${season.name} Bloom Jar</div>
            <div class="rr-bloom-num">${pts} joyful ${pts === 1 ? 'moment' : 'moments'}</div>
            <div class="rr-sub" style="font-size:12.5px">${unlockedCount}/${MILESTONES.length} garden badges ↗</div>
          </div>
        </button>

        <div class="rr-love-note">
          <span aria-hidden="true">♡</span>
          <p>“To plant a little hope and watch it grow.”</p>
          <small>FOR MARY ROSE, WITH LOVE</small>
        </div>
      </aside>
    </div>`;
  }

  // ---------- Tab 2: My Plants
  function renderPlants(g) {
    const t = STOCKHOLM_TODAY();
    const all = g.plants.map(p => resolvePlant(g, p)).filter(Boolean);
    const rooms = [...new Set(all.map(p => (p.location || '').trim()).filter(Boolean))].sort();
    const q = ui.search.trim().toLowerCase();
    const shown = all.filter(p => {
      if (ui.plantFilter === 'due' && !needsSoilCheck(g, p, t)) return false;
      if (ui.plantFilter === 'whoopsies' && !plantRecords(g, p.id).some(l => l.type === 'attention' && !l.resolvedOn)) return false;
      if (ui.plantFilter.startsWith('room:') && (p.location || '').trim() !== ui.plantFilter.slice(5)) return false;
      if (q && !`${p.nickname || ''} ${p.name} ${p.latin || ''} ${p.location || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });

    return `<div class="rr-page-head">
      <div>
        <div class="rr-eyebrow">BOTANICAL COLLECTION</div>
        <h1>Your leafy family</h1>
      </div>
      <button type="button" class="rr-btn rr-pri" data-rr-act="openAddPlant">+ Welcome a new plant</button>
    </div>

    <div class="rr-toolbar">
      <div class="rr-pills">
        <button type="button" class="rr-pill-btn ${ui.plantFilter === 'all' ? 'on' : ''}" data-rr-pfilter="all">All (${all.length})</button>
        <button type="button" class="rr-pill-btn ${ui.plantFilter === 'due' ? 'on' : ''}" data-rr-pfilter="due">💧 Needs check</button>
        <button type="button" class="rr-pill-btn ${ui.plantFilter === 'whoopsies' ? 'on' : ''}" data-rr-pfilter="whoopsies">🩹 Whoopsies</button>
        ${rooms.map(r => `<button type="button" class="rr-pill-btn ${ui.plantFilter === 'room:' + r ? 'on' : ''}" data-rr-pfilter="room:${esc(r)}">📍 ${esc(r)}</button>`).join('')}
      </div>
      <input class="rr-in rr-search" type="search" placeholder="Find a leafy friend…" value="${esc(ui.search)}" data-rr-search>
    </div>

    <div class="rr-plants">
      ${shown.map(p => {
        const mood = plantMood(g, p, t);
        const isDue = mood.tone === 'due' || mood.tone === 'warn';
        return `<article class="rr-pcard">
          <button type="button" class="rr-pcard-open" data-rr-detail="${esc(p.id)}">
            <div class="rr-pcard-art">
              ${picture(p)}
              <span class="rr-pcard-mood rr-tag ${mood.tone}">${esc(mood.label)}</span>
            </div>
            <div class="rr-pcard-body">
              <h4>${esc(p.nickname || p.name)}</h4>
              <div class="rr-pcard-latin">${esc(p.nickname ? p.name : p.latin)}</div>
              ${p.location ? `<div class="rr-pcard-loc">${esc(p.location)}</div>` : ''}
            </div>
          </button>
          <div class="rr-pcard-foot">
            <button type="button" class="rr-btn sm rr-care-pill ${isDue ? 'rr-honey' : 'rr-sage'}" data-rr-open-care="${esc(p.id)}">💧 ${isDue ? 'Check soil' : 'Log care'}</button>
            <button type="button" class="rr-btn ico" data-rr-ruthy="${esc(p.id)}" title="Ask Ruthy about ${esc(p.nickname || p.name)}" aria-label="Ask Ruthy about ${esc(p.nickname || p.name)}">❧</button>
          </div>
        </article>`;
      }).join('') || `<div class="rr-empty" style="grid-column:1/-1">
        <div class="rr-empty-mark">❧</div>
        <h4>No leafy friends match that filter</h4>
        <p class="rr-sub">Try clearing the search or welcome a new plant to your windowsill.</p>
      </div>`}
    </div>`;
  }

  // ---------- Tab 3: Memories & Before/After Growth
  function renderMemories(g) {
    const t = STOCKHOLM_TODAY();
    const all = g.plants.map(p => resolvePlant(g, p)).filter(Boolean);
    const photoEntries = (g.entries || []).filter(e => e.photo);
    const plantsWithPhotos = all.filter(p => photoEntries.filter(e => e.plantId === p.id).length >= 2);

    if (!ui.comparePlant && plantsWithPhotos.length) ui.comparePlant = plantsWithPhotos[0].id;
    const cp = all.find(p => p.id === ui.comparePlant) || plantsWithPhotos[0] || null;
    const cPhotos = cp ? photoEntries.filter(e => e.plantId === cp.id).sort((a, b) => a.date.localeCompare(b.date)) : [];
    const before = cPhotos.find(e => e.id === ui.compareBefore) || cPhotos[0];
    const after = cPhotos.find(e => e.id === ui.compareAfter) || cPhotos[cPhotos.length - 1];
    const daysBetween = before && after ? Math.abs(Math.round(dayNum(after.date) - dayNum(before.date))) : 0;

    const prompt = GARDEN_PROMPTS[(Math.floor(dayNum(t)) + ui.promptOffset) % GARDEN_PROMPTS.length];
    const showPrompt = ui.promptHiddenDay !== t && all.length > 0;
    const entries = (g.entries || [])
      .filter(e => ui.memPlant === 'all' || e.plantId === ui.memPlant)
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date));

    return `<div class="rr-page-head">
      <div>
        <div class="rr-eyebrow">GROWTH &amp; KEEPSAKES</div>
        <h1>Little moments worth keeping</h1>
      </div>
      <button type="button" class="rr-btn rr-pri" data-rr-act="openStory">📸 Add photo or story</button>
    </div>

    ${showPrompt ? `<section class="rr-fika">
      <div class="rr-fika-stamp" aria-hidden="true">✿</div>
      <div class="rr-fika-copy">
        <div class="rr-fika-lbl">A little thing to notice</div>
        <h2>${esc(prompt.question)}</h2>
        <p>One photo or one quiet sentence is plenty.</p>
      </div>
      <div class="rr-fika-acts">
        <button type="button" class="rr-btn rr-pri sm" data-rr-act="openPromptStory">Keep this moment</button>
        <button type="button" class="rr-btn sm" data-rr-act="nextPrompt">Another</button>
        <button type="button" class="rr-btn sm" data-rr-act="hidePrompt">Not today</button>
      </div>
    </section>` : ''}

    <section class="rr-card">
      <div class="rr-card-h">
        <div>
          <h3>Before &amp; after growth</h3>
          <div class="rr-sub">Snap a photo from the same spot each month and slide to watch them stretch toward the light</div>
        </div>
        ${plantsWithPhotos.length > 1 ? `<select class="rr-sel" data-rr-bind="comparePlant">${plantsWithPhotos.map(p => `<option value="${esc(p.id)}" ${p.id === cp?.id ? 'selected' : ''}>${esc(p.nickname || p.name)}</option>`).join('')}</select>` : ''}
      </div>
      ${before && after && cPhotos.length >= 2 ? `
        <div class="rr-compare-frame" id="rrCompareFrame" style="--reveal:${ui.compareReveal}%">
          <img src="${esc(after.photo)}" alt="Now">
          <img class="rr-before" src="${esc(before.photo)}" alt="Then">
          <span class="rr-clbl then">Then · ${fmtDate(before.date)}</span>
          <span class="rr-clbl now">Now · ${fmtDate(after.date)}</span>
          <span class="rr-compare-line" aria-hidden="true"><b>↔</b></span>
        </div>
        <div style="max-width:540px;margin:0 auto;text-align:center">
          <input type="range" id="rrRevealRange" min="0" max="100" value="${ui.compareReveal}" style="width:100%;accent-color:var(--rr-green)" aria-label="Slide to compare earlier and newer photo">
          <div class="rr-sub">${daysBetween} days between these moments for <strong>${esc(cp.nickname || cp.name)}</strong></div>
        </div>
      ` : `<div class="rr-empty">
        <div class="rr-empty-mark">✿</div>
        <h4>Watch them grow over the seasons</h4>
        <p class="rr-sub" style="max-width:420px;margin:0 auto 14px">Add two photos of the same leafy friend to unlock your interactive before-and-after growth slider.</p>
        <button type="button" class="rr-btn rr-sage sm" data-rr-act="openStory">📸 Add your first photo</button>
      </div>`}
    </section>

    <section class="rr-card">
      <div class="rr-card-h">
        <div><h3>Plant stories (${entries.length})</h3></div>
        <select class="rr-sel" data-rr-bind="memPlant" aria-label="Filter stories by plant">
          <option value="all">All leafy friends</option>
          ${all.map(p => `<option value="${esc(p.id)}" ${ui.memPlant === p.id ? 'selected' : ''}>${esc(p.nickname || p.name)}</option>`).join('')}
        </select>
      </div>
      <div class="rr-stories">
        ${entries.map(e => `<article class="rr-story">
          ${e.photo ? `<img src="${esc(e.photo)}" alt="${esc(e.title)}" loading="lazy">` : ''}
          <div class="rr-story-b">
            <div style="display:flex;justify-content:space-between;gap:6px;align-items:center">
              <span class="rr-eyebrow">${esc(plantName(g, e.plantId) || 'Garden')}</span>
              <span class="rr-tag">${esc(e.tag || 'A little moment')}</span>
            </div>
            <h4>${esc(e.title)}</h4>
            ${e.text ? `<p class="rr-sub" style="margin:0;white-space:pre-wrap">${esc(e.text)}</p>` : ''}
            <div style="display:flex;justify-content:space-between;align-items:center;margin-top:auto;padding-top:10px;border-top:1px solid var(--rr-line)">
              <span class="rr-sub" style="font-size:12px">${fmtDate(e.date)}</span>
              <button type="button" class="rr-btn xs rr-dng" data-rr-del-entry="${esc(e.id)}">Remove</button>
            </div>
          </div>
        </article>`).join('') || `<div class="rr-empty" style="grid-column:1/-1">
          <div class="rr-empty-mark">❧</div>
          <h4>Your garden diary starts here</h4>
          <p class="rr-sub">Capture a new leaf, a root in water, or a sunny winter afternoon.</p>
        </div>`}
      </div>
    </section>`;
  }

  // ---------- Modals
  function renderModal(g) {
    if (!ui.modal) return '';
    const m = ui.modal;
    const t = STOCKHOLM_TODAY();
    const sIdx = currentSeasonIdx(t);
    const all = g.plants.map(p => resolvePlant(g, p)).filter(Boolean);

    if (m.kind === 'taskForm') {
      return `<div class="rr-modal-bg" data-rr-modal-bg>
        <div class="rr-modal" role="dialog" aria-modal="true" aria-label="Plan a garden task">
          <div class="rr-card-h">
            <div><div class="rr-eyebrow">GARDEN QUESTS</div><h3>Plan a garden task</h3></div>
            <button type="button" class="rr-modal-x" data-rr-act="closeModal" aria-label="Close">×</button>
          </div>
          <form data-rr-form="addTask" class="rr-list">
            <div class="rr-fld"><label>What would you like to do?</label>
              <input class="rr-in" name="title" placeholder="e.g. Repot Mona, give spring feed, wipe dusty leaves…" required maxlength="140">
            </div>
            <div class="rr-grid rr-g2">
              <div class="rr-fld"><label>Leafy friend (optional)</label>
                <select class="rr-sel" name="plantId">
                  <option value="">Whole garden</option>
                  ${all.map(p => `<option value="${esc(p.id)}">${esc(p.nickname || p.name)}</option>`).join('')}
                </select>
              </div>
              <div class="rr-fld"><label>Target date (optional)</label>
                <input class="rr-in" type="date" name="dueDate" value="${t}">
              </div>
            </div>
            <div class="rr-grid rr-g2">
              <div class="rr-fld"><label>Repeat rhythm</label>
                <select class="rr-sel" name="recurrence">
                  <option value="none">One-time</option>
                  <option value="weekly">Every week</option>
                  <option value="biweekly">Every 2 weeks</option>
                  <option value="monthly">Every month</option>
                  <option value="seasonal">Every season</option>
                </select>
              </div>
              <div class="rr-fld"><label>Supply to buy (1-tap Shopping List)</label>
                <input class="rr-in" name="supply" placeholder="e.g. Perlite, terracotta pot, neem oil" maxlength="80">
              </div>
            </div>
            <label style="display:inline-flex;align-items:center;gap:8px;font-size:13.5px;font-weight:550;cursor:pointer;margin:4px 0">
              <input type="checkbox" name="showOnCalendar" checked style="width:17px;height:17px;accent-color:var(--rr-green)"> Show on Familjeskärmen schedule
            </label>
            <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:8px">
              <button type="button" class="rr-btn" data-rr-act="closeModal">Cancel</button>
              <button type="submit" class="rr-btn rr-pri">Save garden task 🌿</button>
            </div>
          </form>
        </div>
      </div>`;
    }

    if (m.kind === 'bloom') {
      const pts = g.bloom?.points || 0;
      const season = SEASONS[sIdx];
      return `<div class="rr-modal-bg" data-rr-modal-bg>
        <div class="rr-modal" role="dialog" aria-modal="true" aria-label="Seasonal Bloom Jar">
          <div class="rr-card-h">
            <div><div class="rr-eyebrow">${season.symbol} ${season.swedish.toUpperCase()}</div><h3>${season.name} Bloom Jar</h3></div>
            <button type="button" class="rr-modal-x" data-rr-act="closeModal" aria-label="Close">×</button>
          </div>
          <div style="display:flex;align-items:center;gap:20px;margin-bottom:20px;padding:16px;border-radius:16px;background:var(--rr-white);border:1px solid var(--rr-line)">
            <div style="transform:scale(1.15);margin:4px 8px">${bloomJarSvg(pts)}</div>
            <div>
              <div class="rr-serif" style="font-size:23px">${pts} joyful moments this season</div>
              <p class="rr-sub" style="margin:5px 0 0">Every watering, checked-off quest, Plant Fika, and photo memory adds a new leaf or blossom. No broken streaks — just gentle rhythm.</p>
            </div>
          </div>
          <div class="rr-eyebrow" style="margin-bottom:10px">GARDEN MILESTONES</div>
          <div class="rr-badges">
            ${MILESTONES.map(ms => {
              const ok = ms.check(g);
              return `<div class="rr-milestone ${ok ? 'unlocked' : ''}">
                <span class="rr-milestone-ico">${ms.icon}</span>
                <div><strong style="font-size:14px">${esc(ms.title)}</strong><div class="rr-sub" style="font-size:12px">${esc(ms.desc)}</div></div>
              </div>`;
            }).join('')}
          </div>
        </div>
      </div>`;
    }

    if (m.kind === 'detail') {
      const p = resolvePlant(g, g.plants.find(x => x.id === m.plantId));
      if (!p) return '';
      const history = plantRecords(g, p.id);
      const mood = plantMood(g, p, t);
      const photos = (g.entries || []).filter(e => e.plantId === p.id && e.photo);
      return `<div class="rr-modal-bg" data-rr-modal-bg>
        <div class="rr-modal" role="dialog" aria-modal="true" aria-label="${esc(p.nickname || p.name)}">
          <div class="rr-card-h">
            <div style="display:flex;gap:16px;align-items:center">
              <div class="rr-thumb" style="width:74px;height:82px;border-radius:16px">${picture(p)}</div>
              <div>
                <span class="rr-tag ${mood.tone}">${esc(mood.label)}</span>
                <h3 style="margin:5px 0 2px">${esc(p.nickname || p.name)}</h3>
                <div class="rr-sub"><i>${esc(p.latin)}</i>${p.location ? ` · 📍 ${esc(p.location)}` : ''}${p.acquired ? ` · Home since ${fmtDate(p.acquired)}` : ''}</div>
              </div>
            </div>
            <button type="button" class="rr-modal-x" data-rr-act="closeModal" aria-label="Close">×</button>
          </div>
          ${p.personality ? `<div class="rr-sub" style="padding:12px 15px;border-radius:14px;background:var(--rr-linen);border:1px solid var(--rr-linen-line);margin-bottom:14px;font-style:italic">♡ “${esc(p.personality)}”</div>` : ''}
          <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px">
            <button type="button" class="rr-btn rr-pri sm" data-rr-open-care="${esc(p.id)}">💧 Log care / whoopsie</button>
            <button type="button" class="rr-btn rr-sage sm" data-rr-ruthy="${esc(p.id)}">❧ Ask Ruthy</button>
            <button type="button" class="rr-btn sm" data-rr-story-for="${esc(p.id)}">📸 Add photo</button>
            <button type="button" class="rr-btn sm" data-rr-shop="Soil / pot for ${esc(p.nickname || p.name)}">🛒 Add to Shop</button>
            <button type="button" class="rr-btn sm" data-rr-edit-plant="${esc(p.id)}">Edit</button>
          </div>
          <div class="rr-facts">
            <div class="rr-fact"><b>☀ LIGHT</b><p>${esc(p.light)}</p></div>
            <div class="rr-fact"><b>💧 WATER</b><p>${esc(p.water)}</p></div>
            <div class="rr-fact"><b>🪴 SOIL</b><p>${esc(p.soil)}</p></div>
            <div class="rr-fact"><b>${SEASONS[sIdx].symbol} THIS ${SEASONS[sIdx].name.toUpperCase()}</b><p>${esc(seasonalPlantTip(p, sIdx))}</p></div>
          </div>
          ${photos.length >= 2 ? `<button type="button" class="rr-btn rr-sage sm" data-rr-compare-plant="${esc(p.id)}" style="margin-bottom:14px">↔ Open Before &amp; After photos (${photos.length})</button>` : ''}
          <div class="rr-eyebrow" style="margin:12px 0 8px">CARE HISTORY (${history.length})</div>
          <div class="rr-list" style="max-height:190px;overflow:auto">
            ${history.slice(0, 15).map(l => `<div class="rr-row" style="padding:9px 13px;background:var(--rr-white)">
              <div><strong style="font-size:13.5px">${({ water: '💧 Watered', check: '✋ Still damp', feed: '✨ Fed', repot: '🪴 Repotted', attention: '🩹 Whoopsie' })[l.type] || l.type}</strong> · <span class="rr-sub" style="font-size:12px">${fmtDate(l.date)}</span>${l.note ? `<div class="rr-sub" style="font-size:12.5px">${esc(l.note)}</div>` : ''}</div>
              <button type="button" class="rr-btn xs" data-rr-undo-log="${esc(l.id)}">Undo</button>
            </div>`).join('') || '<div class="rr-sub">No care visits logged yet.</div>'}
          </div>
          <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--rr-line);display:flex;justify-content:flex-end">
            <button type="button" class="rr-btn xs rr-dng" data-rr-del-plant="${esc(p.id)}">Remove plant</button>
          </div>
        </div>
      </div>`;
    }

    if (m.kind === 'care') {
      const p = resolvePlant(g, g.plants.find(x => x.id === m.plantId));
      if (!p) return '';
      return `<div class="rr-modal-bg" data-rr-modal-bg>
        <div class="rr-modal" role="dialog" aria-modal="true" aria-label="Log care">
          <div class="rr-card-h">
            <div><div class="rr-eyebrow">CARE VISIT</div><h3>Visit ${esc(p.nickname || p.name)}</h3></div>
            <button type="button" class="rr-modal-x" data-rr-act="closeModal" aria-label="Close">×</button>
          </div>
          <p class="rr-sub" style="margin:0 0 14px">${esc(p.water)}</p>
          <form data-rr-form="logCare" data-plant-id="${esc(p.id)}" class="rr-list">
            <div class="rr-fld"><label>What happened?</label>
              <select class="rr-sel" name="type">
                <option value="water">💧 Watered thoroughly</option>
                <option value="check">✋ Still damp — check again in 2 days</option>
                <option value="feed">✨ Gave a little plant feed</option>
                <option value="repot">🪴 Repotted into a fresh pot</option>
                <option value="attention">🩹 Whoopsie! Needs attention (rescue mission)</option>
              </select>
            </div>
            <div class="rr-grid rr-g2">
              <div class="rr-fld"><label>Date</label><input class="rr-in" type="date" name="date" value="${t}" max="${t}" required></div>
              <div class="rr-fld"><label>Follow-up date (for whoopsie)</label><input class="rr-in" type="date" name="followUpDate" value="${addDaysIso(t, 3)}"></div>
            </div>
            <div class="rr-fld"><label>Note (required for whoopsie, optional otherwise)</label><textarea class="rr-ta" name="note" placeholder="A tiny new leaf, or brown tips / leaning stem…"></textarea></div>
            <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:8px">
              <button type="button" class="rr-btn" data-rr-act="closeModal">Cancel</button>
              <button type="submit" class="rr-btn rr-pri">Save care note ♡</button>
            </div>
          </form>
        </div>
      </div>`;
    }

    if (m.kind === 'fika') {
      const f = g.fika;
      const nextId = f?.ids?.find(id => !f.visited.includes(id));
      const p = nextId ? resolvePlant(g, g.plants.find(x => x.id === nextId)) : null;
      if (!p) {
        return `<div class="rr-modal-bg" data-rr-modal-bg>
          <div class="rr-modal" role="dialog" aria-modal="true" style="text-align:center">
            <div style="font-size:44px;margin-bottom:8px">☕🌿</div>
            <div class="rr-eyebrow">PLANT FIKA COMPLETE</div>
            <h3 style="margin:8px 0">Good company. A little more growing.</h3>
            <p class="rr-sub" style="max-width:400px;margin:0 auto">You made time for your leafy friends today — and added fresh blossoms to your Seasonal Bloom Jar.</p>
            <div style="display:flex;justify-content:center;gap:10px;margin-top:20px">
              <button type="button" class="rr-btn rr-sage" data-rr-act="openStory">Keep a memory</button>
              <button type="button" class="rr-btn rr-pri" data-rr-act="closeModal">Back to garden</button>
            </div>
          </div>
        </div>`;
      }
      const step = f.visited.length + 1;
      const due = needsSoilCheck(g, p, t);
      return `<div class="rr-modal-bg" data-rr-modal-bg>
        <div class="rr-modal" role="dialog" aria-modal="true" aria-label="Plant Fika">
          <div class="rr-card-h">
            <span class="rr-eyebrow">☕ PLANT FIKA · ${step} OF ${f.ids.length}</span>
            <button type="button" class="rr-modal-x" data-rr-act="closeModal" aria-label="Pause">×</button>
          </div>
          <div style="display:flex;gap:16px;align-items:center;margin-bottom:14px">
            <div class="rr-thumb" style="width:78px;height:86px;border-radius:18px">${picture(p)}</div>
            <div>
              <h3 style="margin:0 0 4px">Hello, ${esc(p.nickname || p.name)}.</h3>
              <div class="rr-sub" style="font-style:italic">${esc(p.personality || 'A leafy friend, glad to see you.')}</div>
            </div>
          </div>
          <p class="rr-sub" style="padding:12px 15px;border-radius:14px;background:var(--rr-linen);border:1px solid var(--rr-linen-line);margin:0 0 16px">${due ? esc(p.water) : 'No soil check due yet — simply enjoy a leaf or a quiet moment together.'}</p>
          <form data-rr-form="fikaStep" data-plant-id="${esc(p.id)}" class="rr-list">
            <div class="rr-fld"><label>How was your visit?</label>
              <select class="rr-sel" name="visit">
                ${due ? '<option value="water">💧 Checked &amp; watered</option><option value="check">✋ Still damp (check in 2 days)</option>' : ''}
                <option value="visit">♡ Just enjoying their company</option>
              </select>
            </div>
            <div class="rr-fld"><label>Notice anything lovely? (optional — becomes a memory)</label><input class="rr-in" name="observation" placeholder="A tiny new leaf reaching for the sun…"></div>
            <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:8px">
              <button type="submit" class="rr-btn rr-pri">${step === f.ids.length ? 'Finish Plant Fika ♡' : 'Save &amp; meet next friend →'}</button>
            </div>
          </form>
        </div>
      </div>`;
    }

    if (m.kind === 'plantForm') {
      const existing = m.plantId ? g.plants.find(x => x.id === m.plantId) : null;
      const allProfiles = [...PLANTS, ...(g.profiles || [])];
      return `<div class="rr-modal-bg" data-rr-modal-bg>
        <div class="rr-modal" role="dialog" aria-modal="true" aria-label="${existing ? 'Edit plant' : 'Welcome a new plant'}">
          <div class="rr-card-h">
            <div><div class="rr-eyebrow">YOUR LEAFY FAMILY</div><h3>${existing ? 'Edit plant' : 'Welcome a new plant'}</h3></div>
            <button type="button" class="rr-modal-x" data-rr-act="closeModal" aria-label="Close">×</button>
          </div>
          <form data-rr-form="savePlant" data-edit-id="${esc(existing?.id || '')}" class="rr-list">
            <div class="rr-grid rr-g2">
              <div class="rr-fld"><label>Plant species</label>
                <select class="rr-sel" name="baseId">
                  ${allProfiles.map(pr => `<option value="${esc(pr.id)}" ${(existing?.baseId || 'monstera') === pr.id ? 'selected' : ''}>${esc(pr.name)}</option>`).join('')}
                  <option value="general" ${existing?.baseId === 'general' ? 'selected' : ''}>Other / Ask Ruthy</option>
                </select>
              </div>
              <div class="rr-fld"><label>Custom species name (optional)</label><input class="rr-in" name="name" value="${esc(existing?.name || '')}" placeholder="Leave blank to use profile name"></div>
            </div>
            <div class="rr-grid rr-g2">
              <div class="rr-fld"><label>Nickname</label><input class="rr-in" name="nickname" value="${esc(existing?.nickname || '')}" placeholder="e.g. Mona, Pippa, Olivia…"></div>
              <div class="rr-fld"><label>Room / spot</label><input class="rr-in" name="location" value="${esc(existing?.location || '')}" placeholder="Living room window, Balcony…"></div>
            </div>
            <div class="rr-grid rr-g2">
              <div class="rr-fld"><label>Came home on (for anniversaries)</label><input class="rr-in" type="date" name="acquired" value="${esc(existing?.acquired || '')}" max="${t}"></div>
              <div class="rr-fld"><label>Portrait photo (optional)</label><input class="rr-in" type="file" name="photo" accept="image/jpeg,image/png,image/webp" style="padding-top:7px"></div>
            </div>
            <div class="rr-fld"><label>Little personality note</label><input class="rr-in" name="personality" value="${esc(existing?.personality || '')}" placeholder="Happiest with morning light and a little room to grow."></div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-top:8px">
              ${getRuthyKey() ? '<button type="button" class="rr-btn rr-sage sm" data-rr-act="ruthyProfile">❧ Let Ruthy look up species</button>' : '<span></span>'}
              <div style="display:flex;gap:10px">
                <button type="button" class="rr-btn" data-rr-act="closeModal">Cancel</button>
                <button type="submit" class="rr-btn rr-pri">${existing ? 'Save changes' : 'Add to garden 🌿'}</button>
              </div>
            </div>
          </form>
        </div>
      </div>`;
    }

    if (m.kind === 'storyForm') {
      return `<div class="rr-modal-bg" data-rr-modal-bg>
        <div class="rr-modal" role="dialog" aria-modal="true" aria-label="Keep a little moment">
          <div class="rr-card-h">
            <div><div class="rr-eyebrow">GARDEN DIARY</div><h3>${esc(m.heading || 'Keep a little moment')}</h3></div>
            <button type="button" class="rr-modal-x" data-rr-act="closeModal" aria-label="Close">×</button>
          </div>
          <form data-rr-form="saveStory" class="rr-list">
            <div class="rr-grid rr-g2">
              <div class="rr-fld"><label>Leafy friend</label><select class="rr-sel" name="plantId" required>${all.map(p => `<option value="${esc(p.id)}" ${m.plantId === p.id ? 'selected' : ''}>${esc(p.nickname || p.name)}</option>`).join('')}</select></div>
              <div class="rr-fld"><label>Date</label><input class="rr-in" type="date" name="date" value="${t}" max="${t}" required></div>
            </div>
            <div class="rr-grid rr-g2">
              <div class="rr-fld"><label>Title</label><input class="rr-in" name="title" value="${esc(m.prefillTitle || '')}" placeholder="A tiny new leaf…" required></div>
              <div class="rr-fld"><label>Tag</label><select class="rr-sel" name="tag"><option>A little moment</option><option>New leaf</option><option>First roots</option><option>Bloom</option><option>New arrival</option><option>Recovery</option></select></div>
            </div>
            <div class="rr-fld"><label>Photo (optional — powers Before &amp; After slider)</label><input class="rr-in" type="file" name="photo" accept="image/jpeg,image/png,image/webp" style="padding-top:7px"></div>
            <div class="rr-fld"><label>Your note</label><textarea class="rr-ta" name="text" placeholder="What made today worth remembering?"></textarea></div>
            <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:8px">
              <button type="button" class="rr-btn" data-rr-act="closeModal">Cancel</button>
              <button type="submit" class="rr-btn rr-pri">Save memory ♡</button>
            </div>
          </form>
        </div>
      </div>`;
    }
    return '';
  }

  // ---------- Ask Ruthy Drawer
  function renderRuthyDrawer(g) {
    if (!ui.ruthyOpen) return '';
    const hasKey = !!getRuthyKey();
    const all = g.plants.map(p => resolvePlant(g, p)).filter(Boolean);
    const ideas = ui.ruthyPlantId
      ? ['What should I check first?', 'Help with yellow leaves', 'Any seasonal care tips?']
      : ['What needs attention today?', 'Help me diagnose a whoopsie', 'Best winter care tips'];

    return `<div class="rr-drawer-bg" data-rr-drawer-bg>
      <aside class="rr-drawer" role="dialog" aria-modal="true" aria-label="Ask Ruthy">
        <header class="rr-drawer-h">
          <div><div class="rr-eyebrow">❧ AI PLANT COMPANION</div><strong>Ask Ruthy</strong></div>
          <div style="display:flex;gap:8px;align-items:center">
            ${hasKey ? '<button type="button" class="rr-btn xs" data-rr-act="resetRuthyKey">Key</button>' : ''}
            <button type="button" class="rr-modal-x" data-rr-act="closeRuthy" aria-label="Close">×</button>
          </div>
        </header>
        ${!hasKey ? `<div style="padding:22px">
          <h4 class="rr-serif" style="margin:0 0 8px;font-size:22px">Connect Ask Ruthy</h4>
          <p class="rr-sub" style="margin:0 0 14px">Paste your Rose &amp; Root access key once on this device to unlock AI plant advice &amp; photo diagnosis.</p>
          <form data-rr-form="saveRuthyKey" class="rr-list">
            <input class="rr-in" name="key" type="password" placeholder="Access key (16+ characters)" required>
            <button type="submit" class="rr-btn rr-pri">Connect Ruthy ❧</button>
          </form>
        </div>` : `
          <div style="padding:10px 16px;border-bottom:1px solid var(--rr-line);background:var(--rr-white)">
            <select class="rr-sel" data-rr-bind="ruthyPlantId" style="width:100%" aria-label="Ask about plant">
              <option value="">My whole garden</option>
              ${all.map(p => `<option value="${esc(p.id)}" ${ui.ruthyPlantId === p.id ? 'selected' : ''}>${esc(p.nickname || p.name)}</option>`).join('')}
            </select>
          </div>
          <div class="rr-chat-log" id="rrChatLog">
            ${ui.ruthyMsgs.length ? ui.ruthyMsgs.map(msg => `<div class="rr-msg ${msg.role}">${esc(msg.content)}</div>`).join('') : `
              <div class="rr-sub" style="padding:10px 4px">
                <strong class="rr-serif" style="color:var(--rr-ink);font-size:19px">Hello, I’m Ruthy ❧</strong><br>
                Ask about any plant, yellow leaves, pests, or attach a photo. I already know your garden’s care history.
                <div style="display:flex;flex-wrap:wrap;gap:7px;margin-top:14px">
                  ${ideas.map(q => `<button type="button" class="rr-btn rr-sage xs" data-rr-ruthy-q="${esc(q)}">${esc(q)}</button>`).join('')}
                </div>
              </div>`}
            ${ui.ruthyBusy ? '<div class="rr-msg assistant">Ruthy is looking at your leaves…</div>' : ''}
          </div>
          <form class="rr-drawer-f" data-rr-form="ruthyAsk">
            ${ui.ruthyPhoto ? `<div style="display:flex;align-items:center;gap:8px;font-size:12px"><img src="${esc(ui.ruthyPhoto)}" alt="" style="width:36px;height:36px;border-radius:8px;object-fit:cover"><span>${esc(ui.ruthyPhotoName || 'Photo attached')}</span><button type="button" class="rr-btn xs" data-rr-act="clearRuthyPhoto">Remove</button></div>` : ''}
            <textarea class="rr-ta" name="message" rows="2" placeholder="Ask about watering, yellow leaves, repotting…" required ${ui.ruthyBusy ? 'disabled' : ''}></textarea>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
              <label class="rr-btn sm" style="cursor:pointer">📷 Photo<input type="file" id="rrRuthyFile" accept="image/jpeg,image/png,image/webp" hidden></label>
              <button type="submit" class="rr-btn rr-pri sm" ${ui.ruthyBusy ? 'disabled' : ''}>Ask Ruthy</button>
            </div>
          </form>
        `}
      </aside>
    </div>`;
  }

  // ---------- Main Paint
  function paint() {
    const g = gstore.getState();
    const t = STOCKHOLM_TODAY();
    const all = g.plants.map(p => resolvePlant(g, p)).filter(Boolean);
    const dueCount = all.filter(p => needsSoilCheck(g, p, t)).length
      + (g.tasks || []).filter(x => !x.done).length
      + (g.logs || []).filter(l => l.type === 'attention' && !l.resolvedOn).length;

    const body = ui.tab === 'today' ? renderToday(g)
      : ui.tab === 'plants' ? renderPlants(g)
        : renderMemories(g);

    host.innerHTML = `<div class="rr-shell">
      <div class="rr-top-wrap">
        <header class="rr-top">
          <button type="button" class="rr-brand" data-rr-tab="today" aria-label="Rose and Root home">
            <span class="rr-brand-ico" aria-hidden="true">❧</span>
            <span>rose <i>&amp;</i> root</span>
          </button>
          <div class="rr-tabs" role="tablist" aria-label="Rose & Root sections">
            <button type="button" class="rr-tab ${ui.tab === 'today' ? 'on' : ''}" data-rr-tab="today">Today ${dueCount ? `<span class="rr-badge due">${dueCount}</span>` : ''}</button>
            <button type="button" class="rr-tab ${ui.tab === 'plants' ? 'on' : ''}" data-rr-tab="plants">My Plants <span class="rr-badge">${all.length}</span></button>
            <button type="button" class="rr-tab ${ui.tab === 'memories' ? 'on' : ''}" data-rr-tab="memories">Memories <span class="rr-badge">${(g.entries || []).length}</span></button>
          </div>
          <div class="rr-actions">
            <button type="button" class="rr-btn sm" data-rr-act="openAddPlant">+ Add plant</button>
            <button type="button" class="rr-btn rr-pri sm" data-rr-ruthy="">❧ Ask Ruthy</button>
          </div>
        </header>
      </div>
      ${body}
      ${renderModal(g)}
      ${renderRuthyDrawer(g)}
    </div>`;

    bindCompareSlider();
    const chat = host.querySelector('#rrChatLog');
    if (chat) chat.scrollTop = chat.scrollHeight;
  }

  function bindCompareSlider() {
    const frame = host.querySelector('#rrCompareFrame');
    const slider = host.querySelector('#rrRevealRange');
    if (!frame || !slider) return;
    const set = v => {
      ui.compareReveal = Math.max(0, Math.min(100, Math.round(Number(v))));
      slider.value = ui.compareReveal;
      frame.style.setProperty('--reveal', ui.compareReveal + '%');
    };
    slider.addEventListener('input', e => set(e.target.value));
    const drag = e => {
      const r = frame.getBoundingClientRect();
      set(((e.clientX - r.left) / Math.max(1, r.width)) * 100);
    };
    frame.addEventListener('pointerdown', e => { if (e.button !== 0) return; frame.setPointerCapture(e.pointerId); drag(e); });
    frame.addEventListener('pointermove', e => { if (frame.hasPointerCapture(e.pointerId)) drag(e); });
  }

  // ---------- Event Delegation (zero inline onclick)
  host.addEventListener('click', async e => {
    const tab = e.target.closest('[data-rr-tab]');
    if (tab) { ui.tab = tab.dataset.rrTab; paint(); host.scrollTop = 0; return; }

    const pf = e.target.closest('[data-rr-pfilter]');
    if (pf) { ui.plantFilter = pf.dataset.rrPfilter; return paint(); }

    const det = e.target.closest('[data-rr-detail]');
    if (det) { ui.modal = { kind: 'detail', plantId: det.dataset.rrDetail }; return paint(); }

    const careBtn = e.target.closest('[data-rr-open-care]');
    if (careBtn) { ui.modal = { kind: 'care', plantId: careBtn.dataset.rrOpenCare }; return paint(); }

    const editBtn = e.target.closest('[data-rr-edit-plant]');
    if (editBtn) { ui.modal = { kind: 'plantForm', plantId: editBtn.dataset.rrEditPlant }; return paint(); }

    const storyFor = e.target.closest('[data-rr-story-for]');
    if (storyFor) { ui.modal = { kind: 'storyForm', plantId: storyFor.dataset.rrStoryFor }; return paint(); }

    const cmpFor = e.target.closest('[data-rr-compare-plant]');
    if (cmpFor) { ui.comparePlant = cmpFor.dataset.rrComparePlant; ui.modal = null; ui.tab = 'memories'; return paint(); }

    const ruthyBtn = e.target.closest('[data-rr-ruthy]');
    if (ruthyBtn) {
      ui.ruthyPlantId = ruthyBtn.dataset.rrRuthy || '';
      ui.ruthyOpen = true;
      return paint();
    }

    const ruthyQ = e.target.closest('[data-rr-ruthy-q]');
    if (ruthyQ) {
      const ta = host.querySelector('[data-rr-form="ruthyAsk"] textarea');
      if (ta) { ta.value = ruthyQ.dataset.rrRuthyQ; ta.focus(); }
      return;
    }

    const qWater = e.target.closest('[data-rr-quick-water]');
    if (qWater) {
      const id = qWater.dataset.rrQuickWater;
      const pName = plantName(gstore.getState(), id) || 'Your plant';
      celebrateBtn(qWater);
      await gstore.logCare(id, { type: 'water' });
      toast(`${pName} says thanks for the drink! 🌿`);
      return paint();
    }

    const qDamp = e.target.closest('[data-rr-quick-damp]');
    if (qDamp) {
      const id = qDamp.dataset.rrQuickDamp;
      await gstore.logCare(id, { type: 'check' });
      toast('Still damp — we’ll check again in 2 days ✓');
      return paint();
    }

    const resW = e.target.closest('[data-rr-resolve]');
    if (resW) {
      celebrateBtn(resW);
      await gstore.resolveWhoopsie(resW.dataset.rrResolve, true);
      toast('Rescue mission complete! 🌿');
      return paint();
    }

    const undoL = e.target.closest('[data-rr-undo-log]');
    if (undoL) {
      await gstore.undoLog(undoL.dataset.rrUndoLog);
      toast('Care entry removed');
      return paint();
    }

    const togT = e.target.closest('[data-rr-toggle-task]');
    if (togT) {
      const { updated, spawned } = await gstore.toggleTask(togT.dataset.rrToggleTask);
      if (updated?.done) celebrateBtn(togT);
      if (updated?.showOnCalendar && onSyncTaskTodo) await onSyncTaskTodo(updated);
      if (spawned?.showOnCalendar && onSyncTaskTodo) await onSyncTaskTodo(spawned);
      toast(spawned ? `Done! Next one scheduled for ${shortDue(spawned.dueDate)} 🌿` : updated?.done ? 'Task checked off! 🌿' : 'Task reopened');
      return paint();
    }

    const delT = e.target.closest('[data-rr-del-task]');
    if (delT) {
      const id = delT.dataset.rrDelTask;
      await gstore.deleteTask(id);
      if (onRemoveTaskTodo) await onRemoveTaskTodo(id);
      toast('Task removed');
      return paint();
    }

    const adoptQ = e.target.closest('[data-rr-adopt-quest]');
    if (adoptQ) {
      const q = SEASONS[currentSeasonIdx()].quests.find(x => x.id === adoptQ.dataset.rrAdoptQuest);
      if (q) {
        const task = await gstore.addTask({ title: q.title, supply: q.supply || '', recurrence: q.recurrence || 'none', questId: q.id });
        celebrateBtn(adoptQ);
        toast('Added to your Garden Quests 🌿');
        if (task.showOnCalendar && onSyncTaskTodo) await onSyncTaskTodo(task);
        paint();
      }
      return;
    }

    const disQ = e.target.closest('[data-rr-dismiss-quest]');
    if (disQ) { await gstore.dismissQuest(disQ.dataset.rrDismissQuest); return paint(); }

    const shopBtn = e.target.closest('[data-rr-shop]');
    if (shopBtn && onAddShopping) {
      await onAddShopping(shopBtn.dataset.rrShop);
      celebrateBtn(shopBtn);
      return;
    }

    const delP = e.target.closest('[data-rr-del-plant]');
    if (delP) {
      const pName = plantName(gstore.getState(), delP.dataset.rrDelPlant);
      if (!confirm(`Remove ${pName} from Rose & Root?`)) return;
      await gstore.deletePlant(delP.dataset.rrDelPlant);
      ui.modal = null;
      toast(`${pName} removed`);
      return paint();
    }

    const delE = e.target.closest('[data-rr-del-entry]');
    if (delE) {
      if (!confirm('Delete this plant memory?')) return;
      await gstore.deleteEntry(delE.dataset.rrDelEntry);
      toast('Memory deleted');
      return paint();
    }

    if (e.target.matches('[data-rr-modal-bg]')) { ui.modal = null; return paint(); }
    if (e.target.matches('[data-rr-drawer-bg]')) { ui.ruthyOpen = false; return paint(); }

    const actBtn = e.target.closest('[data-rr-act]');
    if (!actBtn) return;
    const act = actBtn.dataset.rrAct;
    if (act === 'closeModal') { ui.modal = null; return paint(); }
    if (act === 'closeRuthy') { ui.ruthyOpen = false; return paint(); }
    if (act === 'openBloom') { ui.modal = { kind: 'bloom' }; return paint(); }
    if (act === 'openTaskModal') { ui.modal = { kind: 'taskForm' }; return paint(); }
    if (act === 'openAddPlant') { ui.modal = { kind: 'plantForm', plantId: '' }; return paint(); }
    if (act === 'openStory') { ui.modal = { kind: 'storyForm', plantId: '' }; return paint(); }
    if (act === 'openPromptStory') {
      const pr = GARDEN_PROMPTS[(Math.floor(dayNum(STOCKHOLM_TODAY())) + ui.promptOffset) % GARDEN_PROMPTS.length];
      ui.modal = { kind: 'storyForm', heading: pr.question, prefillTitle: pr.title };
      return paint();
    }
    if (act === 'nextPrompt') { ui.promptOffset++; return paint(); }
    if (act === 'hidePrompt') { ui.promptHiddenDay = STOCKHOLM_TODAY(); return paint(); }
    if (act === 'toggleDoneTasks') { ui.showDoneTasks = !ui.showDoneTasks; return paint(); }
    if (act === 'startFika') {
      const f = await gstore.startFika();
      if (!f) return toast('Add a plant first to start Plant Fika');
      ui.modal = { kind: 'fika' };
      return paint();
    }
    if (act === 'clearRuthyPhoto') { ui.ruthyPhoto = ''; ui.ruthyPhotoName = ''; return paint(); }
    if (act === 'resetRuthyKey') { setRuthyKey(''); ui.ruthyMsgs = []; return paint(); }
    if (act === 'ruthyProfile') {
      const nameIn = host.querySelector('[data-rr-form="savePlant"] input[name="name"]');
      const qName = (nameIn?.value || '').trim();
      if (!qName) return toast('Type a species name in "Custom species name" first');
      actBtn.disabled = true;
      actBtn.textContent = 'Asking Ruthy…';
      try {
        const res = await suggestPlantProfile(gstore.getState(), qName);
        if (res?.profile) {
          await gstore.saveCustomProfile(res.profile);
          toast(`Ruthy created a care profile for ${res.profile.name}! 🌿`);
          paint();
          const sel = host.querySelector('[data-rr-form="savePlant"] select[name="baseId"]');
          if (sel) sel.value = res.profile.id;
        }
      } catch (err) {
        toast(err?.message || 'Could not look up species', true);
      } finally {
        actBtn.disabled = false;
      }
    }
  });

  host.addEventListener('change', async e => {
    const el = e.target;
    if (el.id === 'rrRuthyFile') {
      const f = el.files?.[0];
      el.value = '';
      if (!f) return;
      try {
        ui.ruthyPhoto = await resizePhotoFile(f, 1000, 0.72);
        ui.ruthyPhotoName = f.name;
        paint();
      } catch (err) { toast(err.message, true); }
      return;
    }
    if (el.dataset.rrBind) {
      ui[el.dataset.rrBind] = el.value;
      if (el.dataset.rrBind === 'ruthyPlantId') ui.ruthyMsgs = [];
      paint();
    }
  });

  host.addEventListener('input', e => {
    if (e.target.hasAttribute('data-rr-search')) {
      const pos = e.target.selectionStart;
      ui.search = e.target.value;
      paint();
      const next = host.querySelector('[data-rr-search]');
      if (next) { next.focus(); try { next.setSelectionRange(pos, pos); } catch {} }
    }
  });

  host.addEventListener('submit', async e => {
    const form = e.target.closest('[data-rr-form]');
    if (!form) return;
    e.preventDefault();
    const kind = form.dataset.rrForm;
    const fd = new FormData(form);

    if (kind === 'addTask') {
      const title = String(fd.get('title') || '').trim();
      if (!title) return;
      const dueDate = String(fd.get('dueDate') || '');
      const showOnCalendar = !!fd.get('showOnCalendar') && !!dueDate;
      const task = await gstore.addTask({
        title,
        plantId: String(fd.get('plantId') || ''),
        dueDate,
        recurrence: String(fd.get('recurrence') || 'none'),
        supply: String(fd.get('supply') || ''),
        showOnCalendar,
      });
      if (task.showOnCalendar && onSyncTaskTodo) await onSyncTaskTodo(task);
      celebrateBtn(form.querySelector('button[type="submit"]'));
      if (ui.modal?.kind === 'taskForm') ui.modal = null;
      toast(showOnCalendar ? 'Task added & synced to Family Calendar 🌿' : 'Task added to Rose & Root 🌿');
      return paint();
    }

    if (kind === 'logCare') {
      const plantId = form.dataset.plantId;
      const type = String(fd.get('type') || 'water');
      const note = String(fd.get('note') || '').trim();
      if (type === 'attention' && !note) return toast('Describe what happened for the rescue mission', true);
      await gstore.logCare(plantId, {
        type,
        date: String(fd.get('date') || STOCKHOLM_TODAY()),
        note,
        followUpDate: String(fd.get('followUpDate') || ''),
      });
      celebrateBtn(form.querySelector('button[type="submit"]'));
      ui.modal = null;
      toast(type === 'attention' ? 'Rescue mission logged 🩹' : 'Care logged! Your Bloom Jar grew 🌿');
      return paint();
    }

    if (kind === 'fikaStep') {
      const plantId = form.dataset.plantId;
      const visit = String(fd.get('visit') || 'visit');
      const obs = String(fd.get('observation') || '');
      const { completed } = await gstore.recordFikaVisit(plantId, visit, obs);
      if (completed) celebrateBtn(form.querySelector('button[type="submit"]'));
      return paint();
    }

    if (kind === 'savePlant') {
      const editId = form.dataset.editId || '';
      const baseId = String(fd.get('baseId') || 'monstera');
      const prof = [...PLANTS, ...(gstore.getState().profiles || [])].find(x => x.id === baseId);
      const customName = String(fd.get('name') || '').trim();
      const file = fd.get('photo');
      let photo;
      if (file && file.size > 0) {
        try { photo = await resizePhotoFile(file, 760, 0.74); }
        catch (err) { return toast(err.message, true); }
      }
      const data = {
        baseId,
        name: customName || prof?.name || 'Leafy friend',
        nickname: String(fd.get('nickname') || '').trim() || (!editId ? (PERSONALITIES[baseId]?.[0] || '') : ''),
        personality: String(fd.get('personality') || '').trim() || (!editId ? (PERSONALITIES[baseId]?.[1] || '') : ''),
        location: String(fd.get('location') || '').trim(),
        acquired: String(fd.get('acquired') || ''),
        checks: prof?.checks?.slice() || [7, 5, 9, 12],
      };
      if (photo !== undefined) data.photo = photo;
      else if (!editId) data.photo = '';
      await gstore.savePlant(data, editId);
      ui.modal = null;
      toast(editId ? 'Plant updated ✓' : `${data.nickname || data.name} welcomed to the garden 🌿`);
      return paint();
    }

    if (kind === 'saveStory') {
      const file = fd.get('photo');
      let photo = '';
      if (file && file.size > 0) {
        try { photo = await resizePhotoFile(file, 760, 0.74); }
        catch (err) { return toast(err.message, true); }
      }
      const plantId = String(fd.get('plantId') || '');
      await gstore.saveEntry({
        plantId,
        date: String(fd.get('date') || STOCKHOLM_TODAY()),
        title: String(fd.get('title') || 'A little moment').trim(),
        tag: String(fd.get('tag') || 'A little moment'),
        text: String(fd.get('text') || '').trim(),
        photo,
      });
      ui.modal = null;
      ui.tab = 'memories';
      toast('Memory tucked into your garden ♡');
      return paint();
    }

    if (kind === 'saveRuthyKey') {
      try {
        setRuthyKey(String(fd.get('key') || ''));
        toast('Ask Ruthy connected! ❧');
        paint();
      } catch (err) { toast(err.message, true); }
      return;
    }

    if (kind === 'ruthyAsk') {
      const msg = String(fd.get('message') || '').trim();
      if (!msg || ui.ruthyBusy) return;
      const history = ui.ruthyMsgs.slice(-8);
      const img = ui.ruthyPhoto || null;
      ui.ruthyMsgs.push({ role: 'user', content: msg });
      ui.ruthyPhoto = '';
      ui.ruthyPhotoName = '';
      ui.ruthyBusy = true;
      paint();
      try {
        const res = await askRuthy(gstore.getState(), { message: msg, history, plantId: ui.ruthyPlantId, image: img });
        ui.ruthyMsgs.push({ role: 'assistant', content: res.answer });
      } catch (err) {
        ui.ruthyMsgs.push({ role: 'assistant', content: err?.message || 'Something went wrong. Please try again.' });
      } finally {
        ui.ruthyBusy = false;
        paint();
      }
    }
  });

  return { open, applyExternalTaskCheck };
}
