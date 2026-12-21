// Ekonomi-vy för Familjeskärmen: PIN-lås, privatläge (dölj belopp), 5 flikar, grafer,
// 3-stegs månadsguide, 1-klicks regler, CSV-import & JSON-backup.
import './ekonomi.css';
import {
  CAT_SV, BUDGET_CATS, ALL_EDIT_CATS, PALETTE, MONTHLY_TASKS, DEFAULT_ONEOFF_TASKS,
} from './defaults.js';
import { simForecastPath } from './categorize.js';
import { hasPin, setPin, verifyPin, clearPin } from './pin.js';
import { EK_PHASES, parseEkSource } from './schedule.js';
import { createFinanceStore } from './store.js';

const EK_IDLE_MS = 2 * 60e3;
const fmt = n => Math.round(Number(n) || 0).toLocaleString('sv-SE') + ' kr';
const fmtSigned = n => {
  const v = Math.round(Number(n) || 0);
  return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toLocaleString('sv-SE') + ' kr';
};
const amt = (txt, cls = '') => `<span class="ek-amt ${cls}">${txt}</span>`;

export function mountFinanceView(host, appStore, { toast, icon, esc, onMonthly, onOneoff, onLoaded }) {
  const fstore = createFinanceStore(appStore);

  // UI-state (överlever omritningar inom Ekonomi-vyn)
  const ui = {
    mode: hasPin() ? 'locked' : 'setup1', // 'setup1' | 'setup2' | 'locked' | 'shared-only' | 'unlocked'
    pinBuf: '',
    pinFirst: '',
    pinErr: '',
    blur: false,
    tab: 'today', // 'today' | 'budget' | 'wealth' | 'shared' | 'tx'
    budgetSub: 'flow', // 'flow' | 'subs' | 'sim'
    wealthSub: 'forecast', // 'forecast' | 'avanza' | 'loans'
    playMonth: '2026-12',
    budgetMonth: 'ALL_AVG',
    subFilter: 'all',
    txQuery: '',
    txSrc: '',
    txCat: '',
    homeVal: 2400000,
    sim: { din: 45, sub: 300, tel: 200, shp: 25 },
    dropPct: 30,
    csMo: 10000,
    csPct: 70,
    fc: { save: 14500, ret: 7, buf: 40000, strategy: 'safe' },
    shared: { broadband: 249, food: 3500, pct: 45 },
    modal: null, // null | { kind: 'wizard', step: 1, csvMsgs: [], recHtml: '' } | { kind: 'rule', tx }
    loaded: false,
    loading: false,
  };

  let idleTimer = null;
  function clearIdle() { clearTimeout(idleTimer); idleTimer = null; }
  function resetAutoLock() {
    clearIdle();
    if (ui.mode === 'unlocked') {
      idleTimer = setTimeout(() => {
        if (ui.mode === 'unlocked') {
          lock();
          toast('Ekonomi låstes automatiskt efter inaktivitet');
        }
      }, EK_IDLE_MS);
    }
  }

  function lock() {
    clearIdle();
    ui.mode = hasPin() ? 'locked' : 'setup1';
    ui.pinBuf = '';
    ui.pinFirst = '';
    ui.pinErr = '';
    ui.modal = null;
    if (!host.hidden) paint();
  }

  let loadPromise = null;
  async function ensureLoaded() {
    if (ui.loaded) return;
    if (loadPromise) return loadPromise;
    ui.loading = true;
    loadPromise = (async () => {
      const st = await fstore.load();
      ui.homeVal = st.snap.property.default_estimated_value || 2000000;
      const totIn = (st.snap.profile?.monthly_net_salary || 30000) + (st.snap.profile?.partner_monthly_share || 0);
      const totBud = Object.values(st.budget).reduce((a, b) => a + b, 0);
      ui.fc.save = Math.max(5000, Math.min(25000, Math.round((totIn - totBud) / 500) * 500));
      ui.loaded = true;
      if (onLoaded) Promise.resolve(onLoaded(st)).catch(err => console.warn('ek onLoaded', err));
    })();
    try { await loadPromise; } finally {
      ui.loading = false;
      loadPromise = null;
    }
  }

  async function open() {
    ui.mode = hasPin() ? 'locked' : 'setup1';
    ui.pinBuf = '';
    ui.pinFirst = '';
    ui.pinErr = '';
    paint();
    await ensureLoaded();
    paint();
  }

  // Tangentbordsstöd för PIN på desktop
  function onKeydown(e) {
    if (host.hidden) return;
    if (ui.mode === 'locked' || ui.mode === 'setup1' || ui.mode === 'setup2') {
      if (/^[0-9]$/.test(e.key)) { e.preventDefault(); pushDigit(e.key); }
      else if (e.key === 'Backspace') { e.preventDefault(); ui.pinBuf = ui.pinBuf.slice(0, -1); ui.pinErr = ''; paint(); }
      else if (e.key === 'Escape') { ui.pinBuf = ''; ui.pinErr = ''; paint(); }
    } else if (ui.mode === 'unlocked') {
      resetAutoLock();
      if (e.key === 'Escape' && ui.modal) { ui.modal = null; paint(); }
    }
  }
  document.addEventListener('keydown', onKeydown);
  host.addEventListener('pointerdown', () => { if (ui.mode === 'unlocked') resetAutoLock(); }, { passive: true });

  async function pushDigit(d) {
    if (ui.pinBuf.length >= 4) return;
    ui.pinBuf += d;
    ui.pinErr = '';
    paint();
    if (ui.pinBuf.length < 4) return;

    const code = ui.pinBuf;
    if (ui.mode === 'setup1') {
      ui.pinFirst = code;
      ui.pinBuf = '';
      ui.mode = 'setup2';
      paint();
      return;
    }
    if (ui.mode === 'setup2') {
      if (code !== ui.pinFirst) {
        ui.pinErr = 'PIN-koderna matchade inte — börja om';
        ui.pinBuf = '';
        ui.pinFirst = '';
        ui.mode = 'setup1';
        paint(true);
        return;
      }
      await setPin(code);
      ui.pinBuf = '';
      ui.pinFirst = '';
      ui.mode = 'unlocked';
      resetAutoLock();
      toast('PIN sparad på den här enheten ✓');
      await ensureLoaded();
      paint();
      return;
    }
    if (ui.mode === 'locked') {
      const ok = await verifyPin(code);
      if (ok) {
        ui.pinBuf = '';
        ui.pinErr = '';
        ui.mode = 'unlocked';
        resetAutoLock();
        await ensureLoaded();
        paint();
      } else {
        ui.pinBuf = '';
        ui.pinErr = 'Fel PIN-kod — försök igen';
        paint(true);
      }
    }
  }

  // ---------- Hjälpfunktioner för aggregering & SVG-grafer
  function swedAgg(st) {
    const sw = st.txs.filter(t => t.src === 'Swedbank');
    const months = {};
    const cats = {};
    for (const t of sw) {
      const m = t.d.slice(0, 7);
      if (!months[m]) months[m] = {};
      months[m][t.c] = (months[m][t.c] || 0) + t.a;
      cats[t.c] = (cats[t.c] || 0) + t.a;
    }
    return { sw, months, cats };
  }

  function donutHtml(id, items, totalLabel) {
    const tot = items.reduce((a, b) => a + b.value, 0) || 1;
    const R = 72;
    const C = 2 * Math.PI * R;
    let offset = 0;
    const slices = items.map((it, idx) => {
      const pct = it.value / tot;
      const len = pct * C;
      const col = it.color || PALETTE[idx % PALETTE.length];
      const s = { ...it, pct, len, offset, col };
      offset += len;
      return s;
    });
    const svg = `<svg viewBox="0 0 200 200" data-donut="${id}" data-total-label="${esc(totalLabel)}" data-total-val="${esc(fmt(tot))}">
      <circle cx="100" cy="100" r="${R}" fill="none" stroke="var(--ek-soft)" stroke-width="24" />
      ${slices.map((s, i) => `<circle class="ek-arc" data-idx="${i}" data-lbl="${esc(s.label.slice(0, 18))}" data-val="${esc(fmt(s.value))}" data-pct="${(s.pct * 100).toFixed(1)}%" cx="100" cy="100" r="${R}" fill="none" stroke="${s.col}" stroke-width="24" stroke-dasharray="${Math.max(0, s.len - 1.5).toFixed(2)} ${C.toFixed(2)}" stroke-dashoffset="${(-s.offset).toFixed(2)}" transform="rotate(-90 100 100)" style="cursor:pointer;transition:stroke-width .15s" />`).join('')}
      <text class="d-lbl" x="100" y="90" text-anchor="middle" fill="var(--mut)" font-size="11" font-weight="650">${esc(totalLabel)}</text>
      <text class="d-val ek-amt" x="100" y="112" text-anchor="middle" fill="var(--fg)" font-size="15.5" font-weight="800">${esc(fmt(tot))}</text>
      <text class="d-pct" x="100" y="130" text-anchor="middle" fill="var(--mut)" font-size="11">100%</text>
    </svg>`;
    const leg = `<div class="ek-legend" data-donut-leg="${id}">${slices.map((s, i) => `
      <div class="ek-leg-row" data-idx="${i}">
        <span class="ek-leg-l"><span class="ek-leg-dot" style="background:${s.col}"></span><span>${esc(s.label)}</span></span>
        <span><strong class="ek-amt">${esc(fmt(s.value))}</strong> <span class="ek-sub">(${(s.pct * 100).toFixed(0)}%)</span></span>
      </div>`).join('')}</div>`;
    return `<div class="ek-donut-wrap">${svg}${leg}</div>`;
  }

  function bindDonuts() {
    host.querySelectorAll('svg[data-donut]').forEach(svg => {
      const id = svg.dataset.donut;
      const leg = host.querySelector(`[data-donut-leg="${id}"]`);
      const lbl = svg.querySelector('.d-lbl');
      const val = svg.querySelector('.d-val');
      const pct = svg.querySelector('.d-pct');
      const arcs = [...svg.querySelectorAll('.ek-arc')];
      const focus = idx => {
        arcs.forEach((a, i) => a.setAttribute('stroke-width', i === idx ? '29' : '24'));
        if (idx === null || !arcs[idx]) {
          lbl.textContent = svg.dataset.totalLabel;
          val.textContent = svg.dataset.totalVal;
          pct.textContent = '100%';
        } else {
          const a = arcs[idx];
          lbl.textContent = a.dataset.lbl;
          val.textContent = a.dataset.val;
          pct.textContent = a.dataset.pct;
        }
      };
      arcs.forEach(a => {
        const i = +a.dataset.idx;
        a.addEventListener('mouseenter', () => focus(i));
        a.addEventListener('click', () => focus(i));
        a.addEventListener('mouseleave', () => focus(null));
      });
      leg?.querySelectorAll('.ek-leg-row').forEach(r => {
        const i = +r.dataset.idx;
        r.addEventListener('mouseenter', () => focus(i));
        r.addEventListener('click', () => focus(i));
        r.addEventListener('mouseleave', () => focus(null));
      });
    });
  }

  function sankeySvg(budget, profile) {
    const sal = profile?.monthly_net_salary || 30000;
    const partner = profile?.partner_monthly_share || 5000;
    const partnerLbl = profile?.partner_name || 'Sambo';
    const totIn = Math.max(1, sal + partner);
    const fixed = (budget.Housing_Debt || 0) + (budget.Bills_Telecom || 0) + (budget.Subscriptions_Digital || 0);
    const food = (budget.Groceries || 0) + (budget.Dining_FoodOut || 0);
    const life = (budget.Entertainment_Gaming || 0) + (budget.Transport || 0) + (budget.Sports_Fitness || 0)
      + (budget.Health_PersonalCare || 0) + (budget.Shopping_Electronics || 0) + (budget.Home_Furnishing || 0)
      + (budget.Clothing_Style || 0) + (budget.Travel || 0);
    const save = Math.max(0, totIn - fixed - food - life);
    const W = 620, H = 228, scale = 166 / totIn;
    const hSal = sal * scale, hPartner = partner * scale;
    const outs = [
      { label: 'Fasta & Abonnemang', val: fixed, col: '#6366f1' },
      { label: 'Mat (Butik + Ute)', val: food, col: '#f59e0b' },
      { label: 'Vardag, Resor & Hem', val: life, col: '#ec4899' },
      { label: 'Spar / Kredit / Buffert', val: save, col: '#10b981' },
    ];
    const ribbon = (x1, y1a, y1b, x2, y2a, y2b, col) => {
      const mx = (x1 + x2) / 2;
      return `<path d="M${x1},${y1a} C${mx},${y1a} ${mx},${y2a} ${x2},${y2a} L${x2},${y2b} C${mx},${y2b} ${mx},${y1b} ${x1},${y1b} Z" fill="${col}" fill-opacity="0.28" />`;
    };
    const midY0 = 26;
    let outY = 14, midCur = midY0;
    const outSvg = outs.map(o => {
      const h = Math.max(6, o.val * scale);
      const r = ribbon(292, midCur, midCur + h, 430, outY, outY + h, o.col);
      const bar = `<rect x="430" y="${outY}" width="12" height="${h}" rx="4" fill="${o.col}" />
        <text x="450" y="${outY + h / 2 - 2}" fill="var(--fg)" font-size="11.5" font-weight="700">${o.label}</text>
        <text x="450" y="${outY + h / 2 + 12}" fill="var(--mut)" font-size="11" class="ek-amt">${fmt(o.val)} (${Math.round(o.val / totIn * 100)}%)</text>`;
      midCur += h;
      outY += h + 11;
      return r + bar;
    }).join('');
    const salY = 20, partnerY = salY + hSal + 12;
    return `<div class="ek-svgbox"><svg viewBox="0 0 ${W} ${H}">
      ${ribbon(142, salY, salY + hSal, 280, midY0, midY0 + hSal, '#10b981')}
      ${ribbon(142, partnerY, partnerY + hPartner, 280, midY0 + hSal, midY0 + hSal + hPartner, '#06b6d4')}
      <rect x="130" y="${salY}" width="12" height="${hSal}" rx="4" fill="#10b981" />
      <text x="122" y="${salY + hSal / 2 - 2}" text-anchor="end" fill="var(--fg)" font-size="12" font-weight="700">Nettolön</text>
      <text x="122" y="${salY + hSal / 2 + 13}" text-anchor="end" fill="var(--mut)" font-size="11" class="ek-amt">${fmt(sal)}</text>
      <rect x="130" y="${partnerY}" width="12" height="${hPartner}" rx="4" fill="#06b6d4" />
      <text x="122" y="${partnerY + hPartner / 2 - 1}" text-anchor="end" fill="var(--fg)" font-size="11.5" font-weight="700">${esc(partnerLbl)} del</text>
      <text x="122" y="${partnerY + hPartner / 2 + 12}" text-anchor="end" fill="var(--mut)" font-size="10.5" class="ek-amt">${fmt(partner)}</text>
      <rect x="280" y="${midY0}" width="12" height="${hSal + hPartner}" rx="4" fill="var(--ek-blue)" />
      <text x="286" y="${midY0 - 7}" text-anchor="middle" fill="var(--fg)" font-size="11" font-weight="750" class="ek-amt">${fmt(totIn)}</text>
      ${outSvg}
    </svg></div>`;
  }

  // ---------- Render: PIN-låsskärm
  function renderLock(shake = false) {
    const title = ui.mode === 'setup1' ? 'Välj en 4-siffrig PIN'
      : ui.mode === 'setup2' ? 'Upprepa din PIN-kod'
        : 'Ekonomi är låst';
    const sub = ui.mode === 'setup1'
      ? 'Skyddar dina personliga saldon, aktier och transaktioner på familjens surfplatta. Låses automatiskt efter 2 min.'
      : ui.mode === 'setup2'
        ? 'Knappa in samma 4 siffror en gång till för att spara lokalt på den här enheten.'
        : 'Ange din 4-siffriga PIN-kod för att se hela ekonomin.';
    const dots = [0, 1, 2, 3].map(i => `<span class="ek-dot ${i < ui.pinBuf.length ? 'on' : ''}"></span>`).join('');
    return `<div class="ek-lock-wrap">
      <div class="ek-lock-card">
        <div class="ek-lock-ico">${icon('shield')}</div>
        <h2>${title}</h2>
        <p class="ek-lock-sub">${sub}</p>
        <div class="ek-dots ${shake ? 'shake' : ''}" aria-label="${ui.pinBuf.length} av 4 siffror inmatade">${dots}</div>
        <div class="ek-pin-err" role="alert">${esc(ui.pinErr)}</div>
        <div class="ek-keypad">
          ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button type="button" class="ek-key" data-ek-digit="${n}">${n}</button>`).join('')}
          <button type="button" class="ek-key fn" data-ek-pin-clear>Rensa</button>
          <button type="button" class="ek-key" data-ek-digit="0">0</button>
          <button type="button" class="ek-key fn" data-ek-pin-back aria-label="Sudda">⌫</button>
        </div>
      </div>
    </div>`;
  }

  // ---------- Render: Flik 1 — Idag & Månad
  function renderToday(st) {
    const s = st.snap;
    const prof = s.profile || {};
    const totIn = (prof.monthly_net_salary || 30000) + (prof.partner_monthly_share || 0);
    const isEmpty = st.txs.length === 0 && s.avanza.securities_value === 0 && s.cash.swedbank_privatkonto_available === 0;
    const cash = s.cash.swedbank_privatkonto_available + (s.cash.avanza_savings_est || 0);
    const liq = s.avanza.securities_value + cash;
    const debt = s.loans.mortgage.total + s.loans.csn.balance + s.loans.avanza_margin.balance;
    const nw = ui.homeVal + liq - debt;
    const totBud = Object.values(st.budget).reduce((a, b) => a + b, 0);
    const surplus = Math.max(0, totIn - totBud);
    const { cats } = swedAgg(st);
    const dinAvg = Math.round(Math.max(0, -(cats.Dining_FoodOut || 0)) / 12);
    const dinGoal = st.budget.Dining_FoodOut || 3500;
    const fixedEst = (st.budget.Housing_Debt || 0) + (st.budget.Bills_Telecom || 0);

    const bufPct = Math.min(100, Math.max(0, cash / 40000 * 100));
    const dash = (251.3 * (1 - bufPct / 100)).toFixed(1);
    const bufCol = bufPct >= 100 ? 'var(--ek-green)' : bufPct >= 40 ? 'var(--ek-amber)' : 'var(--ek-red)';

    const mChecks = (st.tasks.monthly && st.tasks.monthly[ui.playMonth]) || {};
    const doneCnt = MONTHLY_TASKS.filter(t => mChecks[t.id]).length;
    const pct = Math.round(doneCnt / MONTHLY_TASKS.length * 100);
    const oChecks = st.tasks.oneoff || {};
    const oneOffList = prof.oneoff_tasks?.length ? prof.oneoff_tasks : DEFAULT_ONEOFF_TASKS;

    let lastPhase = '';
    const mRows = MONTHLY_TASKS.map(t => {
      const hdr = t.phase !== lastPhase ? `<div class="ek-phase">${t.phase}</div>` : '';
      lastPhase = t.phase;
      const done = !!mChecks[t.id];
      return `${hdr}<label class="ek-row chk ${done ? 'done' : ''}">
        <div style="display:flex;gap:10px;align-items:flex-start">
          <input type="checkbox" data-ek-mchk="${t.id}" ${done ? 'checked' : ''} style="margin-top:3px;width:18px;height:18px;accent-color:var(--ek-green);flex:none">
          <div><div style="font-weight:650;${done ? 'text-decoration:line-through' : ''}">${esc(t.title)}</div><div class="ek-sub">${esc(t.detail)}</div></div>
        </div>
        <span class="ek-tag ${done ? 'green' : ''}">${done ? 'Klart' : 'Att göra'}</span>
      </label>`;
    }).join('');

    const oRows = oneOffList.map(t => {
      const done = !!oChecks[t.id];
      return `<label class="ek-row chk ${done ? 'done' : ''}">
        <div style="display:flex;gap:10px;align-items:flex-start">
          <input type="checkbox" data-ek-ochk="${t.id}" ${done ? 'checked' : ''} style="margin-top:3px;width:18px;height:18px;accent-color:var(--ek-green);flex:none">
          <div><div style="font-weight:650;${done ? 'text-decoration:line-through' : ''}">${esc(t.title)}</div><div class="ek-sub">${esc(t.detail)}</div></div>
        </div>
        <span class="ek-tag ${done ? 'green' : t.sev}">${done ? 'Klart' : t.due}</span>
      </label>`;
    }).join('');

    const months = ['2026-12', '2027-01', '2027-02', '2027-03', '2027-04', '2027-05', '2027-06'];

    return `${isEmpty ? `<div class="ek-alert info" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px">
        <div><strong>Kom igång på 1 klick:</strong> Ingen ekonomidata är inläst än. Läs in din exporterade backup-fil (JSON) eller dra in Swedbank/Avanza CSV!</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="ek-btn ek-pri" data-ek-act="triggerBackupIn">${icon('upload')}Importera backup (JSON)</button>
          <button type="button" class="ek-btn" data-ek-tab="tx">Gå till CSV-import</button>
        </div>
      </div>` : ''}

      <section class="ek-hero">
        <div>
          <div class="ek-kicker">Nettoförmögenhet · ${esc(s.as_of_date || 'Idag')}</div>
          <div class="ek-hero-val">${amt(fmt(nw))}</div>
          <div class="ek-sub">Vid BRF ${amt(fmt(ui.homeVal))} · Likvid netto (exkl. BRF): ${amt(fmtSigned(liq - debt))}</div>
          <div class="ek-hero-stats">
            <div class="ek-stat-pill"><span>Likvida tillgångar</span><strong class="ek-green">${amt(fmt(liq))}</strong></div>
            <div class="ek-stat-pill"><span>Totala skulder</span><strong class="ek-red">${amt(fmt(debt))}</strong></div>
            <div class="ek-stat-pill"><span>Planerat överskott</span><strong class="ek-blue">${amt(fmt(surplus) + '/mån')}</strong></div>
          </div>
        </div>
        <div class="ek-ring-box">
          <svg viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="40" fill="none" stroke="var(--ek-soft)" stroke-width="10" />
            <circle cx="50" cy="50" r="40" fill="none" stroke="${bufCol}" stroke-width="10" stroke-linecap="round" stroke-dasharray="251.3" stroke-dashoffset="${dash}" transform="rotate(-90 50 50)" />
            <text x="50" y="54" text-anchor="middle" fill="var(--fg)" font-size="18" font-weight="800">${Math.round(bufPct)}%</text>
          </svg>
          <div>
            <div class="ek-kicker">Buffertmål 40k</div>
            <div style="font-size:20px;font-weight:800;margin:2px 0">${amt(fmt(cash))}</div>
            <div class="ek-sub">${cash >= 40000 ? 'Full buffert uppnådd!' : `Kvar: ${amt(fmt(40000 - cash))}`}</div>
          </div>
        </div>
      </section>

      <div class="ek-grid ek-g3">
        <div class="ek-card">
          <div class="ek-tag red">Prioritet 1 · Q1 2027</div>
          <h3 style="margin:8px 0 4px">Släck Avanza-krediten</h3>
          <div style="font-size:22px;font-weight:800;margin-bottom:6px" class="ek-red">${amt(fmt(s.loans.avanza_margin.balance))}</div>
          <p class="ek-sub" style="margin:0">Dyraste skulden &amp; 1,26× hävstång i 100% AI/tech. Betalas ner helt på ~3 månader med nytt överskott.</p>
        </div>
        <div class="ek-card">
          <div class="ek-tag amber">Prioritet 2 · Vardag</div>
          <h3 style="margin:8px 0 4px">Halvera Mat ute &amp; Kiosk</h3>
          <div style="font-size:22px;font-weight:800;margin-bottom:6px" class="ek-amber">${dinAvg > 0 ? amt(`${fmt(dinAvg).replace(' kr', '')} → ${fmt(dinGoal)}`) : amt(`Mål: ${fmt(dinGoal)}/mån`)}</div>
          <p class="ek-sub" style="margin:0">Största läckan i vardagskonsumtionen. Kapar tiotusentals kronor per år utan att kännas snålt.</p>
        </div>
        <div class="ek-card">
          <div class="ek-tag green">Prioritet 3 · Q2–Q4</div>
          <h3 style="margin:8px 0 4px">40k Buffert + 70% Index</h3>
          <div style="font-size:22px;font-weight:800;margin-bottom:6px" class="ek-green">1-vägs sparande</div>
          <p class="ek-sub" style="margin:0">Lämna 15k bottenplatta på Privatkonto. Bygg 40k buffert, skicka sedan 70% Global Index / 30% spets.</p>
        </div>
      </div>

      <div class="ek-grid ek-g2">
        <section class="ek-card">
          <div class="ek-card-h">
            <div><h3>Månadsrutin (${doneCnt}/${MONTHLY_TASKS.length})</h3><div class="ek-sub">${pct}% klart för ${ui.playMonth}</div></div>
            <div style="display:flex;gap:6px;align-items:center">
              <select class="ek-sel" data-ek-bind="playMonth" aria-label="Välj månad">
                ${months.map(m => `<option value="${m}" ${m === ui.playMonth ? 'selected' : ''}>${m}</option>`).join('')}
              </select>
              <button type="button" class="ek-btn sm" data-ek-act="clearMonthChk">Rensa</button>
            </div>
          </div>
          <div class="ek-track" style="margin-bottom:14px"><div class="ek-fill" style="width:${pct}%;background:${pct === 100 ? 'var(--ek-green)' : 'var(--ek-blue)'}"></div></div>
          <div class="ek-list">${mRows}</div>
        </section>

        <div class="ek-grid" style="align-content:start">
          <section class="ek-card">
            <div class="ek-card-h"><h3>Fasta datum varje månad</h3><button type="button" class="ek-btn sm ek-pri" data-ek-act="openWizard">✨ Månadsguide</button></div>
            <div class="ek-list">
              <div class="ek-row"><div><strong>25:e · Lön + delad boendedel</strong><div class="ek-sub">Nettolön ${amt(fmt(prof.monthly_net_salary || 30000))} + ${esc(prof.partner_name || 'Sambo')} ${amt(fmt(prof.partner_monthly_share || 0))}</div></div><span class="ek-tag green">${amt('+' + fmt(totIn))}</span></div>
              <div class="ek-row"><div><strong>25:e · Skicka överskott direkt</strong><div class="ek-sub">Behåll 15 000 kr kvar efter räkningar</div></div><span class="ek-tag blue">${amt('−' + fmt(surplus))}</span></div>
              <div class="ek-row"><div><strong>28–30:e · Autogiro &amp; räkningar</strong><div class="ek-sub">Bolån, BRF, CSN, el, telekom &amp; försäkring</div></div><span class="ek-tag amber">${amt('~' + fmt(fixedEst))}</span></div>
            </div>
          </section>

          <section class="ek-card">
            <div class="ek-card-h"><h3>Årskalender &amp; Engångsåtgärder</h3><span class="ek-sub">Bockas av en gång</span></div>
            <div class="ek-list">${oRows}</div>
          </section>
        </div>
      </div>`;
  }

  // ---------- Render: Flik 2 — Budget, Abonnemang & Simulator
  function renderBudget(st) {
    const { sw, months, cats } = swedAgg(st);
    const mKeys = Object.keys(months).sort().reverse();
    if (ui.budgetMonth !== 'ALL_AVG' && !mKeys.includes(ui.budgetMonth)) ui.budgetMonth = 'ALL_AVG';

    const subs = st.subscriptions || [];
    const active = subs.filter(s => s.status === 'active');
    const kept = active.filter(s => !s.simCancel);
    const simCut = active.filter(s => s.simCancel);
    const checkOrEnd = subs.filter(s => s.status === 'check' || s.status === 'ending');
    const cancelled = subs.filter(s => s.status === 'cancelled' || s.status === 'ending');

    let body = '';
    if (ui.budgetSub === 'flow') {
      const spendList = BUDGET_CATS.map(c => ({ label: CAT_SV[c], value: Math.max(0, -(cats[c] || 0)) })).sort((a, b) => b.value - a.value);
      const top7 = spendList.slice(0, 7);
      const restVal = spendList.slice(7).reduce((a, b) => a + b.value, 0);
      if (restVal > 0) top7.push({ label: 'Övriga kategorier', value: restVal, color: '#64748b' });

      const isAvg = ui.budgetMonth === 'ALL_AVG';
      let totAct = 0, totBud = 0;
      const budRows = BUDGET_CATS.map(k => {
        const act = isAvg ? Math.max(0, -(cats[k] || 0)) / 12 : Math.max(0, -((months[ui.budgetMonth] && months[ui.budgetMonth][k]) || 0));
        const bud = st.budget[k] || 0;
        totAct += act;
        totBud += bud;
        const pct = bud > 0 ? act / bud * 100 : 0;
        const col = pct > 105 ? 'var(--ek-red)' : pct > 85 ? 'var(--ek-amber)' : 'var(--ek-green)';
        const diff = bud - act;
        return `<tr>
          <td><strong>${CAT_SV[k]}</strong></td>
          <td class="num">${amt(fmt(act))}</td>
          <td class="num"><input type="number" class="ek-in mini" data-ek-bud="${k}" value="${bud}" step="50" aria-label="Budget ${CAT_SV[k]}"></td>
          <td style="min-width:110px"><div class="ek-track"><div class="ek-fill" style="width:${Math.min(100, pct).toFixed(1)}%;background:${col}"></div></div><div class="ek-sub">${Math.round(pct)}%</div></td>
          <td class="num ${diff >= 0 ? 'ek-green' : 'ek-red'}">${amt(fmtSigned(diff))}</td>
        </tr>`;
      }).join('');

      // Alerts
      const alerts = [];
      subs.filter(s => s.status === 'check').forEach(s => alerts.push({ sev: 'red', badge: 'Gmail-fynd!', title: `${s.name} (${fmt(s.monthly)}/mån)`, desc: s.note }));
      [['spotify', 'Spotify'], ['pris nyckelkund', 'Swedbank Nyckelkund'], ['netflix', 'Netflix'], ['tele2', 'Tele2']].forEach(([key, label]) => {
        const ms = sw.filter(t => t.a < 0 && t.m.toLowerCase().includes(key)).sort((a, b) => a.d.localeCompare(b.d));
        if (ms.length >= 2) {
          const f = -ms[0].a, l = -ms[ms.length - 1].a;
          if (l > f * 1.08 && l - f >= 5) {
            alerts.push({ sev: 'amber', badge: 'Prishöjning', title: `${label}: ${fmt(f)} → ${fmt(l)} (+${Math.round((l - f) / f * 100)}%)`, desc: `Senaste dragning ${ms[ms.length - 1].d}.` });
          }
        }
      });
      const ck = sw.filter(t => t.a < 0 && t.m.toLowerCase().includes('circle k'));
      if (ck.length >= 15) alerts.push({ sev: 'amber', badge: 'Småläcka', title: `Circle K: ${ck.length} köp = ${fmt(ck.reduce((a, b) => a - b.a, 0))}`, desc: 'Vardagsvana som är lätt att halvera.' });
      const foodora = sw.filter(t => t.a < 0 && t.m.toLowerCase().includes('foodora'));
      if (foodora.length >= 10) alerts.push({ sev: 'red', badge: 'Delivery', title: `Foodora: ${foodora.length} beställningar = ${fmt(foodora.reduce((a, b) => a - b.a, 0))}`, desc: 'Halvering sparar ~3 000 kr/år direkt.' });

      const m26 = Object.keys(months).filter(m => m >= '2026-01').sort();
      const maxF = Math.max(1000, ...m26.map(m => Math.max(-(months[m].Dining_FoodOut || 0), -(months[m].Groceries || 0))));
      const foodBars = m26.map(m => {
        const d = -(months[m].Dining_FoodOut || 0), g = -(months[m].Groceries || 0);
        return `<div class="ek-bcol" title="${m}: Mat ute ${Math.round(d)} kr | Matbutik ${Math.round(g)} kr">
          <div class="ek-bpair">
            <div class="ek-bar" style="height:${(d / maxF * 100).toFixed(1)}%;background:var(--ek-amber)"></div>
            <div class="ek-bar" style="height:${(g / maxF * 100).toFixed(1)}%;background:var(--ek-green)"></div>
          </div><div class="ek-blbl">${m.slice(5)}</div></div>`;
      }).join('');

      const prof = st.snap.profile || {};
      const totIn = (prof.monthly_net_salary || 30000) + (prof.partner_monthly_share || 0);
      body = `<div class="ek-grid ek-g2">
        <section class="ek-card"><div class="ek-card-h"><h3>Pengarnas flöde (Månadsplan)</h3><span class="ek-sub">Nettolön + ${esc(prof.partner_name || 'Sambo')}</span></div>${sankeySvg(st.budget, prof)}</section>
        <section class="ek-card"><div class="ek-card-h"><h3>Utgiftsfördelning (12 mån)</h3><span class="ek-sub">Tryck/hovra på tårtbit</span></div>${donutHtml('spend', top7, '12 mån brutto')}</section>
      </div>
      <section class="ek-card">
        <div class="ek-card-h">
          <div><h3>Budget vs Utfall</h3><div class="ek-sub">Ändra budget direkt i rutorna — sparas automatiskt</div></div>
          <select class="ek-sel" data-ek-bind="budgetMonth" aria-label="Välj period">
            <option value="ALL_AVG" ${ui.budgetMonth === 'ALL_AVG' ? 'selected' : ''}>Alla 12 mån (snitt/mån)</option>
            ${mKeys.map(m => `<option value="${m}" ${m === ui.budgetMonth ? 'selected' : ''}>${m}</option>`).join('')}
          </select>
        </div>
        <div class="ek-tscroll"><table class="ek-tbl">
          <thead><tr><th>Kategori</th><th class="num">Utfall</th><th class="num">Budget</th><th>Status</th><th class="num">Diff</th></tr></thead>
          <tbody>${budRows}<tr class="sum"><td>Summa budget</td><td class="num">${amt(fmt(totAct))}</td><td class="num">${amt(fmt(totBud))}</td><td><span class="ek-tag green">Kvar: ${amt(fmt(totIn - totBud))}</span></td><td class="num ${totBud - totAct >= 0 ? 'ek-green' : 'ek-red'}">${amt(fmtSigned(totBud - totAct))}</td></tr></tbody>
        </table></div>
      </section>
      <div class="ek-grid ek-g2">
        <section class="ek-card">
          <div class="ek-card-h"><h3>Prishöjnings- &amp; Läckageradar</h3><span class="ek-tag amber">${alerts.length} fynd</span></div>
          <div class="ek-list">${alerts.length ? alerts.map(a => `<div class="ek-row"><div><strong>${esc(a.title)}</strong><div class="ek-sub">${esc(a.desc)}</div></div><span class="ek-tag ${a.sev}">${esc(a.badge)}</span></div>`).join('') : '<div class="ek-sub">Inga aktiva varningar just nu.</div>'}</div>
        </section>
        <section class="ek-card">
          <div class="ek-card-h"><h3>Mat ute (gul) vs Matbutik (grön)</h3><span class="ek-sub">Per månad 2026</span></div>
          <div class="ek-bars">${foodBars || '<div class="ek-sub">Importera Swedbank CSV för stapeldiagram.</div>'}</div>
        </section>
      </div>`;
    } else if (ui.budgetSub === 'subs') {
      const activeMo = active.reduce((a, b) => a + b.monthly, 0);
      const keptMo = kept.reduce((a, b) => a + b.monthly, 0);
      const cutMo = simCut.reduce((a, b) => a + b.monthly, 0);
      const savedMo = cancelled.reduce((a, b) => a + b.monthly, 0);
      const digMo = active.filter(s => ['Streaming', 'AI & Moln', 'Streaming & Shopping', 'Gaming'].includes(s.category)).reduce((a, b) => a + b.monthly, 0);
      const fv10 = cutMo > 0 ? cutMo * ((Math.pow(1 + 0.07 / 12, 120) - 1) / (0.07 / 12)) : 0;

      const shown = subs.filter(s => ui.subFilter === 'all'
        || (ui.subFilter === 'active' && s.status === 'active')
        || (ui.subFilter === 'attention' && (s.status === 'check' || s.status === 'ending'))
        || (ui.subFilter === 'cancelled' && s.status === 'cancelled'));

      const badge = s => s.status === 'active' && s.simCancel ? '<span class="ek-tag amber">Simulerat avslut</span>'
        : s.status === 'active' ? '<span class="ek-tag green">Aktiv</span>'
          : s.status === 'check' ? '<span class="ek-tag red">Kräver koll!</span>'
            : s.status === 'ending' ? '<span class="ek-tag amber">Upphör snart</span>'
              : '<span class="ek-tag">Avslutad</span>';

      body = `<div class="ek-grid ek-g4">
        <div class="ek-kpi"><div class="ek-kpi-lbl">Aktiva abonnemang</div><div class="ek-kpi-val ek-blue">${amt(fmt(keptMo) + '/mån')}</div><div class="ek-kpi-sub">${amt(fmt(keptMo * 12) + '/år')} (${kept.length} st)</div></div>
        <div class="ek-kpi"><div class="ek-kpi-lbl">Digitalt vs Telekom/Bank</div><div class="ek-kpi-val">${amt(fmt(digMo) + '/mån')}</div><div class="ek-kpi-sub">Digitalt ${amt(fmt(digMo * 12) + '/år')} · Övr ${amt(fmt((activeMo - digMo) * 12) + '/år')}</div></div>
        <div class="ek-kpi"><div class="ek-kpi-lbl">Kräver koll / Upphör</div><div class="ek-kpi-val ek-amber">${checkOrEnd.length} st</div><div class="ek-kpi-sub">${esc(checkOrEnd.map(x => x.name.split(' ')[0]).join(' · ') || 'Inga aktiva')}</div></div>
        <div class="ek-kpi"><div class="ek-kpi-lbl">Redan kapat i år</div><div class="ek-kpi-val ek-green">${amt(fmt(savedMo) + '/mån')}</div><div class="ek-kpi-sub">≈ ${amt(fmt(savedMo * 12) + '/år')} sparat!</div></div>
      </div>
      ${cutMo > 0 ? `<div class="ek-alert good"><strong>Simulerat avslut (${simCut.length} st):</strong> Sparar <strong>${amt(fmt(cutMo) + '/mån')} (${amt(fmt(cutMo * 12) + '/år')})</strong> — på 10 år (7%) blir det <strong>${amt(fmt(fv10))}</strong>!</div>` : ''}
      <section class="ek-card">
        <div class="ek-card-h">
          <div><h3>Alla abonnemang (Swedbank + Gmail)</h3><div class="ek-sub">Simulera avslut för att se 10-årseffekten</div></div>
          <select class="ek-sel" data-ek-bind="subFilter" aria-label="Filtrera abonnemang">
            <option value="all" ${ui.subFilter === 'all' ? 'selected' : ''}>Alla (${subs.length})</option>
            <option value="active" ${ui.subFilter === 'active' ? 'selected' : ''}>Aktiva (${active.length})</option>
            <option value="attention" ${ui.subFilter === 'attention' ? 'selected' : ''}>Kräver koll (${checkOrEnd.length})</option>
            <option value="cancelled" ${ui.subFilter === 'cancelled' ? 'selected' : ''}>Avslutade (${subs.filter(s => s.status === 'cancelled').length})</option>
          </select>
        </div>
        <div class="ek-tscroll"><table class="ek-tbl">
          <thead><tr><th>Tjänst &amp; Anteckning</th><th>Kategori</th><th class="num">Kr/mån</th><th class="num">Kr/år</th><th>Status / Nästa</th><th>Betalsätt</th><th>Åtgärd</th></tr></thead>
          <tbody>${shown.map(s => `<tr style="${s.simCancel ? 'opacity:.55' : ''}">
            <td><strong>${esc(s.name)}</strong><div class="ek-sub">${esc(s.note || '')}</div></td>
            <td><span class="ek-tag">${esc(s.category)}</span></td>
            <td class="num"><strong>${amt(fmt(s.monthly))}</strong></td>
            <td class="num">${amt(fmt(s.monthly * 12))}</td>
            <td>${badge(s)}<div class="ek-sub">${esc(s.next_date)}</div></td>
            <td class="ek-sub">${esc(s.payment)}</td>
            <td>${s.status === 'active'
              ? `<button type="button" class="ek-btn sm ${s.simCancel ? '' : 'ek-dng'}" data-ek-sub-tog="${esc(s.id)}">${s.simCancel ? 'Ångra' : 'Simulera avslut'}</button>`
              : s.status === 'check'
                ? `<button type="button" class="ek-btn sm" data-ek-sub-done="${esc(s.id)}">Markera avslutad</button>` : '—'}</td>
          </tr>`).join('')}</tbody>
        </table></div>
      </section>
      <section class="ek-card">
        <div class="ek-card-h"><h3>Lägg till abonnemang</h3></div>
        <form class="ek-grid ek-g4" data-ek-form="addSub" style="align-items:end">
          <div class="ek-fld"><label>Namn</label><input class="ek-in" name="name" placeholder="T.ex. iCloud+" required></div>
          <div class="ek-fld"><label>Kr/mån</label><input class="ek-in" name="monthly" type="number" step="1" placeholder="99" required></div>
          <div class="ek-fld"><label>Kategori</label><select class="ek-sel" name="category"><option>Streaming</option><option>AI &amp; Moln</option><option>Telekom</option><option>Försäkring &amp; Bank</option><option>Gaming</option><option>Sport &amp; Träning</option><option>Boende</option></select></div>
          <button type="submit" class="ek-btn ek-pri">+ Lägg till</button>
        </form>
      </section>`;
    } else {
      const dinMo = Math.max(0, -(cats.Dining_FoodOut || 0)) / 12;
      const shopMo = (Math.max(0, -(cats.Shopping_Electronics || 0)) + Math.max(0, -(cats.Entertainment_Gaming || 0))) / 12;
      const mo = dinMo * ui.sim.din / 100 + ui.sim.sub + ui.sim.tel + shopMo * ui.sim.shp / 100;
      const r = 0.07 / 12;
      const fv10 = mo * ((Math.pow(1 + r, 120) - 1) / r);
      body = `<div class="ek-grid ek-g2">
        <section class="ek-card">
          <div class="ek-card-h"><h3>Sparsimulator</h3><span class="ek-sub">Dra i reglagen och se 10-årseffekten</span></div>
          <div class="ek-list">
            <div class="ek-fld"><label><span>Minska Mat ute / Foodora / Kiosk</span><strong>${ui.sim.din}%</strong></label><input type="range" class="ek-range" min="0" max="75" step="5" value="${ui.sim.din}" data-ek-sim="din"></div>
            <div class="ek-fld"><label><span>Kapa digitala abonnemang</span><strong>${ui.sim.sub} kr/mån</strong></label><input type="range" class="ek-range" min="0" max="1000" step="50" value="${ui.sim.sub}" data-ek-sim="sub"></div>
            <div class="ek-fld"><label><span>Telekom / Bank optimering</span><strong>${ui.sim.tel} kr/mån</strong></label><input type="range" class="ek-range" min="0" max="500" step="25" value="${ui.sim.tel}" data-ek-sim="tel"></div>
            <div class="ek-fld"><label><span>Minska Elektronik &amp; Gaming</span><strong>${ui.sim.shp}%</strong></label><input type="range" class="ek-range" min="0" max="60" step="5" value="${ui.sim.shp}" data-ek-sim="shp"></div>
          </div>
        </section>
        <section class="ek-card" style="display:flex;flex-direction:column;justify-content:center;gap:14px">
          <div class="ek-kpi"><div class="ek-kpi-lbl">Frigjort per månad</div><div class="ek-kpi-val ek-green">${amt(fmt(mo) + '/mån')}</div></div>
          <div class="ek-kpi"><div class="ek-kpi-lbl">Frigjort per år</div><div class="ek-kpi-val ek-blue">${amt(fmt(mo * 12) + '/år')}</div></div>
          <div class="ek-kpi"><div class="ek-kpi-lbl">Investerat 10 år (7%/år ränta-på-ränta)</div><div class="ek-kpi-val ek-cyan">${amt(fmt(fv10))}</div></div>
        </section>
      </div>`;
    }

    return `<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px">
      <div class="ek-seg" role="tablist">
        <button type="button" class="${ui.budgetSub === 'flow' ? 'on' : ''}" data-ek-bsub="flow">Budget &amp; Flöde</button>
        <button type="button" class="${ui.budgetSub === 'subs' ? 'on' : ''}" data-ek-bsub="subs">Abonnemang (${active.length})</button>
        <button type="button" class="${ui.budgetSub === 'sim' ? 'on' : ''}" data-ek-bsub="sim">Sparsimulator</button>
      </div>
    </div>${body}`;
  }

  // ---------- Render: Flik 3 — Avanza, 10-årsprognos & Lån
  function renderWealth(st) {
    const s = st.snap;
    let body = '';
    if (ui.wealthSub === 'forecast') {
      const paySafe = ui.fc.strategy === 'safe';
      const np = simForecastPath(s, { monthlySurplus: ui.fc.save, annualRet: ui.fc.ret, bufTarget: ui.fc.buf, homeVal: ui.homeVal, paySafe });
      const op = simForecastPath(s, { monthlySurplus: 8660, annualRet: ui.fc.ret, bufTarget: ui.fc.buf, homeVal: ui.homeVal, paySafe: false });
      const diff10 = np.series[120].nw - op.series[120].nw;

      const W = 680, H = 250, pL = 62, pR = 18, pT = 16, pB = 30;
      const maxY = Math.max(2400000, np.series[120].nw * 1.08);
      const xP = m => pL + (m / 120) * (W - pL - pR);
      const yP = v => pT + (1 - Math.max(0, v) / maxY) * (H - pT - pB);
      const path = (arr, fn) => arr.map((p, i) => `${i === 0 ? 'M' : 'L'}${xP(p.m).toFixed(1)},${yP(fn(p)).toFixed(1)}`).join(' ');
      const area = path(np.series, p => p.nw) + ` L${xP(120).toFixed(1)},${yP(0).toFixed(1)} L${xP(0).toFixed(1)},${yP(0).toFixed(1)} Z`;

      const yrPts = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(y => {
        const p = np.series[y * 12];
        return `<circle class="ek-fpt" data-y="${y}" data-nw="${esc(fmt(p.nw))}" data-av="${esc(fmt(p.avEq))}" data-cash="${esc(fmt(p.cash))}" data-debt="${esc(fmt(p.mort + p.csn + p.avLoan))}" cx="${xP(y * 12).toFixed(1)}" cy="${yP(p.nw).toFixed(1)}" r="6" fill="#4f7cff" stroke="var(--solid)" stroke-width="2" style="cursor:pointer"/>`;
      }).join('');

      const diffAlert = diff10 > 0
        ? `<div class="ek-alert good">Med <strong>${amt(fmt(ui.fc.save) + '/mån')}</strong> blir du <strong class="ek-green">+${amt(fmt(diff10))} rikare om 10 år</strong> (Nettoförmögenhet <strong>${amt(fmt(np.series[120].nw))}</strong> vs ${amt(fmt(op.series[120].nw))} vid gamla takten).</div>`
        : diff10 < 0
          ? `<div class="ek-alert warn">Med <strong>${amt(fmt(ui.fc.save) + '/mån')}</strong> blir skillnaden <strong>${amt(fmtSigned(diff10))} om 10 år</strong> (Nettoförmögenhet <strong>${amt(fmt(np.series[120].nw))}</strong> vs ${amt(fmt(op.series[120].nw))} vid gamla takten).</div>`
          : `<div class="ek-alert info">Med <strong>${amt(fmt(ui.fc.save) + '/mån')}</strong> landar du på <strong>samma nettoförmögenhet om 10 år</strong> (<strong>${amt(fmt(np.series[120].nw))}</strong>).</div>`;
      body = `<div class="ek-grid ek-g4">
        <div class="ek-kpi"><div class="ek-kpi-lbl">Avanza-kredit 0 kr</div><div class="ek-kpi-val ek-green">${paySafe ? (np.ms.credit0 || 'Ej släckt') : 'Behålls'}</div></div>
        <div class="ek-kpi"><div class="ek-kpi-lbl">Full buffert (${fmt(ui.fc.buf)})</div><div class="ek-kpi-val ek-cyan">${paySafe ? (np.ms.bufFull || '>10 år') : 'Ej prio'}</div></div>
        <div class="ek-kpi"><div class="ek-kpi-lbl">500 000 kr på Avanza</div><div class="ek-kpi-val ek-blue">${np.ms.av500k || '>10 år'}</div></div>
        <div class="ek-kpi"><div class="ek-kpi-lbl">1 000 000 kr netto</div><div class="ek-kpi-val ek-amber">${np.ms.nw1m || '>10 år'}</div></div>
      </div>
      ${diffAlert}
      <div class="ek-grid ek-g2">
        <section class="ek-card">
          <div class="ek-card-h"><h3>10-årsprognos</h3><span class="ek-sub">Tryck/hovra på punkterna</span></div>
          <div class="ek-svgbox"><svg viewBox="0 0 ${W} ${H}">
            <defs><linearGradient id="ekNwGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#4f7cff" stop-opacity="0.30"/><stop offset="100%" stop-color="#4f7cff" stop-opacity="0.01"/></linearGradient></defs>
            ${[0, 0.25, 0.5, 0.75, 1].map(f => `<line x1="${pL}" y1="${yP(maxY * f)}" x2="${W - pR}" y2="${yP(maxY * f)}" stroke="var(--line)" stroke-width="1"/><text x="${pL - 8}" y="${yP(maxY * f) + 4}" text-anchor="end" fill="var(--mut)" font-size="11">${(maxY * f / 1e6).toFixed(1)} M</text>`).join('')}
            ${[0, 2, 4, 6, 8, 10].map(y => `<text x="${xP(y * 12)}" y="${H - 8}" text-anchor="middle" fill="var(--mut)" font-size="11">${y === 0 ? 'Nu' : 2026 + y}</text>`).join('')}
            <path d="${area}" fill="url(#ekNwGrad)" />
            <path d="${path(op.series, p => p.nw)}" fill="none" stroke="var(--mut)" stroke-width="2" stroke-dasharray="5,5" />
            <path d="${path(np.series, p => p.nw)}" fill="none" stroke="#4f7cff" stroke-width="3" />
            <path d="${path(np.series, p => p.avEq)}" fill="none" stroke="#10b981" stroke-width="2.2" />
            <path d="${path(np.series, p => p.mort + p.csn + p.avLoan)}" fill="none" stroke="#ef4444" stroke-width="1.8" stroke-dasharray="3,4" />
            ${yrPts}
          </svg></div>
          <div id="ekFcHover" class="ek-sub" style="margin-top:8px;min-height:20px">Blå = Netto · Grön = Avanza · Streckad = Gamla takten · Röd = Skulder</div>
        </section>
        <section class="ek-card">
          <div class="ek-card-h"><h3>Inställningar för prognos</h3></div>
          <div class="ek-list">
            <div class="ek-fld"><label><span>Månadssparande</span><strong>${amt(fmt(ui.fc.save) + '/mån')}</strong></label><input type="range" class="ek-range" min="5000" max="25000" step="500" value="${ui.fc.save}" data-ek-fc="save"></div>
            <div class="ek-fld"><label><span>Förväntad börsavkastning</span><strong>${ui.fc.ret.toFixed(1)}%/år</strong></label><input type="range" class="ek-range" min="3" max="12" step="0.5" value="${ui.fc.ret}" data-ek-fc="ret"></div>
            <div class="ek-fld"><label><span>Buffertmål på sparkonto</span><strong>${amt(fmt(ui.fc.buf))}</strong></label><input type="range" class="ek-range" min="20000" max="100000" step="5000" value="${ui.fc.buf}" data-ek-fc="buf"></div>
            <div class="ek-fld"><label><span>Prioriteringsordning</span></label><select class="ek-sel" data-ek-fc="strategy"><option value="safe" ${paySafe ? 'selected' : ''}>Rekommenderad: Kredit → Buffert → Index</option><option value="aggr" ${!paySafe ? 'selected' : ''}>Allt direkt till aktier (behåll kredit)</option></select></div>
          </div>
        </section>
      </div>
      <section class="ek-card"><div class="ek-tscroll"><table class="ek-tbl">
        <thead><tr><th>År</th><th class="num">Avanza (netto)</th><th class="num">Totala skulder</th><th class="num">Nettoförmögenhet</th><th class="num">Mot gamla planen</th></tr></thead>
        <tbody>${[1, 2, 3, 5, 7, 10].map(y => {
          const p = np.series[y * 12], o = op.series[y * 12], delta = p.nw - o.nw;
          return `<tr><td><strong>${2026 + y}</strong></td><td class="num ek-green">${amt(fmt(p.avEq))}</td><td class="num ek-red">${amt(fmt(p.mort + p.csn + p.avLoan))}</td><td class="num ek-blue"><strong>${amt(fmt(p.nw))}</strong></td><td class="num ${delta >= 0 ? 'ek-green' : 'ek-amber'}">${amt(fmtSigned(delta))}</td></tr>`;
        }).join('')}</tbody>
      </table></div></section>`;
    } else if (ui.wealthSub === 'avanza') {
      const secTot = s.avanza.securities_value;
      const loan = s.loans.avanza_margin.balance;
      const eq = secTot - loan;
      const avs = s.av_stats || {};
      const sectorsMap = new Map();
      for (const h of s.avanza.holdings) sectorsMap.set(h.sector, (sectorsMap.get(h.sector) || 0) + h.value);
      const sectors = [...sectorsMap.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);

      const newSec = secTot * (1 - ui.dropPct / 100);
      const newEq = newSec - loan;
      const eqDrop = (1 - newEq / Math.max(1, eq)) * 100;
      const newLtv = loan / Math.max(1, newSec) * 100;
      const sBadge = newLtv > 35 ? '<span class="ek-tag red">Hög risk / dyr ränta</span>' : newLtv > 25 ? '<span class="ek-tag amber">Högre räntetrappa</span>' : '<span class="ek-tag green">Hanterbar</span>';

      const ytd = Number(s.avanza.ytd_return_pct || 0);
      body = `<div class="ek-grid ek-g4">
        <div class="ek-kpi"><div class="ek-kpi-lbl">Värdepapper (brutto)</div><div class="ek-kpi-val ek-green">${amt(fmt(secTot))}</div><div class="ek-kpi-sub">${ytd >= 0 ? '+' : ''}${ytd.toFixed(2)}% i år</div></div>
        <div class="ek-kpi"><div class="ek-kpi-lbl">Eget kapital (netto)</div><div class="ek-kpi-val ek-blue">${amt(fmt(eq))}</div><div class="ek-kpi-sub">Värdepapper minus kredit</div></div>
        <div class="ek-kpi"><div class="ek-kpi-lbl">Värdepapperskredit</div><div class="ek-kpi-val ek-red">−${amt(fmt(loan))}</div><div class="ek-kpi-sub">${(loan / Math.max(1, secTot) * 100).toFixed(1)}% LTV · ${(secTot / Math.max(1, eq)).toFixed(2)}× hävstång</div></div>
        <div class="ek-kpi"><div class="ek-kpi-lbl">Courtage &amp; FX (12 mån)</div><div class="ek-kpi-val ek-amber">${amt(fmt((avs.courtage || 0) + (avs.fx_est || 0)))}</div><div class="ek-kpi-sub">${avs.small_buys || 0} småköp &lt; 3 000 kr</div></div>
      </div>
      <div class="ek-grid ek-g2">
        <section class="ek-card"><div class="ek-card-h"><h3>Sektorfördelning</h3><span class="ek-sub">~97% USD / Tech</span></div>${sectors.length ? donutHtml('sector', sectors, 'Avanza Brutto') : '<div class="ek-sub">Inga innehav inlästa.</div>'}</section>
        <section class="ek-card">
          <div class="ek-card-h"><h3>Börskrasch-stresstest (hävstång)</h3><span class="ek-tag red">−${ui.dropPct}%</span></div>
          <div class="ek-fld" style="margin-bottom:14px"><label><span>Om portföljen faller</span><strong>−${ui.dropPct}%</strong></label><input type="range" class="ek-range" min="10" max="60" step="5" value="${ui.dropPct}" data-ek-bind="dropPct"></div>
          <div class="ek-list">
            <div class="ek-row"><span>Portfölj efter −${ui.dropPct}%</span><strong>${amt(fmt(newSec))}</strong></div>
            <div class="ek-row"><span>Ditt egna kapital</span><strong class="${eqDrop > 30 ? 'ek-red' : 'ek-amber'}">${amt(fmt(newEq))} (−${eqDrop.toFixed(1)}%)</strong></div>
            <div class="ek-row"><span>Ny belåningsgrad (LTV)</span><strong>${newLtv.toFixed(1)}% ${sBadge}</strong></div>
          </div>
        </section>
      </div>
      <div class="ek-grid ek-g2">
        <section class="ek-card">
          <div class="ek-card-h"><h3>Kärna / Spets (Global Index)</h3><span class="ek-sub">Utan att sälja dagens aktier</span></div>
          <div class="ek-fld" style="margin-bottom:10px"><label><span>Nysparande till Avanza</span><strong>${amt(fmt(ui.csMo) + '/mån')}</strong></label><input type="range" class="ek-range" min="3000" max="20000" step="1000" value="${ui.csMo}" data-ek-bind="csMo"></div>
          <div class="ek-fld" style="margin-bottom:12px"><label><span>Fördelning nysparande</span><strong>${ui.csPct}% Global Index / ${100 - ui.csPct}% Spets</strong></label><input type="range" class="ek-range" min="50" max="100" step="5" value="${ui.csPct}" data-ek-bind="csPct"></div>
          <div class="ek-tscroll"><table class="ek-tbl"><thead><tr><th>Horisont</th><th class="num">Global Index</th><th class="num">Spets/AI</th><th class="num">Totalt</th></tr></thead>
          <tbody>${[12, 24, 36].map(m => {
            const idx = ui.csMo * m * (ui.csPct / 100);
            const sat = eq + ui.csMo * m * ((100 - ui.csPct) / 100);
            const tot = Math.max(1, idx + sat);
            return `<tr><td>År ${m / 12}</td><td class="num ek-green">${amt(fmt(idx))} (${Math.round(idx / tot * 100)}%)</td><td class="num ek-amber">${amt(fmt(sat))} (${Math.round(sat / tot * 100)}%)</td><td class="num"><strong>${amt(fmt(tot))}</strong></td></tr>`;
          }).join('')}</tbody></table></div>
        </section>
        <section class="ek-card">
          <div class="ek-card-h"><h3>Innehav (${s.avanza.holdings.length} st)</h3></div>
          <div class="ek-tscroll" style="max-height:360px"><table class="ek-tbl">
            <thead><tr><th>Bolag</th><th class="num">Värde</th><th class="num">Andel</th><th class="num">Avkastning</th></tr></thead>
            <tbody>${s.avanza.holdings.map(h => {
              const pct = Number(h.pnl_pct || 0);
              return `<tr>
              <td><strong>${esc(h.name)}</strong><div class="ek-sub">${h.shares} st · ${esc(h.sector)} (${esc(h.ccy)})</div></td>
              <td class="num">${amt(fmt(h.value))}</td>
              <td class="num">${(h.value / Math.max(1, secTot) * 100).toFixed(1)}%</td>
              <td class="num ${h.pnl_sek >= 0 ? 'ek-green' : 'ek-red'}">${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%</td>
            </tr>`;
            }).join('')}</tbody>
          </table></div>
        </section>
      </div>`;
    } else {
      const cash = s.cash.swedbank_privatkonto_available + (s.cash.avanza_savings_est || 0);
      const nw = ui.homeVal + s.avanza.securities_value + cash - s.loans.mortgage.total - s.loans.csn.balance - s.loans.avanza_margin.balance;
      const rows = [
        [`Bostadsrätt (${s.property.name || 'BRF'})`, 'Tillgång', ui.homeVal, 'ek-green'],
        ['Avanza Värdepapper (brutto)', 'Tillgång', s.avanza.securities_value, 'ek-green'],
        ['Kontanter (Swedbank + Buffert)', 'Tillgång', cash, 'ek-green'],
        ['Bolån (Swedbank Hypotek)', 'Skuld', -s.loans.mortgage.total, 'ek-red'],
        ['CSN Studielån', 'Skuld', -s.loans.csn.balance, 'ek-red'],
        ['Avanza Värdepapperskredit', 'Skuld', -s.loans.avanza_margin.balance, 'ek-red'],
      ];
      body = `<div class="ek-grid ek-g3">
        <div class="ek-kpi"><div class="ek-kpi-lbl">Avanza Kredit (Prio 1)</div><div class="ek-kpi-val ek-red">${amt(fmt(s.loans.avanza_margin.balance))}</div><div class="ek-kpi-sub">Släcks först · 30% avdragsgill</div></div>
        <div class="ek-kpi"><div class="ek-kpi-lbl">CSN Studielån</div><div class="ek-kpi-val ek-amber">${amt(fmt(s.loans.csn.balance))}</div><div class="ek-kpi-sub">${s.loans.csn.rate}% (ej avdragsgill) · ${fmt(s.loans.csn.monthly_payment)}/mån</div></div>
        <div class="ek-kpi"><div class="ek-kpi-lbl">Bolån Swedbank</div><div class="ek-kpi-val ek-blue">${amt(fmt(s.loans.mortgage.total))}</div><div class="ek-kpi-sub">${s.loans.mortgage.net_rate}% netto (${s.loans.mortgage.effective_after_tax_rate}% e. skatt) · Rabatt t.o.m. ${esc(s.loans.mortgage.discount_expires)}</div></div>
      </div>
      <section class="ek-card">
        <div class="ek-card-h">
          <div><h3>Bruttobalansräkning</h3><div class="ek-sub">Uppskattat BRF-värde: <strong>${amt(fmt(ui.homeVal))}</strong></div></div>
          <button type="button" class="ek-btn sm ek-pri" data-ek-act="saveHomeVal">Spara BRF-värde</button>
        </div>
        <input type="range" class="ek-range" min="1800000" max="3200000" step="50000" value="${ui.homeVal}" data-ek-bind="homeVal" style="margin-bottom:14px">
        <div class="ek-tscroll"><table class="ek-tbl">
          <thead><tr><th>Post</th><th>Typ</th><th class="num">Belopp</th></tr></thead>
          <tbody>${rows.map(([n, t, v, c]) => `<tr><td>${esc(n)}</td><td><span class="ek-tag">${t}</span></td><td class="num ${c}">${amt(fmt(v))}</td></tr>`).join('')}
          <tr class="sum"><td>Nettoförmögenhet</td><td><span class="ek-tag blue">Summa</span></td><td class="num ek-blue">${amt(fmt(nw))}</td></tr></tbody>
        </table></div>
      </section>`;
    }

    return `<div class="ek-seg" role="tablist">
      <button type="button" class="${ui.wealthSub === 'forecast' ? 'on' : ''}" data-ek-wsub="forecast">10-årsprognos</button>
      <button type="button" class="${ui.wealthSub === 'avanza' ? 'on' : ''}" data-ek-wsub="avanza">Avanza Portfölj</button>
      <button type="button" class="${ui.wealthSub === 'loans' ? 'on' : ''}" data-ek-wsub="loans">Lån &amp; Balansräkning</button>
    </div>${body}`;
  }

  // ---------- Render: Flik 4 — Delad boendeekonomi (även tillgänglig utan PIN i delad vy!)
  function renderShared(st, sharedOnly = false) {
    const s = st.snap;
    const prof = s.profile || {};
    const partnerName = prof.partner_name || 'Sambo';
    const sharedLabel = prof.shared_label || 'Delad ekonomi';
    const partnerShareCur = prof.partner_monthly_share || 5000;
    const partnerContact = prof.partner_contact || '';
    const brf = s.property.brf_fee_monthly || 4000;
    const netInt = Math.round((s.loans.mortgage.monthly_interest || 3500) * 0.7);
    const amort = s.loans.mortgage.monthly_amortization || 3000;
    const drift = brf + netInt + 450 + 207 + ui.shared.broadband;
    const tot = drift + ui.shared.food;
    const partnerCalc = tot * ui.shared.pct / 100;

    // Swish-historik visas endast när full vy är upplåst (aldrig i delad PIN-fri vy)
    let swishCard = '';
    if (!sharedOnly) {
      const pm = {};
      for (const t of st.txs) {
        if (t.src === 'Swedbank' && ((partnerContact && t.m.includes(partnerContact)) || t.c === 'Income_Shared' || t.c === 'P2P_Shared')) {
          const m = t.d.slice(0, 7);
          if (!pm[m]) pm[m] = { big: 0, split: 0, out: 0 };
          if (t.a >= 1000) pm[m].big += t.a;
          else if (t.a > 0) pm[m].split += t.a;
          else pm[m].out += -t.a;
        }
      }
      let tb = 0, ts = 0, to = 0;
      const mRows = Object.keys(pm).sort().reverse().map(m => {
        const d = pm[m]; tb += d.big; ts += d.split; to += d.out;
        return `<tr><td>${m}</td><td class="num ek-green">${amt(fmt(d.big))}</td><td class="num">${amt(fmt(d.split))}</td><td class="num ek-red">${d.out ? '−' + amt(fmt(d.out)) : '0 kr'}</td><td class="num"><strong>${amt(fmtSigned(d.big + d.split - d.out))}</strong></td></tr>`;
      }).join('');
      swishCard = `<section class="ek-card">
        <div class="ek-card-h"><h3>Swish-historik · ${esc(sharedLabel)} (12 mån)</h3></div>
        <div class="ek-tscroll"><table class="ek-tbl">
          <thead><tr><th>Månad</th><th class="num">Boendedel</th><th class="num">Delade utlägg</th><th class="num">Skickat</th><th class="num">Netto</th></tr></thead>
          <tbody>${mRows || '<tr><td colspan="5" class="ek-sub">Ingen Swish-historik inläst ännu.</td></tr>'}
          ${mRows ? `<tr class="sum"><td>Totalt</td><td class="num ek-green">${amt(fmt(tb))}</td><td class="num">${amt(fmt(ts))}</td><td class="num ek-red">−${amt(fmt(to))}</td><td class="num">${amt(fmtSigned(tb + ts - to))}</td></tr>` : ''}</tbody>
        </table></div>
      </section>`;
    }

    return `${sharedOnly ? `<div class="ek-top" style="position:static">
        <div style="display:flex;align-items:center;gap:10px"><strong>👥 ${esc(sharedLabel)} · Delad boendekalkyl</strong><span class="ek-tag green">PIN-fri vy</span></div>
        <button type="button" class="ek-btn ek-pri" data-ek-act="lock">${icon('lock')}Lås upp full Ekonomi</button>
      </div>` : ''}
      <div class="ek-grid ek-g2">
        <section class="ek-card">
          <div class="ek-card-h"><h3>Rättvis boendekalkyl</h3><span class="ek-sub">Exkl. amortering (eget sparande)</span></div>
          <div class="ek-list" style="margin-bottom:14px">
            <div class="ek-fld"><label><span>Bredband</span><strong>${fmt(ui.shared.broadband)}</strong></label><input type="range" class="ek-range" min="150" max="600" step="10" value="${ui.shared.broadband}" data-ek-sh="broadband"></div>
            <div class="ek-fld"><label><span>Gemensam matbutik &amp; hushåll</span><strong>${fmt(ui.shared.food)}</strong></label><input type="range" class="ek-range" min="0" max="8000" step="250" value="${ui.shared.food}" data-ek-sh="food"></div>
            <div class="ek-fld"><label><span>Fördelning</span><strong>${ui.shared.pct}% ${esc(partnerName)} / ${100 - ui.shared.pct}% Huvudägare</strong></label><input type="range" class="ek-range" min="25" max="60" step="5" value="${ui.shared.pct}" data-ek-sh="pct"></div>
          </div>
          <div class="ek-alert info">
            <div style="display:flex;justify-content:space-between;margin-bottom:4px"><span>Boendets löpande drift (BRF ${fmt(brf)} + ränta e. skatt ${fmt(netInt)} + el/förs/bredband):</span><strong>${fmt(drift)}/mån</strong></div>
            <div style="display:flex;justify-content:space-between;margin-bottom:8px"><span>+ Gemensam mat/hushåll:</span><strong>${fmt(ui.shared.food)}/mån</strong></div>
            <div style="display:flex;justify-content:space-between;padding-top:8px;border-top:1px solid var(--line)"><strong>${esc(partnerName)}s andel (${ui.shared.pct}%):</strong><strong class="ek-blue" style="font-size:18px">${fmt(partnerCalc)}/mån</strong></div>
            <div class="ek-sub" style="margin-top:6px">Jämfört med ${fmt(partnerShareCur)}/mån: ${partnerShareCur >= partnerCalc ? `${esc(partnerName)} betalar idag ${fmt(partnerShareCur - partnerCalc)} mer än modellen.` : `${esc(partnerName)} betalar idag ${fmt(partnerCalc - partnerShareCur)} mindre än modellen.`}</div>
          </div>
        </section>
        <section class="ek-card">
          <div class="ek-card-h"><h3>Gemensamt sparande (${esc(sharedLabel)})</h3><span class="ek-tag blue">Tips</span></div>
          <div class="ek-list">
            <div class="ek-row"><div><strong>Separat sparkonto med fria uttag</strong><div class="ek-sub">Håll semester- &amp; hem-sparande tydligt skilt från eget ISK.</div></div><span class="ek-tag green">Rekommenderat</span></div>
            <div class="ek-row"><div><strong>Fasta månadsöverföringar den 25:e</strong><div class="ek-sub">Samma dag som lön så behöver ni aldrig räkna kvitton i slutet av månaden.</div></div><span class="ek-tag">Autopilot</span></div>
            <div class="ek-row"><div><strong>Amortering (${fmt(amort)}/mån)</strong><div class="ek-sub">Räknas inte med i boendedriften eftersom den ökar bostadsägarens kapital.</div></div><span class="ek-tag">Rättvist</span></div>
          </div>
        </section>
      </div>
      ${swishCard}`;
  }

  // ---------- Render: Flik 5 — Transaktioner, Import & Inställningar
  function renderTx(st) {
    const s = st.snap;
    const allC = [...new Set(st.txs.map(t => t.c))].sort();
    const q = ui.txQuery.trim().toLowerCase();
    const list = st.txs.filter(t => (!ui.txSrc || t.src === ui.txSrc) && (!ui.txCat || t.c === ui.txCat)
      && (!q || t.m.toLowerCase().includes(q) || (t.s || '').toLowerCase().includes(q)));
    const net = list.reduce((a, b) => a + b.a, 0);
    const mRules = Object.entries(st.rules?.merchant_rules || {});

    return `<div class="ek-grid ek-g2">
      <section class="ek-card">
        <div class="ek-card-h"><h3>Importera CSV (Swedbank / Avanza)</h3><span class="ek-sub">Dubbletter hoppas över automatiskt</span></div>
        <div class="ek-drop" data-ek-drop="main">
          <strong>Släpp CSV-filer här eller tryck för att välja</strong>
          <div class="ek-sub" style="margin-top:4px">Stöder både Swedbank Privatkonto och Avanza Transaktioner (.csv)</div>
        </div>
        <div id="ekImportMsg" style="margin-top:10px"></div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:14px;padding-top:14px;border-top:1px solid var(--line)">
          <button type="button" class="ek-btn" data-ek-act="triggerBackupIn">${icon('upload')}Importera backup (JSON)</button>
          <button type="button" class="ek-btn" data-ek-act="exportBackup">Exportera backup (JSON)</button>
          ${st.sheetsUrl ? `<a class="ek-btn" href="${esc(st.sheetsUrl)}" target="_blank" rel="noopener noreferrer">📊 Öppna Google Sheets</a>` : ''}
          <button type="button" class="ek-btn ek-dng" data-ek-act="resetPin">Byt PIN-kod</button>
        </div>
      </section>

      <section class="ek-card">
        <div class="ek-card-h"><h3>Snabbuppdatera saldon</h3><span class="ek-sub">Uppdaterar nettoförmögenhet direkt</span></div>
        <form class="ek-grid ek-g2" data-ek-form="saveBal">
          <div class="ek-fld"><label>Swedbank Privatkonto</label><input class="ek-in" name="swedbank_cash" type="number" value="${Math.round(s.cash.swedbank_privatkonto_available)}"></div>
          <div class="ek-fld"><label>Buffert / Sparkonto</label><input class="ek-in" name="savings_cash" type="number" value="${Math.round(s.cash.avanza_savings_est || 0)}"></div>
          <div class="ek-fld"><label>Avanza Värdepapper (brutto)</label><input class="ek-in" name="avanza_sec" type="number" value="${Math.round(s.avanza.securities_value)}"></div>
          <div class="ek-fld"><label>Avanza Kredit (skuld)</label><input class="ek-in" name="avanza_loan" type="number" value="${Math.round(s.loans.avanza_margin.balance)}"></div>
          <div class="ek-fld"><label>Bolån totalt</label><input class="ek-in" name="mortgage" type="number" value="${Math.round(s.loans.mortgage.total)}"></div>
          <div class="ek-fld"><label>CSN Studielån</label><input class="ek-in" name="csn" type="number" value="${Math.round(s.loans.csn.balance)}"></div>
          <div style="grid-column:1/-1;display:flex;justify-content:flex-end"><button type="submit" class="ek-btn ek-pri">Spara saldon</button></div>
        </form>
      </section>
    </div>

    <section class="ek-card">
      <div class="ek-card-h"><h3>Egna kategoriseringsregler (${mRules.length})</h3><span class="ek-sub">Tryck på en kategori i tabellen nedan för att ändra</span></div>
      <div class="ek-list">${mRules.length
        ? mRules.map(([pat, cat]) => `<div class="ek-row"><span><code>${esc(pat)}</code> → <strong>${esc(CAT_SV[cat] || cat)}</strong></span><button type="button" class="ek-btn sm ek-dng" data-ek-del-rule="${esc(pat)}">Ta bort</button></div>`).join('')
        : '<div class="ek-sub">Inga egna regler än — tryck på en kategori i transaktionstabellen nedan för att skapa en permanent regel.</div>'}</div>
    </section>

    <section class="ek-card">
      <div class="ek-card-h">
        <div><h3>Transaktioner (${list.length} träffar)</h3><div class="ek-sub">Netto i urval: ${amt(fmt(net))}</div></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <input class="ek-in" placeholder="Sök butik/text…" value="${esc(ui.txQuery)}" data-ek-search aria-label="Sök transaktioner">
          <select class="ek-sel" data-ek-bind="txSrc" aria-label="Källa">
            <option value="">Alla källor</option>
            <option value="Swedbank" ${ui.txSrc === 'Swedbank' ? 'selected' : ''}>Swedbank</option>
            <option value="Avanza" ${ui.txSrc === 'Avanza' ? 'selected' : ''}>Avanza</option>
          </select>
          <select class="ek-sel" data-ek-bind="txCat" aria-label="Kategori">
            <option value="">Alla kategorier</option>
            ${allC.map(c => `<option value="${esc(c)}" ${ui.txCat === c ? 'selected' : ''}>${esc(CAT_SV[c] || c)}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="ek-tscroll"><table class="ek-tbl">
        <thead><tr><th>Datum</th><th>Källa</th><th>Beskrivning</th><th>Kategori (tryck för regel)</th><th class="num">Belopp</th></tr></thead>
        <tbody>${list.slice(0, 250).map(t => `<tr>
          <td style="white-space:nowrap">${esc(t.d)}</td>
          <td><span class="ek-tag">${esc(t.src)}</span></td>
          <td>${esc(t.m)}</td>
          <td>${t.src === 'Swedbank'
            ? `<button type="button" class="ek-tag click" data-ek-edit-tx="${esc(t.id)}">${esc(CAT_SV[t.c] || t.c)} ✎</button>`
            : `<span class="ek-tag">${esc(t.c)}</span>`}</td>
          <td class="num ${t.a >= 0 ? 'ek-green' : ''}">${amt(t.a.toFixed(2) + ' kr')}</td>
        </tr>`).join('') || '<tr><td colspan="5" class="ek-sub">Inga transaktioner matchar filtret.</td></tr>'}</tbody>
      </table></div>
    </section>`;
  }

  // ---------- Render: Modaler (Månadsguide & 1-klicks regel)
  function renderModal(st) {
    if (!ui.modal) return '';
    if (ui.modal.kind === 'rule') {
      const tx = ui.modal.tx;
      return `<div class="ek-modal-bg" data-ek-modal-bg>
        <div class="ek-modal" role="dialog" aria-modal="true" aria-label="Ändra kategori">
          <div class="ek-card-h"><h3>Ändra kategori / skapa regel</h3><button type="button" class="ek-btn sm" data-ek-act="closeModal">Stäng</button></div>
          <div class="ek-alert info" style="margin-bottom:14px"><strong>${esc(tx.m)}</strong> · ${esc(tx.d)} · ${amt(fmt(tx.a))}</div>
          <form data-ek-form="rule" class="ek-list">
            <div class="ek-fld"><label>Ny kategori</label><select class="ek-sel" name="category">${ALL_EDIT_CATS.map(c => `<option value="${c}" ${c === tx.c ? 'selected' : ''}>${esc(CAT_SV[c] || c)}</option>`).join('')}</select></div>
            <div class="ek-fld"><label>Textmönster för permanent regel (matchar alla köp med denna text)</label><input class="ek-in" name="pattern" value="${esc(tx.m)}"></div>
            <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:8px;flex-wrap:wrap">
              <button type="button" class="ek-btn" data-ek-act="saveRuleSingle">Ändra bara denna</button>
              <button type="submit" class="ek-btn ek-pri">Spara permanent regel</button>
            </div>
          </form>
        </div>
      </div>`;
    }

    if (ui.modal.kind === 'wizard') {
      const step = ui.modal.step;
      const s = st.snap;
      let inner = '';
      if (step === 1) {
        inner = `<p class="ek-sub" style="margin:0 0 12px">Ladda upp månadens nya CSV-filer från Swedbank &amp; Avanza (valfritt — du kan även hoppa direkt till saldon).</p>
          <div class="ek-drop" data-ek-drop="wizard"><strong>Släpp CSV här eller tryck för att välja</strong><div class="ek-sub">Dubbletter filtreras bort automatiskt</div></div>
          <div style="margin-top:10px">${(ui.modal.csvMsgs || []).join('')}</div>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px"><button type="button" class="ek-btn ek-pri" data-ek-wiz-step="2">Nästa: Uppdatera saldon →</button></div>`;
      } else if (step === 2) {
        inner = `<form data-ek-form="wizBal" class="ek-grid ek-g2">
          <div class="ek-fld"><label>Swedbank Privatkonto (kr)</label><input class="ek-in" name="swed" type="number" value="${Math.round(s.cash.swedbank_privatkonto_available)}"></div>
          <div class="ek-fld"><label>Buffert / Sparkonto (kr)</label><input class="ek-in" name="sav" type="number" value="${Math.round(s.cash.avanza_savings_est || 0)}"></div>
          <div class="ek-fld"><label>Avanza Värdepapper (brutto)</label><input class="ek-in" name="avSec" type="number" value="${Math.round(s.avanza.securities_value)}"></div>
          <div class="ek-fld"><label>Avanza Kredit (skuld)</label><input class="ek-in" name="avLoan" type="number" value="${Math.round(s.loans.avanza_margin.balance)}"></div>
          <div style="grid-column:1/-1;display:flex;justify-content:space-between;margin-top:8px">
            <button type="button" class="ek-btn" data-ek-wiz-step="1">← Tillbaka</button>
            <button type="submit" class="ek-btn ek-pri">Spara &amp; räkna ut överföring →</button>
          </div>
        </form>`;
      } else {
        inner = `${ui.modal.recHtml || ''}
          <div style="display:flex;justify-content:space-between;margin-top:16px">
            <button type="button" class="ek-btn" data-ek-wiz-step="2">← Ändra saldon</button>
            <button type="button" class="ek-btn ek-pri" data-ek-act="closeModal">Klar! ✓</button>
          </div>`;
      }
      return `<div class="ek-modal-bg" data-ek-modal-bg>
        <div class="ek-modal" role="dialog" aria-modal="true" aria-label="Månadsguide">
          <div class="ek-card-h"><h3>✨ 3-stegs Månadsguide</h3><button type="button" class="ek-btn sm" data-ek-act="closeModal">Stäng</button></div>
          <div class="ek-wiz-steps">
            <div class="ek-wiz-st ${step === 1 ? 'on' : step > 1 ? 'done' : ''}">1. Importera CSV</div>
            <div class="ek-wiz-st ${step === 2 ? 'on' : step > 2 ? 'done' : ''}">2. Saldon</div>
            <div class="ek-wiz-st ${step === 3 ? 'on' : ''}">3. Rekommendation</div>
          </div>
          ${inner}
        </div>
      </div>`;
    }
    return '';
  }

  // ---------- Huvudritning
  function paint(shake = false) {
    host.classList.toggle('ek-blur', ui.blur);
    const st = fstore.getState();

    if (ui.mode === 'locked' || ui.mode === 'setup1' || ui.mode === 'setup2') {
      host.innerHTML = renderLock(shake);
      return;
    }

    if (ui.mode === 'shared-only') {
      host.innerHTML = `<div class="ek-shell">${renderShared(st, true)}</div>`;
      return;
    }

    const mChecks = (st.tasks.monthly && st.tasks.monthly[ui.playMonth]) || {};
    const doneCnt = MONTHLY_TASKS.filter(t => mChecks[t.id]).length;
    const alertCnt = (st.subscriptions || []).filter(s => s.status === 'check').length + 1;
    const syncLabel = st.syncMode === 'supabase' ? '☁️ Synkad' : st.syncMode === 'needs_migration' ? '⚠️ Migration 005 saknas' : '💾 Lokal';

    const content = ui.tab === 'today' ? renderToday(st)
      : ui.tab === 'budget' ? renderBudget(st)
        : ui.tab === 'wealth' ? renderWealth(st)
          : ui.tab === 'shared' ? renderShared(st, false)
            : renderTx(st);

    host.innerHTML = `<div class="ek-shell">
      <div class="ek-top-wrap">
        <header class="ek-top">
          <div class="ek-tabs" role="tablist" aria-label="Ekonomi-flikar">
            <button type="button" class="ek-tab ${ui.tab === 'today' ? 'on' : ''}" data-ek-tab="today">Idag &amp; Månad <span class="ek-badge ${doneCnt === MONTHLY_TASKS.length ? 'good' : ''}">${doneCnt}/${MONTHLY_TASKS.length}</span></button>
            <button type="button" class="ek-tab ${ui.tab === 'budget' ? 'on' : ''}" data-ek-tab="budget">Budget &amp; Abonnemang <span class="ek-badge warn">${alertCnt}</span></button>
            <button type="button" class="ek-tab ${ui.tab === 'wealth' ? 'on' : ''}" data-ek-tab="wealth">Avanza &amp; Prognos</button>
            <button type="button" class="ek-tab ${ui.tab === 'shared' ? 'on' : ''}" data-ek-tab="shared">${esc(st.snap.profile?.shared_label || 'Delat')}</button>
            <button type="button" class="ek-tab ${ui.tab === 'tx' ? 'on' : ''}" data-ek-tab="tx">Transaktioner <span class="ek-badge">${st.txs.length}</span></button>
          </div>
          <div class="ek-actions">
            <span class="ek-tag ${st.syncMode === 'supabase' ? 'green' : st.syncMode === 'needs_migration' ? 'amber' : ''}">${syncLabel}</span>
            <button type="button" class="ek-btn ek-pri sm" data-ek-act="openWizard">✨ Månadsguide</button>
            <button type="button" class="ek-btn ico ${ui.blur ? 'on' : ''}" data-ek-act="toggleBlur" title="${ui.blur ? 'Visa belopp' : 'Dölj belopp'}" aria-label="${ui.blur ? 'Visa belopp' : 'Dölj belopp'}">${icon(ui.blur ? 'eyeoff' : 'eye')}</button>
            <button type="button" class="ek-btn ico" data-ek-act="lock" title="Lås Ekonomi" aria-label="Lås Ekonomi">${icon('lock')}</button>
          </div>
        </header>
      </div>
      ${st.syncMode === 'needs_migration' ? `<div class="ek-alert warn"><strong>Supabase-tabeller för Ekonomi saknas ännu:</strong> Kör block <code>005</code> i <code>supabase/schema.sql</code> i Supabase SQL Editor för molnsynk. Ändringar sparas lokalt så länge.</div>` : ''}
      ${content}
      <input type="file" id="ekCsvIn" accept=".csv,text/csv" multiple hidden>
      <input type="file" id="ekBackupIn" accept=".json,application/json" hidden>
      ${renderModal(st)}
    </div>`;

    bindDonuts();
    bindForecastHover();
  }

  function bindForecastHover() {
    const box = host.querySelector('#ekFcHover');
    if (!box) return;
    host.querySelectorAll('.ek-fpt').forEach(pt => {
      const show = () => {
        const y = +pt.dataset.y;
        box.innerHTML = `<strong>${y === 0 ? 'Idag (Dec 2026)' : `År ${y} (${2026 + y})`}</strong> — Netto: <strong class="ek-blue ek-amt">${pt.dataset.nw}</strong> · Avanza: <strong class="ek-green ek-amt">${pt.dataset.av}</strong> · Cash: <strong class="ek-amt">${pt.dataset.cash}</strong> · Skulder: <strong class="ek-red ek-amt">${pt.dataset.debt}</strong>`;
      };
      pt.addEventListener('mouseenter', show);
      pt.addEventListener('click', show);
    });
  }

  // ---------- CSV & Backup-filhantering
  async function handleCsvFiles(files) {
    if (!files || !files.length) return;
    const msgs = [];
    for (const f of files) {
      const text = await f.text();
      const r = await fstore.importCsv(text, f.name);
      msgs.push(`<div class="ek-alert good" style="margin-top:6px"><strong>${esc(r.filename)} (${esc(r.type)}):</strong> ${r.added} nya transaktioner sparade (${r.skipped} dubbletter hoppades över).</div>`);
    }
    if (ui.modal?.kind === 'wizard') {
      ui.modal.csvMsgs = [...(ui.modal.csvMsgs || []), ...msgs];
      paint();
    } else {
      paint();
      const box = host.querySelector('#ekImportMsg');
      if (box) box.innerHTML = msgs.join('');
    }
    toast('CSV importerad ✓');
  }

  // ---------- Event-delegering (strikt CSP — noll inline onclick)
  host.addEventListener('click', async e => {
    const dig = e.target.closest('[data-ek-digit]');
    if (dig) return pushDigit(dig.dataset.ekDigit);
    if (e.target.closest('[data-ek-pin-clear]')) { ui.pinBuf = ''; ui.pinErr = ''; return paint(); }
    if (e.target.closest('[data-ek-pin-back]')) { ui.pinBuf = ui.pinBuf.slice(0, -1); ui.pinErr = ''; return paint(); }

    const tab = e.target.closest('[data-ek-tab]');
    if (tab) { ui.tab = tab.dataset.ekTab; paint(); host.scrollTop = 0; return; }
    const bsub = e.target.closest('[data-ek-bsub]');
    if (bsub) { ui.budgetSub = bsub.dataset.ekBsub; return paint(); }
    const wsub = e.target.closest('[data-ek-wsub]');
    if (wsub) { ui.wealthSub = wsub.dataset.ekWsub; return paint(); }

    const drop = e.target.closest('[data-ek-drop]');
    if (drop) { host.querySelector('#ekCsvIn')?.click(); return; }

    if (e.target.matches('[data-ek-modal-bg]')) { ui.modal = null; return paint(); }

    const wizStep = e.target.closest('[data-ek-wiz-step]');
    if (wizStep && ui.modal?.kind === 'wizard') { ui.modal.step = +wizStep.dataset.ekWizStep; return paint(); }

    const editTx = e.target.closest('[data-ek-edit-tx]');
    if (editTx) {
      const tx = fstore.getState().txs.find(x => x.id === editTx.dataset.ekEditTx);
      if (tx) { ui.modal = { kind: 'rule', tx }; paint(); }
      return;
    }

    const delRule = e.target.closest('[data-ek-del-rule]');
    if (delRule) {
      await fstore.saveRule({ mode: 'delete_rule', pattern: delRule.dataset.ekDelRule });
      toast('Regel borttagen');
      return paint();
    }

    const subTog = e.target.closest('[data-ek-sub-tog]');
    if (subTog) {
      const sub = fstore.getState().subscriptions.find(x => x.id === subTog.dataset.ekSubTog);
      if (sub) { await fstore.updateSubscription(sub.id, { simCancel: !sub.simCancel }); paint(); }
      return;
    }

    const subDone = e.target.closest('[data-ek-sub-done]');
    if (subDone) {
      await fstore.updateSubscription(subDone.dataset.ekSubDone, { status: 'cancelled', next_date: 'Avslutad' });
      toast('Markerad avslutad ✓');
      return paint();
    }

    const actBtn = e.target.closest('[data-ek-act]');
    if (!actBtn) return;
    const act = actBtn.dataset.ekAct;
    if (act === 'openShared') { ui.mode = 'shared-only'; await ensureLoaded(); return paint(); }
    if (act === 'lock') return lock();
    if (act === 'toggleBlur') { ui.blur = !ui.blur; return paint(); }
    if (act === 'openWizard') { ui.modal = { kind: 'wizard', step: 1, csvMsgs: [], recHtml: '' }; return paint(); }
    if (act === 'closeModal') { ui.modal = null; return paint(); }
    if (act === 'clearMonthChk') {
      const st = fstore.getState();
      const monthly = { ...(st.tasks.monthly || {}), [ui.playMonth]: {} };
      await fstore.saveTasks({ monthly });
      if (onMonthly) onMonthly(ui.playMonth, monthly[ui.playMonth]).catch?.(err => console.warn(err));
      toast('Månadslista rensad');
      return paint();
    }
    if (act === 'saveHomeVal') {
      await fstore.saveSnapshotPatch({ home_value: ui.homeVal });
      toast('BRF-värde sparat ✓');
      return paint();
    }
    if (act === 'triggerBackupIn') { host.querySelector('#ekBackupIn')?.click(); return; }
    if (act === 'exportBackup') {
      const data = fstore.exportBackupJson();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `ekonomi_backup_${data.exported_at}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1500);
      toast('Backup nedladdad ✓');
      return;
    }
    if (act === 'resetPin') {
      if (!confirm('Vill du välja en ny 4-siffrig PIN-kod för den här enheten?')) return;
      clearPin();
      lock();
      return;
    }
    if (act === 'saveRuleSingle' && ui.modal?.kind === 'rule') {
      const form = host.querySelector('[data-ek-form="rule"]');
      const cat = form?.elements?.category?.value;
      if (cat) {
        await fstore.saveRule({ mode: 'single', txId: ui.modal.tx.id, category: cat });
        ui.modal = null;
        toast('Kategori uppdaterad ✓');
        paint();
      }
    }
  });

  host.addEventListener('change', async e => {
    const el = e.target;
    if (el.id === 'ekCsvIn') { await handleCsvFiles(el.files); el.value = ''; return; }
    if (el.id === 'ekBackupIn') {
      const f = el.files?.[0];
      el.value = '';
      if (!f) return;
      try {
        const obj = JSON.parse(await f.text());
        const st = await fstore.importBackupJson(obj);
        ui.homeVal = st.snap.property.default_estimated_value || 2400000;
        const totIn = (st.snap.profile?.monthly_net_salary || 30000) + (st.snap.profile?.partner_monthly_share || 0);
        const totBud = Object.values(st.budget).reduce((a, b) => a + b, 0);
        ui.fc.save = Math.max(5000, Math.min(25000, Math.round((totIn - totBud) / 500) * 500));
        toast(`Backup inläst (${st.txs.length} transaktioner) ✓`);
        paint();
      } catch (err) {
        toast('Kunde inte läsa backup: ' + (err?.message || err), true);
      }
      return;
    }
    if (el.dataset.ekMchk) {
      const st = fstore.getState();
      const monthly = { ...(st.tasks.monthly || {}) };
      monthly[ui.playMonth] = { ...(monthly[ui.playMonth] || {}), [el.dataset.ekMchk]: el.checked };
      await fstore.saveTasks({ monthly });
      if (onMonthly) onMonthly(ui.playMonth, monthly[ui.playMonth]).catch?.(err => console.warn(err));
      return paint();
    }
    if (el.dataset.ekOchk) {
      const st = fstore.getState();
      const oneoff = { ...(st.tasks.oneoff || {}), [el.dataset.ekOchk]: el.checked };
      await fstore.saveTasks({ oneoff });
      if (onOneoff) onOneoff(el.dataset.ekOchk, el.checked).catch?.(err => console.warn(err));
      return paint();
    }
    if (el.dataset.ekBud) {
      await fstore.saveBudget({ [el.dataset.ekBud]: Math.max(0, Number(el.value) || 0) });
      toast('Budget sparad ✓');
      return paint();
    }
    if (el.dataset.ekBind) {
      const k = el.dataset.ekBind;
      ui[k] = el.type === 'range' || el.type === 'number' ? Number(el.value) : el.value;
      return paint();
    }
    if (el.dataset.ekSim) { ui.sim[el.dataset.ekSim] = Number(el.value); return paint(); }
    if (el.dataset.ekSh) { ui.shared[el.dataset.ekSh] = Number(el.value); return paint(); }
    if (el.dataset.ekFc) {
      ui.fc[el.dataset.ekFc] = el.tagName === 'SELECT' ? el.value : Number(el.value);
      return paint();
    }
  });

  host.addEventListener('input', e => {
    const el = e.target;
    // Uppdatera endast etiketten live under touch-drag på reglage så slidern aldrig tappar fokus; full omritning sker vid 'change'
    if (el.type === 'range') {
      const lbl = el.closest('.ek-fld')?.querySelector('label strong');
      const v = Number(el.value);
      if (el.dataset.ekSim) {
        ui.sim[el.dataset.ekSim] = v;
        if (lbl) lbl.textContent = (el.dataset.ekSim === 'din' || el.dataset.ekSim === 'shp') ? `${v}%` : `${v} kr/mån`;
        return;
      }
      if (el.dataset.ekFc) {
        ui.fc[el.dataset.ekFc] = v;
        if (lbl) lbl.textContent = el.dataset.ekFc === 'ret' ? `${v.toFixed(1)}%/år` : el.dataset.ekFc === 'save' ? `${fmt(v)}/mån` : fmt(v);
        return;
      }
      if (el.dataset.ekSh) {
        ui.shared[el.dataset.ekSh] = v;
        const pName = fstore.getState().snap.profile?.partner_name || 'Sambo';
        if (lbl) lbl.textContent = el.dataset.ekSh === 'pct' ? `${v}% ${pName} / ${100 - v}% Huvudägare` : fmt(v);
        return;
      }
      if (el.dataset.ekBind) {
        ui[el.dataset.ekBind] = v;
        if (lbl) {
          if (el.dataset.ekBind === 'dropPct') lbl.textContent = `−${v}%`;
          else if (el.dataset.ekBind === 'csMo') lbl.textContent = `${fmt(v)}/mån`;
          else if (el.dataset.ekBind === 'csPct') lbl.textContent = `${v}% Global Index / ${100 - v}% Spets`;
        }
        return;
      }
    }
    if (el.hasAttribute('data-ek-search')) {
      const pos = el.selectionStart;
      ui.txQuery = el.value;
      paint();
      const next = host.querySelector('[data-ek-search]');
      if (next) { next.focus(); try { next.setSelectionRange(pos, pos); } catch {} }
    }
  });

  host.addEventListener('submit', async e => {
    const form = e.target.closest('[data-ek-form]');
    if (!form) return;
    e.preventDefault();
    const kind = form.dataset.ekForm;
    const v = Object.fromEntries(new FormData(form));

    if (kind === 'addSub') {
      if (!v.name?.trim() || !(Number(v.monthly) > 0)) return;
      await fstore.addSubscription({ name: v.name, monthly: Number(v.monthly), category: v.category });
      toast('Abonnemang tillagt ✓');
      return paint();
    }
    if (kind === 'saveBal') {
      await fstore.saveSnapshotPatch({
        swedbank_cash: Number(v.swedbank_cash) || 0,
        savings_cash: Number(v.savings_cash) || 0,
        avanza_sec: Number(v.avanza_sec) || 0,
        avanza_loan: Number(v.avanza_loan) || 0,
        mortgage: Number(v.mortgage) || 0,
        csn: Number(v.csn) || 0,
      });
      toast('Saldon sparade ✓');
      return paint();
    }
    if (kind === 'rule' && ui.modal?.kind === 'rule') {
      const pat = (v.pattern || '').trim();
      if (!pat) return;
      await fstore.saveRule({ mode: 'merchant', pattern: pat, category: v.category });
      ui.modal = null;
      toast(`Regel sparad för "${pat}" ✓`);
      return paint();
    }
    if (kind === 'wizBal' && ui.modal?.kind === 'wizard') {
      const swed = Number(v.swed) || 0;
      const sav = Number(v.sav) || 0;
      const avSec = Number(v.avSec) || 0;
      const avLoan = Number(v.avLoan) || 0;
      const st = await fstore.saveSnapshotPatch({ swedbank_cash: swed, savings_cash: sav, avanza_sec: avSec, avanza_loan: avLoan });
      const totIn = (st.snap.profile?.monthly_net_salary || 30000) + (st.snap.profile?.partner_monthly_share || 0);
      const totBud = Object.values(st.budget).reduce((a, b) => a + b, 0);
      const targetSave = Math.max(0, totIn - totBud);
      const excess = Math.max(0, swed - 15000);
      let rec = '';
      if (swed < 15000) {
        rec = `<div class="ek-alert warn"><strong>Steg 1: Fyll bottenplattan först!</strong><br>Privatkontot ligger på <strong>${amt(fmt(swed))}</strong> (mål 15 000 kr). Lämna kvar <strong>${amt(fmt(15000 - swed))}</strong> av nästa lön innan överföring till Avanza.</div>`;
      } else if (avLoan > 0) {
        const pay = Math.min(excess, avLoan);
        rec = `<div class="ek-alert good"><strong>Dagens rekommenderade överföring:</strong><br>Lämna <strong>15 000 kr</strong> på Swedbank Privatkonto och för över <strong style="font-size:17px">${amt(fmt(pay))}</strong> till <strong>Avanza Kreditkonto</strong>! Krediten krymper då till <strong>${amt(fmt(avLoan - pay))}</strong>.</div>`;
      } else if (sav < 40000) {
        const add = Math.min(excess, 40000 - sav);
        rec = `<div class="ek-alert good"><strong>Avanza-krediten är 0 kr!</strong><br>För över <strong style="font-size:17px">${amt(fmt(add))}</strong> till ditt <strong>Buffertkonto</strong> tills du når 40 000 kr.</div>`;
      } else {
        const idx = Math.round(excess * 0.7);
        rec = `<div class="ek-alert good"><strong>Full buffert &amp; 0 kr kredit — grymt!</strong><br>För över <strong style="font-size:17px">${amt(fmt(excess))}</strong> till Avanza (förslag: <strong>${amt(fmt(idx))}</strong> Global Index + <strong>${amt(fmt(excess - idx))}</strong> spets).</div>`;
      }
      rec += `<div class="ek-alert info" style="margin-top:10px">Budgetens sparplan: <strong>${amt(fmt(targetSave) + '/mån')}</strong></div>`;
      ui.modal.recHtml = rec;
      ui.modal.step = 3;
      toast('Saldon sparade ✓');
      paint();
    }
  });

  // Drag & drop på dropzoner
  host.addEventListener('dragover', e => {
    const z = e.target.closest('[data-ek-drop]');
    if (z) { e.preventDefault(); z.classList.add('drag'); }
  });
  host.addEventListener('dragleave', e => {
    e.target.closest('[data-ek-drop]')?.classList.remove('drag');
  });
  host.addEventListener('drop', async e => {
    const z = e.target.closest('[data-ek-drop]');
    if (!z) return;
    e.preventDefault();
    z.classList.remove('drag');
    await handleCsvFiles(e.dataTransfer?.files);
  });

  // Bockas en Ekonomi-uppgift av i schemat speglas den i Ekonomins checklista (utan att visa något bakom PIN-låset)
  async function applyTodoCheck(source, done) {
    const p = parseEkSource(source);
    if (!p) return;
    await ensureLoaded();
    const st = fstore.getState();
    if (p.kind === 'm') {
      const ph = EK_PHASES.find(x => x.key === p.key);
      if (!ph) return;
      const monthly = { ...(st.tasks.monthly || {}) };
      const cur = { ...(monthly[p.month] || {}) };
      ph.ids.forEach(id => { cur[id] = done; });
      monthly[p.month] = cur;
      await fstore.saveTasks({ monthly });
    } else {
      await fstore.saveTasks({ oneoff: { ...(st.tasks.oneoff || {}), [p.id]: done } });
    }
    if (!host.hidden && ui.mode === 'unlocked') paint();
  }

  return {
    open,
    lock,
    resetAutoLock,
    applyTodoCheck,
    preload: () => ensureLoaded().catch(err => console.warn('ek preload', err)),
    isUnlocked: () => ui.mode === 'unlocked',
  };
}
