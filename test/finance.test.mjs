// Enhetstester för Ekonomi-modulen: CSV-tolkning, svensk kategorisering, dubblettskydd, prognos, PIN & lokalt lager.
// Kör: node test/finance.test.mjs
import assert from 'node:assert/strict';
import { fnum, baseClassify, applyRulesToTx, parseCsvUpload, simForecastPath } from '../src/finance/categorize.js';
import { hasPin, setPin, verifyPin, clearPin } from '../src/finance/pin.js';
import { createFinanceStore } from '../src/finance/store.js';
import { emptySnapshot } from '../src/finance/defaults.js';
import { EK_PHASES, monthlyPlan, oneoffPlan, parseEkSource, phaseDone } from '../src/finance/schedule.js';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: k => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: k => mem.delete(k),
    key: i => [...mem.keys()][i],
    get length() { return mem.size; },
  },
});

let n = 0;
const test = async (name, fn) => {
  await fn();
  n++;
  console.log('ok  ' + name);
};

await test('tolkar svenska tal med mellanslag, NBSP och komma', () => {
  assert.equal(fnum('1 234,50'), 1234.5);
  assert.equal(fnum('-37\u00a0182,25'), -37182.25);
  assert.equal(fnum(''), 0);
  assert.equal(fnum(null), 0);
});

await test('kategoriserar svenska banktransaktioner korrekt', () => {
  assert.equal(baseClassify('LÖN ARBETSGIVARE', 32000)[0], 'Income');
  assert.equal(baseClassify('Swish mottagen +46700000001', 5000, '+46700000001')[0], 'Income_Shared');
  assert.equal(baseClassify('Swish mottagen +46700000001', 250, '+46700000001')[0], 'Reimbursement');
  assert.equal(baseClassify('Överföring Lån 100 001', -6500)[0], 'Housing_Debt');
  assert.equal(baseClassify('Bredablick Förvaltning', -3800)[0], 'Housing_Debt');
  assert.equal(baseClassify('CSN Centrala studiestöd', -1200)[0], 'Housing_Debt');
  assert.equal(baseClassify('Tele2 Sverige AB', -399)[0], 'Bills_Telecom');
  assert.equal(baseClassify('FOODORA AB', -219)[0], 'Dining_FoodOut');
  assert.equal(baseClassify('CIRCLE K', -49)[0], 'Dining_FoodOut');
  assert.equal(baseClassify('MAXI ICA STORMARKNAD', -642)[0], 'Groceries');
  assert.equal(baseClassify('SPOTIFY AB', -149)[0], 'Subscriptions_Digital');
  assert.equal(baseClassify('AVANZA BANK', -10000)[0], 'Savings_Investing');
});

await test('tolkar Swedbank CSV och skiljer identiska köp samma dag med #2', () => {
  const csv = [
    'date,booking_date,description,amount,balance',
    '2026-12-10,2026-12-10,CIRCLE K,-45.00,10000.00',
    '2026-12-10,2026-12-10,CIRCLE K,-45.00,9955.00',
    '2026-12-11,2026-12-11,"MAXI ICA, CENTRUM",-512.50,9442.50',
  ].join('\n');
  const res = parseCsvUpload(csv, 'swed.csv');
  assert.equal(res.type, 'Swedbank CSV');
  assert.equal(res.rows.length, 3);
  assert.notEqual(res.rows[0].id, res.rows[1].id);
  assert.match(res.rows[1].id, /#2$/);
  assert.equal(res.rows[2].c, 'Groceries');
  assert.equal(res.rows[2].a, -512.5);
});

await test('tolkar Avanza semikolon-CSV samt beräknar courtage och FX', () => {
  const csv = [
    'Datum;Konto;Typ av transaktion;Värdepapper/beskrivning;Antal;Kurs;Belopp;Transaktionsvaluta;Courtage;Valutakurs;Instrumentvaluta;ISIN;Resultat',
    '2026-11-15;1234567;Köp;TESTBOLAG;2;140,00;-2800,00;SEK;19,00;10,00;USD;US0000000001;0',
    '2026-11-20;1234567;Insättning;Insättning från bank;;;;SEK;0;;SEK;;0',
  ].join('\n');
  const res = parseCsvUpload(csv, 'avanza.csv');
  assert.equal(res.type, 'Avanza CSV');
  assert.equal(res.rows.length, 2);
  assert.equal(res.avStatsDelta.buys, 1);
  assert.equal(res.avStatsDelta.small_buys, 1);
  assert.equal(res.avStatsDelta.courtage, 19);
  assert.equal(res.avStatsDelta.fx_est, 7);
});

await test('egna regler slår standardkategorisering men respekterar manual_override', () => {
  const tx = { id: '1', src: 'Swedbank', d: '2026-12-01', m: 'OKÄND BUTIK AB', a: -300, c: 'Other_Uncategorized', s: '', manual_override: false };
  const ruled = applyRulesToTx(tx, { 'okänd butik': 'Groceries' });
  assert.equal(ruled.c, 'Groceries');
  const locked = applyRulesToTx({ ...tx, c: 'Travel', manual_override: true }, { 'okänd butik': 'Groceries' });
  assert.equal(locked.c, 'Travel');
});

await test('10-årsprognos släcker kredit först, bygger buffert och passerar milstolpar', () => {
  const snap = emptySnapshot();
  snap.cash.swedbank_privatkonto_available = 5000;
  snap.avanza.securities_value = 150000;
  snap.loans.avanza_margin.balance = 30000;
  snap.loans.mortgage.total = 1500000;
  snap.loans.mortgage.monthly_amortization = 2500;
  snap.loans.csn.balance = 300000;
  const { series, ms } = simForecastPath(snap, { monthlySurplus: 14000, annualRet: 7, bufTarget: 40000, homeVal: 2200000, paySafe: true });
  assert.equal(series.length, 121);
  assert.ok(ms.credit0, 'Krediten ska bli 0 kr');
  assert.ok(ms.bufFull, 'Bufferten ska nå 40k');
  assert.ok(ms.av500k, 'Avanza ska passera 500k');
  assert.ok(ms.nw1m, 'Nettoförmögenhet ska passera 1 Mkr');
  assert.ok(series[120].nw > series[0].nw + 2000000);
});

await test('4-siffrig PIN-hash verifierar rätt kod och nekar fel kod', async () => {
  clearPin();
  assert.equal(hasPin(), false);
  await setPin('2468');
  assert.equal(hasPin(), true);
  assert.equal(await verifyPin('2468'), true);
  assert.equal(await verifyPin('0000'), false);
  clearPin();
  assert.equal(hasPin(), false);
});

await test('lokalt ekonomilager hanterar CSV-dubbletter, regler och JSON-backup', async () => {
  mem.clear();
  const fs = createFinanceStore({ kind: 'local' });
  await fs.load();
  const csv = 'date,description,amount\n2026-12-01,SPOTIFY AB,-149.00\n2026-12-02,ICA SUPERMARKET,-320.00';
  const r1 = await fs.importCsv(csv, 'a.csv');
  assert.equal(r1.added, 2);
  assert.equal(r1.skipped, 0);
  const r2 = await fs.importCsv(csv, 'a.csv');
  assert.equal(r2.added, 0);
  assert.equal(r2.skipped, 2);

  await fs.saveRule({ mode: 'merchant', pattern: 'spotify', category: 'Entertainment_Gaming' });
  const sp = fs.getState().txs.find(t => t.m === 'SPOTIFY AB');
  assert.equal(sp.c, 'Entertainment_Gaming');

  const backup = fs.exportBackupJson();
  mem.clear();
  const fs2 = createFinanceStore({ kind: 'local' });
  await fs2.importBackupJson(backup);
  assert.equal(fs2.getState().txs.length, 2);
});

await test('månadsrutinen blir daterade uppgifter från idag, utan dubbletter', () => {
  const plan = monthlyPlan('2026-12-20', new Set());
  assert.deepEqual(plan.map(x => x.due_date), ['2026-12-25', '2027-01-01', '2027-01-15', '2027-01-25']);
  assert.ok(plan.every(x => x.person === 'niklas' && x.done === false && /^💰 Ekonomi:/.test(x.title)));
  assert.ok(plan.every(x => !/\d{3} ?\d{3}|kr/.test(x.title)), 'inga belopp i rubriker på familjeskärmen');
  const again = monthlyPlan('2026-12-20', new Set(plan.map(x => x.source)));
  assert.equal(again.length, 0);
});

await test('engångsuppgifter med datum blir uppgifter, avbockade hoppas över', () => {
  const tasks = [
    { id: 'o1', due_date: '2026-12-21', todo_title: 'Kolla abonnemang' },
    { id: 'o2', due_date: '2026-12-22', todo_title: 'Förnya kö' },
    { id: 'o3', due: 'Löpande' },
  ];
  const rows = oneoffPlan(tasks, { o1: true }, new Set());
  assert.deepEqual(rows.map(r => r.source), ['ek:o:o2']);
  assert.equal(rows[0].title, '💰 Ekonomi: Förnya kö');
});

await test('källkoder tolkas och fasstatus följer checklistan', () => {
  assert.deepEqual(parseEkSource('ek:m:pay:2026-12'), { kind: 'm', key: 'pay', month: '2026-12' });
  assert.deepEqual(parseEkSource('ek:o:o6'), { kind: 'o', id: 'o6' });
  assert.equal(parseEkSource('nagot-annat'), null);
  assert.equal(phaseDone({ t1: true, t2: true, t3: true }, 'pay'), false);
  assert.equal(phaseDone({ t1: true, t2: true, t3: true, t4: true }, 'pay'), true);
  assert.equal(EK_PHASES.length, 3);
});

console.log(`PASS: ${n} tester`);
process.exit(0);
