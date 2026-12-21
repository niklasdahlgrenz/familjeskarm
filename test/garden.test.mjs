// Unit tests for native Rose & Root module: seasonal intervals, moods, Bloom Jar, recurring quests, Plant Fika, legacy migration.
// Run: node test/garden.test.mjs
import assert from 'node:assert/strict';
import {
  PLANTS, MILESTONES, currentSeasonIdx, nextCheckDate, needsSoilCheck,
  plantMood, nextRecurrenceDate, bloomJarSvg, botanicalSvg, freshGarden, resolvePlant,
} from '../src/garden/catalog.js';
import { createGardenStore } from '../src/garden/store.js';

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
const test = async (name, fn) => { await fn(); n++; console.log('ok  ' + name); };

await test('maps Swedish seasons and soil-check intervals accurately', () => {
  assert.equal(currentSeasonIdx('2026-04-10'), 0); // spring
  assert.equal(currentSeasonIdx('2026-07-10'), 1); // summer
  assert.equal(currentSeasonIdx('2026-10-10'), 2); // autumn
  assert.equal(currentSeasonIdx('2026-12-21'), 3); // winter
  const g = freshGarden();
  const monstera = resolvePlant(g, g.plants[0]);
  g.logs.push({ id: 'l1', plantId: monstera.id, type: 'water', date: '2026-12-10', note: '' });
  assert.equal(nextCheckDate(g, monstera, '2026-12-21'), '2026-12-22'); // 12 days in winter
  assert.equal(needsSoilCheck(g, monstera, '2026-12-21'), false);
  assert.equal(needsSoilCheck(g, monstera, '2026-12-22'), true);
  g.logs.push({ id: 'l2', plantId: monstera.id, type: 'check', date: '2026-12-21', note: '' });
  assert.equal(nextCheckDate(g, monstera, '2026-12-21'), '2026-12-23'); // still damp -> +2d
});

await test('computes plant moods for whoopsies, anniversaries, due and happy states', () => {
  const g = freshGarden();
  const p = resolvePlant(g, { ...g.plants[0], acquired: '2024-12-21' });
  assert.equal(plantMood(g, p, '2026-12-21').tone, 'joy');
  g.logs.push({ id: 'w1', plantId: p.id, type: 'attention', date: '2026-12-20', note: 'Brown tip' });
  assert.equal(plantMood(g, p, '2026-12-21').tone, 'warn');
});

await test('renders Seasonal Bloom Jar and botanical SVGs cleanly', () => {
  assert.match(bloomJarSvg(0), /^<svg/);
  assert.match(bloomJarSvg(18), /circle/);
  assert.equal(PLANTS.length, 16);
  assert.match(botanicalSvg('monstera'), /<svg/);
  assert.match(botanicalSvg('cactus'), /<svg/);
});

await test('computes recurring quest dates and spawns next cycle on completion', async () => {
  mem.clear();
  assert.equal(nextRecurrenceDate('2026-12-21', 'weekly'), '2026-12-28');
  assert.equal(nextRecurrenceDate('2026-12-21', 'biweekly'), '2027-01-04');
  assert.equal(nextRecurrenceDate('2026-12-21', 'monthly'), '2027-01-20');

  const store = createGardenStore({ kind: 'local' });
  await store.load();
  const t = await store.addTask({ title: 'Rotate windowsill plants', dueDate: '2026-12-21', recurrence: 'biweekly', showOnCalendar: true });
  const { updated, spawned } = await store.toggleTask(t.id);
  assert.equal(updated.done, true);
  assert.ok(spawned, 'should spawn next recurring task');
  assert.equal(spawned.dueDate, '2027-01-04');
  assert.equal(spawned.showOnCalendar, true);
  assert.ok(store.getState().bloom.points >= 2);
});

await test('Plant Fika visits 3 plants, awards Bloom Jar blossoms and unlocks milestones', async () => {
  mem.clear();
  const store = createGardenStore({ kind: 'local' });
  await store.load();
  const fika = await store.startFika();
  assert.equal(fika.ids.length, 3);
  let last = null;
  for (const id of fika.ids) {
    last = await store.recordFikaVisit(id, 'water', 'Looking fresh');
  }
  assert.equal(last.completed, true);
  const st = store.getState();
  assert.equal(st.bloom.fikas, 1);
  assert.equal(st.entries.length, 3);
  assert.equal(MILESTONES.find(m => m.id === 'first-fika').check(st), true);
  assert.equal(MILESTONES.find(m => m.id === 'first-care').check(st), true);
});

await test('auto-migrates legacy rose-and-root-v1 localStorage data cleanly', async () => {
  mem.clear();
  mem.set('rose-and-root-v1', JSON.stringify({
    version: 1,
    plants: [{ id: 'custom1', baseId: 'monstera', name: 'Monstera deliciosa', nickname: 'Big Mona', location: 'Living room', acquired: '2025-05-01', story: '', photo: '', checks: [7, 5, 9, 12] }],
    profiles: [],
    logs: [{ id: 'l1', plantId: 'custom1', type: 'water', date: '2026-12-19', note: '' }],
    entries: [],
  }));
  const store = createGardenStore({ kind: 'local' });
  const st = await store.load();
  assert.equal(st.plants.length, 1);
  assert.equal(st.plants[0].nickname, 'Big Mona');
  assert.equal(st.logs.length, 1);
});

console.log(`PASS: ${n} tests`);
process.exit(0);
