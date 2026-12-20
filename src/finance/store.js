// Enhetligt datalager för Ekonomi: synkar med Supabase (om .env finns & migration 005 körts)
// och faller alltid snyggt tillbaka till localStorage-cache vid offline eller lokalt läge.
import { DEFAULT_BUDGET, normalizeSnapshot } from './defaults.js';
import { applyRulesToTx, parseCsvUpload } from './categorize.js';

const LOCAL_KEY = 'familjeskarm:ek:v1';
const PAGE = 1000;

function defaultState() {
  return {
    snap: normalizeSnapshot(null),
    budget: { ...DEFAULT_BUDGET },
    tasks: { monthly: {}, oneoff: {} },
    sheetsUrl: '',
    rules: { merchant_rules: {} },
    subscriptions: [],
    txs: [],
    syncMode: 'local', // 'supabase' | 'local' | 'needs_migration'
  };
}

function readLocal() {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCAL_KEY) || 'null');
    if (!raw || typeof raw !== 'object') return defaultState();
    return {
      ...defaultState(),
      ...raw,
      snap: normalizeSnapshot(raw.snap),
      budget: { ...DEFAULT_BUDGET, ...(raw.budget || {}) },
      tasks: raw.tasks && typeof raw.tasks === 'object' ? raw.tasks : { monthly: {}, oneoff: {} },
      rules: { merchant_rules: { ...(raw.rules?.merchant_rules || {}) } },
      subscriptions: Array.isArray(raw.subscriptions) ? raw.subscriptions : [],
      txs: Array.isArray(raw.txs) ? raw.txs : [],
    };
  } catch {
    return defaultState();
  }
}

function writeLocal(st) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify({
      snap: st.snap,
      budget: st.budget,
      tasks: st.tasks,
      sheetsUrl: st.sheetsUrl,
      rules: st.rules,
      subscriptions: st.subscriptions,
      txs: st.txs,
    }));
  } catch (err) {
    console.warn('Kunde inte cacha Ekonomi i localStorage:', err?.message);
  }
}

function isMissingTableErr(err) {
  const m = String(err?.message || err?.code || '');
  return /PGRST205|42P01|does not exist|schema cache/i.test(m);
}

export function createFinanceStore(appStore) {
  const sb = appStore?.kind === 'supabase' ? appStore.client : null;
  let state = readLocal();
  let useRemote = !!sb;

  async function fetchAllTx() {
    const rows = [];
    for (;;) {
      const { data, count, error } = await sb
        .from('finance_transactions')
        .select('id,src,tx_date,description,amount,category,subcategory,manual_override', { count: 'exact' })
        .order('tx_date', { ascending: false })
        .order('id')
        .range(rows.length, rows.length + PAGE - 1);
      if (error) throw error;
      rows.push(...data);
      if (!data.length || count == null || rows.length >= count) return rows;
    }
  }

  async function load() {
    state = readLocal();
    if (!sb) {
      state.syncMode = 'local';
      return state;
    }
    try {
      const [stRes, rulesRes, subsRes, txRows] = await Promise.all([
        sb.from('finance_state').select('*').eq('id', 'main').maybeSingle(),
        sb.from('finance_rules').select('pattern,category'),
        sb.from('finance_subscriptions').select('*').order('monthly', { ascending: false }),
        fetchAllTx(),
      ]);
      if (stRes.error) throw stRes.error;
      if (rulesRes.error) throw rulesRes.error;
      if (subsRes.error) throw subsRes.error;

      useRemote = true;
      const mRules = {};
      for (const r of rulesRes.data || []) mRules[r.pattern] = r.category;

      const txs = (txRows || []).map(r => ({
        id: r.id,
        src: r.src,
        d: String(r.tx_date).slice(0, 10),
        m: r.description,
        a: Number(r.amount),
        c: r.category,
        s: r.subcategory || '',
        manual_override: !!r.manual_override,
      }));

      if (stRes.data) {
        state = {
          snap: normalizeSnapshot(stRes.data.snapshot),
          budget: { ...DEFAULT_BUDGET, ...(stRes.data.budget || {}) },
          tasks: stRes.data.tasks || { monthly: {}, oneoff: {} },
          sheetsUrl: stRes.data.sheets_url || '',
          rules: { merchant_rules: mRules },
          subscriptions: (subsRes.data || []).map(s => ({
            id: s.id,
            name: s.name,
            category: s.category,
            monthly: Number(s.monthly),
            cycle: s.cycle,
            status: s.status,
            next_date: s.next_date,
            payment: s.payment,
            source: s.source,
            note: s.note,
            simCancel: !!s.sim_cancel,
          })),
          txs,
          syncMode: 'supabase',
        };
        writeLocal(state);
      } else {
        // Tabeller finns men tomma i molnet
        state.syncMode = 'supabase';
        state.rules = { merchant_rules: mRules };
        if (subsRes.data?.length) state.subscriptions = subsRes.data;
        if (txs.length) state.txs = txs;
      }
    } catch (err) {
      if (isMissingTableErr(err)) {
        useRemote = false;
        state.syncMode = 'needs_migration';
      } else {
        console.warn('Ekonomi offline, använder cache:', err?.message);
        state.syncMode = 'local';
      }
    }
    return state;
  }

  async function pushStateRow() {
    writeLocal(state);
    if (!sb || !useRemote) return;
    const { error } = await sb.from('finance_state').upsert({
      id: 'main',
      snapshot: state.snap,
      budget: state.budget,
      tasks: state.tasks,
      sheets_url: state.sheetsUrl || '',
      updated_at: new Date().toISOString(),
    });
    if (error) throw error;
  }

  async function saveSnapshotPatch(patch) {
    const s = state.snap;
    if (patch.home_value != null) s.property.default_estimated_value = Number(patch.home_value);
    if (patch.swedbank_cash != null) s.cash.swedbank_privatkonto_available = Number(patch.swedbank_cash);
    if (patch.savings_cash != null) s.cash.avanza_savings_est = Number(patch.savings_cash);
    if (patch.avanza_sec != null) s.avanza.securities_value = Number(patch.avanza_sec);
    if (patch.avanza_loan != null) s.loans.avanza_margin.balance = Number(patch.avanza_loan);
    if (patch.mortgage != null) s.loans.mortgage.total = Number(patch.mortgage);
    if (patch.csn != null) s.loans.csn.balance = Number(patch.csn);
    s.avanza.net_equity = s.avanza.securities_value - s.loans.avanza_margin.balance;
    s.as_of_date = new Date().toISOString().slice(0, 10);
    await pushStateRow();
    return state;
  }

  async function saveBudget(nextBudget) {
    state.budget = { ...state.budget, ...nextBudget };
    await pushStateRow();
    return state;
  }

  async function saveTasks(nextTasks) {
    state.tasks = {
      monthly: nextTasks.monthly ?? state.tasks.monthly ?? {},
      oneoff: nextTasks.oneoff ?? state.tasks.oneoff ?? {},
    };
    await pushStateRow();
    return state;
  }

  async function saveRule({ mode, pattern, txId, category }) {
    if (mode === 'single' && txId) {
      const tx = state.txs.find(x => x.id === txId);
      if (tx) {
        tx.c = category;
        tx.s = 'Manuellt ändrad';
        tx.manual_override = true;
      }
      writeLocal(state);
      if (sb && useRemote) {
        const { error } = await sb.from('finance_transactions')
          .update({ category, subcategory: 'Manuellt ändrad', manual_override: true })
          .eq('id', txId);
        if (error) throw error;
      }
      return state;
    }

    if (mode === 'merchant' && pattern) {
      const clean = pattern.trim();
      state.rules.merchant_rules[clean] = category;
      const changed = [];
      state.txs = state.txs.map(tx => {
        if (tx.src === 'Swedbank' && !tx.manual_override && tx.m.toLowerCase().includes(clean.toLowerCase())) {
          const next = { ...tx, c: category, s: `Egen regel (${clean})` };
          changed.push(next);
          return next;
        }
        return tx;
      });
      writeLocal(state);
      if (sb && useRemote) {
        const { error } = await sb.from('finance_rules').upsert({ pattern: clean, category });
        if (error) throw error;
        for (let i = 0; i < changed.length; i += 200) {
          const batch = changed.slice(i, i + 200).map(t => ({
            id: t.id, src: t.src, tx_date: t.d, description: t.m, amount: t.a,
            category: t.c, subcategory: t.s, manual_override: !!t.manual_override,
          }));
          const { error: e2 } = await sb.from('finance_transactions').upsert(batch);
          if (e2) throw e2;
        }
      }
      return state;
    }

    if (mode === 'delete_rule' && pattern) {
      delete state.rules.merchant_rules[pattern];
      const changed = [];
      state.txs = state.txs.map(tx => {
        if (tx.src === 'Swedbank' && !tx.manual_override && tx.m.toLowerCase().includes(pattern.toLowerCase())) {
          const next = applyRulesToTx(tx, state.rules.merchant_rules, state.snap?.profile?.partner_contact || '');
          changed.push(next);
          return next;
        }
        return tx;
      });
      writeLocal(state);
      if (sb && useRemote) {
        const { error } = await sb.from('finance_rules').delete().eq('pattern', pattern);
        if (error) throw error;
        for (let i = 0; i < changed.length; i += 200) {
          const batch = changed.slice(i, i + 200).map(t => ({
            id: t.id, src: t.src, tx_date: t.d, description: t.m, amount: t.a,
            category: t.c, subcategory: t.s, manual_override: !!t.manual_override,
          }));
          const { error: e2 } = await sb.from('finance_transactions').upsert(batch);
          if (e2) throw e2;
        }
      }
      return state;
    }
    return state;
  }

  async function addSubscription(item) {
    const clean = {
      id: item.id || 'sub-' + Date.now(),
      name: String(item.name || '').trim(),
      category: item.category || 'Streaming',
      monthly: Number(item.monthly) || 0,
      cycle: item.cycle || 'Månadsvis',
      status: item.status || 'active',
      next_date: item.next_date || 'Månadsvis',
      payment: item.payment || 'Kort',
      source: item.source || 'Manuell',
      note: item.note || '',
      simCancel: !!item.simCancel,
    };
    state.subscriptions.push(clean);
    writeLocal(state);
    if (sb && useRemote) {
      const { error } = await sb.from('finance_subscriptions').upsert({
        id: clean.id, name: clean.name, category: clean.category, monthly: clean.monthly,
        cycle: clean.cycle, status: clean.status, next_date: clean.next_date,
        payment: clean.payment, source: clean.source, note: clean.note, sim_cancel: clean.simCancel,
      });
      if (error) throw error;
    }
    return state;
  }

  async function updateSubscription(id, patch) {
    const item = state.subscriptions.find(x => x.id === id);
    if (!item) return state;
    Object.assign(item, patch);
    writeLocal(state);
    if (sb && useRemote) {
      const dbPatch = {};
      if ('status' in patch) dbPatch.status = patch.status;
      if ('next_date' in patch) dbPatch.next_date = patch.next_date;
      if ('simCancel' in patch) dbPatch.sim_cancel = !!patch.simCancel;
      if ('monthly' in patch) dbPatch.monthly = Number(patch.monthly);
      if ('note' in patch) dbPatch.note = patch.note;
      const { error } = await sb.from('finance_subscriptions').update(dbPatch).eq('id', id);
      if (error) throw error;
    }
    return state;
  }

  async function importCsv(text, filename) {
    const parsed = parseCsvUpload(text, filename, state.rules.merchant_rules, state.snap?.profile?.partner_contact || '');
    if (!parsed.rows.length) {
      return { added: 0, skipped: 0, type: parsed.type, filename };
    }
    const existing = new Set(state.txs.map(t => t.id));
    const toAdd = [];
    let skipped = 0;
    for (const row of parsed.rows) {
      if (existing.has(row.id)) skipped++;
      else {
        existing.add(row.id);
        toAdd.push(row);
      }
    }
    if (toAdd.length) {
      state.txs = [...toAdd, ...state.txs].sort((a, b) => b.d.localeCompare(a.d));
      if (parsed.avStatsDelta) {
        const cur = state.snap.av_stats || {};
        for (const k of Object.keys(parsed.avStatsDelta)) {
          cur[k] = Math.round(((cur[k] || 0) + parsed.avStatsDelta[k]) * 100) / 100;
        }
        state.snap.av_stats = cur;
      }
      writeLocal(state);
      if (sb && useRemote) {
        for (let i = 0; i < toAdd.length; i += 250) {
          const batch = toAdd.slice(i, i + 250).map(t => ({
            id: t.id, src: t.src, tx_date: t.d, description: t.m, amount: t.a,
            category: t.c, subcategory: t.s || '', manual_override: !!t.manual_override,
          }));
          const { error } = await sb.from('finance_transactions').upsert(batch, { onConflict: 'id', ignoreDuplicates: true });
          if (error) throw error;
        }
        if (parsed.avStatsDelta) await pushStateRow();
      }
    }
    return { added: toAdd.length, skipped, type: parsed.type, filename };
  }

  async function importBackupJson(obj) {
    if (!obj || typeof obj !== 'object' || !obj.snapshot) {
      throw new Error('Ogiltig backup-fil (saknar snapshot).');
    }
    state = {
      snap: normalizeSnapshot(obj.snapshot),
      budget: { ...DEFAULT_BUDGET, ...(obj.budget || {}) },
      tasks: obj.tasks || { monthly: {}, oneoff: {} },
      sheetsUrl: obj.sheets_url || obj.sheetsUrl || '',
      rules: { merchant_rules: { ...(obj.rules?.merchant_rules || {}) } },
      subscriptions: Array.isArray(obj.subscriptions) ? obj.subscriptions.map(s => ({ ...s, simCancel: !!s.simCancel })) : [],
      txs: Array.isArray(obj.txs) ? obj.txs.slice().sort((a, b) => b.d.localeCompare(a.d)) : [],
      syncMode: state.syncMode,
    };
    writeLocal(state);

    if (sb && useRemote) {
      await pushStateRow();
      const ruleEntries = Object.entries(state.rules.merchant_rules);
      if (ruleEntries.length) {
        const { error } = await sb.from('finance_rules').upsert(ruleEntries.map(([pattern, category]) => ({ pattern, category })));
        if (error) throw error;
      }
      if (state.subscriptions.length) {
        const { error } = await sb.from('finance_subscriptions').upsert(state.subscriptions.map(s => ({
          id: s.id, name: s.name, category: s.category, monthly: s.monthly,
          cycle: s.cycle || 'Månadsvis', status: s.status || 'active', next_date: s.next_date || '',
          payment: s.payment || '', source: s.source || '', note: s.note || '', sim_cancel: !!s.simCancel,
        })));
        if (error) throw error;
      }
      for (let i = 0; i < state.txs.length; i += 250) {
        const batch = state.txs.slice(i, i + 250).map(t => ({
          id: t.id, src: t.src, tx_date: t.d, description: t.m, amount: t.a,
          category: t.c, subcategory: t.s || '', manual_override: !!t.manual_override,
        }));
        const { error } = await sb.from('finance_transactions').upsert(batch, { onConflict: 'id', ignoreDuplicates: true });
        if (error) throw error;
      }
    }
    return state;
  }

  function exportBackupJson() {
    return {
      version: 1,
      exported_at: new Date().toISOString().slice(0, 10),
      snapshot: state.snap,
      budget: state.budget,
      tasks: state.tasks,
      sheets_url: state.sheetsUrl,
      rules: state.rules,
      subscriptions: state.subscriptions,
      txs: state.txs,
    };
  }

  return {
    getState: () => state,
    load,
    saveSnapshotPatch,
    saveBudget,
    saveTasks,
    saveRule,
    addSubscription,
    updateSubscription,
    importCsv,
    importBackupJson,
    exportBackupJson,
  };
}
