import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {
  parseHealthPayload, parseHealthCsv, summarizePerson,
  progressRingSvg, barChartSvg, lineChartSvg, fmtSleep,
} from '../src/health/metrics.js';

let passed = 0;
async function test(name, fn) {
  await fn();
  console.log('ok ', name);
  passed++;
}

await test('normalizes Android Health Connect / HC Webhook structured payloads accurately', () => {
  const rows = parseHealthPayload({
    timestamp: '2026-12-21T08:00:00Z',
    steps: [
      { start_time: '2026-12-21T06:00:00Z', end_time: '2026-12-21T07:00:00Z', count: 3200 },
      { start_time: '2026-12-21T07:00:00Z', end_time: '2026-12-21T08:00:00Z', count: 2450 },
    ],
    sleep: [
      {
        start_time: '2026-12-20T22:00:00Z',
        end_time: '2026-12-21T06:00:00Z',
        stages: [
          { stage: 'DEEP', start_time: '2026-12-20T22:30:00Z', end_time: '2026-12-21T00:00:00Z' },
          { stage: 'AWAKE', start_time: '2026-12-21T00:00:00Z', end_time: '2026-12-21T00:30:00Z' },
          { stage: 'LIGHT', start_time: '2026-12-21T00:30:00Z', end_time: '2026-12-21T06:00:00Z' },
        ],
      },
    ],
    heart_rate: [
      { time: '2026-12-21T06:00:00Z', beats_per_minute: 54 },
      { time: '2026-12-21T07:00:00Z', beats_per_minute: 72 },
      { time: '2026-12-21T07:30:00Z', beats_per_minute: 95 },
      { time: '2026-12-21T07:45:00Z', beats_per_minute: 110 },
      { time: '2026-12-21T08:00:00Z', beats_per_minute: 84 },
    ],
    weight: [
      { time: '2026-12-21T06:30:00Z', weight_kg: 78.6 },
    ],
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].day, '2026-12-21');
  assert.equal(rows[0].steps, 5650);
  assert.equal(rows[0].sleep_min, 420); // 90m DEEP + 330m LIGHT (excludes 30m AWAKE)
  assert.equal(rows[0].resting_hr, 54);
  assert.equal(rows[0].weight_kg, 78.6);
});

await test('handles flat daily payloads and pound/gram weight conversions', () => {
  const rows = parseHealthPayload([
    { day: '2026-12-20', steps: 9120, sleep_hours: 7.5, resting_hr: 58, weight: 176.37, unit: 'lbs' },
    { day: '2026-12-21', steps: 4100, sleep_min: 440, weight: 79500, unit: 'g' },
  ]);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].sleep_min, 450);
  assert.equal(Math.round(rows[0].weight_kg), 80);
  assert.equal(rows[1].weight_kg, 79.5);
});

await test('parses Google Fit Takeout Daily activity metrics CSV cleanly', () => {
  const csv = [
    'Date,Move Minutes count,Calories (kcal),Step count,Average weight (kg),Average heart rate (bpm),Sleeping duration (ms)',
    '2026-12-19,42,2100,8420,79.2,59,27000000',
    '2026-12-20,55,2350,10150,79.0,57,28800000',
  ].join('\n');
  const rows = parseHealthCsv(csv);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].steps, 8420);
  assert.equal(rows[0].sleep_min, 450);
  assert.equal(rows[1].weight_kg, 79.0);
  assert.equal(rows[1].resting_hr, 57);
});

await test('computes daily pulse summary, step streak, and deltas accurately', () => {
  const rows = [
    { day: '2026-12-18', steps: 8500, sleep_min: 450, resting_hr: 60, weight_kg: 80.0 },
    { day: '2026-12-19', steps: 9200, sleep_min: 470, resting_hr: 58, weight_kg: 79.6 },
    { day: '2026-12-20', steps: 8100, sleep_min: 460, resting_hr: 57, weight_kg: 79.4 },
    { day: '2026-12-21', steps: 4000, sleep_min: 480, resting_hr: 56, weight_kg: 79.2 },
  ];
  const sum = summarizePerson(rows, { steps_goal: 8000, sleep_goal_min: 450, weight_goal_kg: 78 }, 7, '2026-12-21');
  assert.equal(sum.todaySteps, 4000);
  assert.equal(sum.stepsPct, 50);
  assert.equal(sum.streak, 3); // 18, 19, 20 hit goal (today still in progress)
  assert.equal(sum.weightDelta, -0.8);
  assert.equal(sum.hrDelta, -2);
  assert.equal(fmtSleep(465), '7h 45m');
});

await test('renders progress ring and trend SVG charts cleanly', () => {
  const ring = progressRingSvg(75, '#10b981');
  assert.ok(ring.includes('75%'));
  const series = [
    { day: '2026-12-20', steps: 8200, resting_hr: 58 },
    { day: '2026-12-21', steps: 9400, resting_hr: 56 },
  ];
  assert.ok(barChartSvg(series, 'steps', { color: '#10b981', goal: 8000 }).includes('<rect'));
  assert.ok(lineChartSvg(series, 'resting_hr', { color: '#f43f5e' }).includes('<path'));
});

await test('worker healthIngest enforces auth token, parses HC Webhook, and forwards to Supabase RPC', async () => {
  const src = fs.readFileSync(new URL('../scripts/worker-api.js', import.meta.url), 'utf8')
    .replace('__SB_URL__', 'https://example.supabase.co')
    .replace('__SB_KEY__', 'anon-key');
  const calls = [];
  const ctx = {
    fetch: async (url, init) => {
      calls.push({ url: String(url), body: JSON.parse(init.body) });
      return new Response(JSON.stringify({ ok: true, person: 'niklas', days: JSON.parse(init.body).p_rows.length }), { status: 200 });
    },
    Response, Request, URL, TextDecoder, TextEncoder, Blob, crypto, AbortSignal, console, btoa,
  };
  vm.runInNewContext(src + '\nthis.healthIngest = healthIngest;', ctx);

  // Reject missing/short token
  const r401 = await ctx.healthIngest(
    new Request('https://app.test/api/health/ingest', { method: 'POST', body: '{}' }),
    new URL('https://app.test/api/health/ingest'),
  );
  assert.equal(r401.status, 401);

  // Accept valid token + HC Webhook payload
  const tok = 'fsh_' + 'a'.repeat(48);
  const r200 = await ctx.healthIngest(
    new Request('https://app.test/api/health/ingest?token=' + tok, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        steps: [{ start_time: '2026-12-21T07:00:00Z', end_time: '2026-12-21T08:00:00Z', count: 4200 }],
        weight: [{ time: '2026-12-21T07:00:00Z', weight_kg: 79.1 }],
      }),
    }),
    new URL('https://app.test/api/health/ingest?token=' + tok),
  );
  assert.equal(r200.status, 200);
  const resJson = await r200.json();
  assert.equal(resJson.ok, true);
  assert.equal(resJson.days, 1);
  assert.equal(calls.length, 1);
  assert.ok(calls[0].url.endsWith('/rest/v1/rpc/ingest_health_daily'));
  assert.equal(calls[0].body.p_rows[0].steps, 4200);
  assert.equal(calls[0].body.p_rows[0].weight_kg, 79.1);
});

console.log(`PASS: ${passed} tests`);
