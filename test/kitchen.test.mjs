import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {
  classifyAisle, groupShoppingByAisle, collectWeekIngredients,
  buildWeeklyMenu, findFridgeMeals, parseRecipeText, scaleIngredient,
} from '../src/kitchen/smart.js';

let passed = 0;
async function test(name, fn) {
  await fn();
  console.log('ok ', name);
  passed++;
}

await test('classifies Swedish & English groceries into supermarket aisles in shopping order', () => {
  assert.equal(classifyAisle('Broccoli').id, 'produce');
  assert.equal(classifyAisle('Kycklingfilé 500 g').id, 'protein');
  assert.equal(classifyAisle('Grekisk yoghurt').id, 'dairy');
  assert.equal(classifyAisle('Surdegsbröd').id, 'bakery');
  assert.equal(classifyAisle('Röda linser 2,5 dl').id, 'pantry');
  const groups = groupShoppingByAisle([
    { id: '1', title: 'Pasta' },
    { id: '2', title: 'Färsk spenat' },
    { id: '3', title: 'Laxfilé 500 g' },
  ]);
  assert.deepEqual(groups.map(g => g.id), ['produce', 'protein', 'pantry']);
});

await test('deduplicates weekly ingredients across recipes and skips pantry staples', () => {
  const recipes = [
    { title: 'Lax i ugn', ingredients: ['Laxfilé 500 g', 'Vitlök', 'Salt', 'Olivolja'] },
    { title: 'Kycklingwok', ingredients: ['Kycklingfilé 500 g', '2 klyftor vitlök', 'Peppar'] },
  ];
  const merged = collectWeekIngredients(recipes, [{ title: 'Laxfilé' }], { skipStaples: true });
  assert.equal(merged.length, 2); // Skips existing Laxfilé + skips Salt/Olivolja/Peppar; merges Vitlök
  assert.ok(merged.some(x => x.title.includes('(2 rätter)')));
});

await test('buildWeeklyMenu chooses quick meals on busy Calendar evenings and preserves existing plan', () => {
  const days = ['2026-12-21', '2026-12-22', '2026-12-23'];
  const plan = buildWeeklyMenu({
    weekDays: days,
    eventsByDay: { '2026-12-21': [{ start: '17:30', end: '19:00', title: 'Yoga' }] },
    existingPlan: { '2026-12-23': { id: 'r1', title: 'Fredagstacos', ingredients: ['Avokado'] } },
    recipes: [],
  });
  assert.equal(plan.length, 3);
  assert.equal(plan[0].busy, true);
  assert.ok(plan[0].meal.minutes <= 20);
  assert.equal(plan[2].keepExisting, true);
  assert.equal(plan[2].meal.title, 'Fredagstacos');
});

await test('findFridgeMeals ranks dinners by ingredient overlap and reports missing items', () => {
  const res = findFridgeMeals('kyckling, broccoli, lime');
  assert.ok(res.length >= 1);
  assert.ok(res[0].matched.length >= 2);
});

await test('parseRecipeText and scaleIngredient handle Swedish fractions and quantities', () => {
  const rec = parseRecipeText('Snabb pasta\nIngredienser:\n- 400 g pasta\n- 1/2 citron\nGör så här:\n1. Koka pastan.');
  assert.equal(rec.title, 'Snabb pasta');
  assert.equal(rec.ingredients.length, 2);
  assert.equal(rec.steps.length, 1);
  assert.equal(scaleIngredient('400 g pasta', 0.5), '200 g pasta');
  assert.equal(scaleIngredient('1/2 citron', 2), '1 citron');
  assert.equal(scaleIngredient('Laxfilé 500 g', 1.5), 'Laxfilé 750 g');
});

await test('worker extractJsonLdRecipe extracts Recipe schema from HTML cleanly', () => {
  const src = fs.readFileSync(new URL('../scripts/worker-api.js', import.meta.url), 'utf8')
    .replace('__SB_URL__', 'https://example.supabase.co')
    .replace('__SB_KEY__', 'anon-key');
  const ctx = { Response, Request, URL, TextDecoder, TextEncoder, Blob, crypto, AbortSignal, console, btoa };
  vm.runInNewContext(src + '\nthis.extractJsonLdRecipe = extractJsonLdRecipe;', ctx);
  const html = `<html><head><script type="application/ld+json">{"@context":"https://schema.org","@type":"Recipe","name":"Krämig laxpasta","recipeIngredient":["400 g pasta","400 g lax"],"recipeInstructions":[{"@type":"HowToStep","text":"Koka pastan."}]}</script></head></html>`;
  const rec = ctx.extractJsonLdRecipe(html);
  assert.equal(rec.title, 'Krämig laxpasta');
  assert.deepEqual([...rec.ingredients], ['400 g pasta', '400 g lax']);
  assert.deepEqual([...rec.steps], ['Koka pastan.']);
});

console.log(`PASS: ${passed} tests`);
