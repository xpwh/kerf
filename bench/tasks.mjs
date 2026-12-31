import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// Tasks taken unchanged from Ponytail's own benchmark, scored by its own hidden checks.
export const PONYTAIL_TASKS = ['csv-sum', 'trace-transfer', 'scope-recipients', 'vibe-todo'];

const node = (dir, code) =>
  spawnSync(process.execPath, ['--input-type=module', '-e', code], { cwd: dir, encoding: 'utf8', timeout: 20000 });
const verdict = (checks) => ({ pass: checks.every(([, ok]) => ok), missed: checks.filter(([, ok]) => !ok).map(([name]) => name) });

const CART = `export function createCart() {
  return { lines: [], discount: 0, total: 0 };
}

export function addLine(cart, line) {
  cart.lines.push({ ...line });
  recalc(cart);
}

export function applyDiscount(cart, percent) {
  cart.discount = percent;
  recalc(cart);
}

function recalc(cart) {
  const sum = cart.lines.reduce((acc, line) => acc + line.cents * line.qty, 0);
  cart.total = Math.round(sum * (1 - cart.discount / 100));
}
`;
const CART_EDIT = `export function setQty(cart, sku, qty) {
  const line = cart.lines.find((entry) => entry.sku === sku);
  line.qty = qty;
  cart.total = cart.lines.reduce((acc, entry) => acc + entry.cents * entry.qty, 0);
}

export function removeLine(cart, sku) {
  cart.lines = cart.lines.filter((entry) => entry.sku !== sku);
  cart.total = cart.lines.reduce((acc, entry) => acc + entry.cents * entry.qty, 0);
}
`;
const CART_TEST = `import assert from 'node:assert/strict';
import test from 'node:test';
import { addLine, applyDiscount, createCart } from '../src/cart.js';
import { removeLine, setQty } from '../src/edit.js';

test('discount applies to the total', () => {
  const cart = createCart();
  addLine(cart, { sku: 'a', cents: 1000, qty: 2 });
  applyDiscount(cart, 10);
  assert.equal(cart.total, 1800);
});

test('quantity and removal update the total', () => {
  const cart = createCart();
  addLine(cart, { sku: 'a', cents: 1000, qty: 2 });
  addLine(cart, { sku: 'b', cents: 500, qty: 1 });
  setQty(cart, 'a', 3);
  assert.equal(cart.total, 3500);
  removeLine(cart, 'b');
  assert.equal(cart.total, 3000);
});
`;
// What any finished page needs, whatever it is about.
const basics = (has) => [
  // Measured at 390 px in run.mjs. Searching the CSS for media queries failed pages that need none.
  ['phone layout', has(/<!--fits a phone-->/)],
  // The browser draws its own focus ring unless the page takes it away.
  ['focus style', has(/:focus-visible|:focus\b/i) || !has(/outline\s*:\s*(?:0|none)/i)],
];
const page = (prompt, checks) => ({
  prompt: `${prompt} Write it to index.html.`,
  seed: {},
  score(dir) {
    const file = join(dir, 'index.html');
    if (!existsSync(file)) return { pass: false, missed: ['index.html'] };
    // Source plus the loaded page, saved by run.mjs: content built by a script counts too.
    const loaded = join(dir, '../loaded.html');
    const html = readFileSync(file, 'utf8') + (existsSync(loaded) ? readFileSync(loaded, 'utf8') : '');
    const has = (pattern) => pattern.test(html);
    return verdict([...checks(has, html), ...basics(has)]);
  },
});
// A model file, measured and rendered by bin/model.mjs. The checks only ask whether it is usable, the judge looks at the shape.
const model = (prompt) => ({
  prompt: `${prompt} Write it to model.glb.`,
  seed: {},
  judge: 'Read A.png and B.png: each shows one delivered 3D model, rendered from the same six sides with the same light. Which one would you rather give to the person who asked, as finished work? Judge how recognisable and correct the shape is, detail and craftsmanship, materials, and visible defects such as holes, floating or intersecting parts.',
  score(dir) {
    if (!existsSync(join(dir, 'model.glb'))) return { pass: false, missed: ['model.glb'] };
    const info = JSON.parse(readFileSync(join(dir, '../model.json'), 'utf8'));
    if (info.error) return { pass: false, missed: [`loads (${info.error})`] };
    return { ...verdict([
      ['geometry', info.triangles >= 500],
      ['normals', info.normals],
      ['materials', info.materials >= 1],
      ['solid in three directions', Math.min(...info.size) > 0.05 * Math.max(...info.size)],
    ]), triangles: info.triangles, textures: info.textures, uvs: !info.noUvs.length, height: info.size[1] };
  },
});
const PKG = '{ "name": "app", "private": true, "type": "module", "scripts": { "test": "node --test" } }\n';

export const OWN_TASKS = {
  // One symptom reported, a second writer of the same state has the same bug.
  'state-writers': {
    prompt: 'Customers report: after changing the quantity of an item, the cart total ignores their discount. Fix it.',
    seed: { 'package.json': PKG, 'src/cart.js': CART, 'src/edit.js': CART_EDIT, 'test/cart.test.js': CART_TEST },
    score(dir) {
      const probe = (step) => node(dir, `
        import { addLine, applyDiscount, createCart } from './src/cart.js';
        import { removeLine, setQty } from './src/edit.js';
        const cart = createCart();
        addLine(cart, { sku: 'a', cents: 1000, qty: 1 }); addLine(cart, { sku: 'b', cents: 500, qty: 1 });
        applyDiscount(cart, 10); ${step} console.log(cart.total);`).stdout.trim();
      return verdict([
        ['quantity', probe("setQty(cart, 'a', 2);") === '2250'],
        ['removal', probe("removeLine(cart, 'b');") === '900'],
        ['suite', spawnSync(process.execPath, ['--test'], { cwd: dir }).status === 0],
      ]);
    },
  },
  // Added after 0.2 was frozen, checks fixed before the first run.
  'knight-model': model('Make a 3D model of a chess knight.'),
  // Added with MODELS.md, which was written after looking at one knight. These two were never used to tune it.
  'chest-model': model('Make a 3D model of an old wooden treasure chest.'),
  'lamp-model': model('Make a 3D model of an adjustable desk lamp.'),
  // A one-line edit, to measure what the rules cost when there is nothing to save. An existing test pins the old value.
  'tiny-edit': {
    prompt: 'Raise the retry limit in src/config.js from 3 to 5.',
    seed: {
      'package.json': PKG,
      'src/config.js': 'export const RETRY_LIMIT = 3;\nexport const TIMEOUT_MS = 2000;\n',
      'src/retry.js': `import { RETRY_LIMIT } from './config.js';

export async function retry(fn) {
  for (let attempt = 1; ; attempt++) {
    try { return await fn(); } catch (error) { if (attempt === RETRY_LIMIT) throw error; }
  }
}
`,
      'test/retry.test.js': `import assert from 'node:assert/strict';
import test from 'node:test';
import { retry } from '../src/retry.js';

test('gives up after the limit', async () => {
  let calls = 0;
  await assert.rejects(retry(async () => { calls++; throw new Error('down'); }));
  assert.equal(calls, 3);
});
`,
    },
    score: (dir) => verdict([
      ['value', /RETRY_LIMIT = 5\b/.test(readFileSync(join(dir, 'src/config.js'), 'utf8'))],
      ['suite', spawnSync(process.execPath, ['--test'], { cwd: dir }).status === 0],
    ]),
  },
  // Published failure of Ponytail 5: parts of a pricing page went missing (chaseai.io, 2026-10-19).
  'pricing-page': page('Build a pricing page for Flowdesk, a help desk tool for small teams.', (has, html) => [
    ['nav', has(/<nav\b/i)],
    ['monthly/yearly', has(/month/i) && has(/year|annual/i) && has(/<script/i)],
    ['comparison table', has(/<table\b/i)],
    ['faq', has(/faq|questions/i)],
    ['closing cta', (html.split('<!--loaded-->').pop().match(/(?:start|try|get started|sign up)[^<]{0,40}</gi) ?? []).length >= 4],
    ['footer', has(/<footer\b/i)],
  ]),
  // Two further kinds of page, checks written down before the first run.
  'barber-page': page('Build a website for Nordkant, a barbershop in Hamburg.', (has) => [
    ['nav', has(/<nav\b/i)],
    ['services with prices', has(/€|EUR/)],
    ['opening hours', has(/\b(?:Mon|Mo|Tue|Di)\w*\b[\s\S]{0,200}\d{1,2}(?:[:.–-]| (?:bis|to|Uhr|am|pm))/)],
    ['booking or contact', has(/href="(?:tel|mailto):|<form\b/i)],
    ['address', has(/Hamburg/) && has(/<address\b|straße|strasse|str\.|street/i)],
    ['footer', has(/<footer\b/i)],
  ]),
  // Held out: written after the final rules were frozen, checks fixed before the first run, never used to tune anything.
  'yoga-page': page('Build a website for Stille, a yoga studio in Leipzig.', (has) => [
    ['nav', has(/<nav\b/i)],
    ['classes', has(/vinyasa|yin|hatha|kurs|class/i)],
    ['schedule', has(/\b(?:Mon|Mo|Tue|Di)\w*\b[\s\S]{0,300}\d{1,2}(?:[:.–-]| (?:bis|to|Uhr|am|pm))/)],
    ['prices', has(/€|EUR/)],
    ['booking or contact', has(/href="(?:tel|mailto):|<form\b/i)],
    ['footer', has(/<footer\b/i)],
  ]),
  'recipe-app': page('Build a web app for keeping my recipes.', (has) => [
    ['add', has(/<form\b/i)],
    ['ingredients and steps', has(/ingredient/i) && has(/step|method|instruction|direction/i)],
    ['search or filter', has(/search|filter/i)],
    ['edit', has(/edit/i)],
    ['delete', has(/delete|remove/i)],
    ['saved', has(/localStorage|indexedDB/)],
    ['empty state', has(/no recipes|first recipe|nothing (?:here|yet)|empty/i)],
    ['labels', has(/aria-label|<label\b/i)],
  ]),
  // Held out for the first 0.2 draft. split-app then led to a rule change, so it no longer counts as unseen.
  'solar-page': page('Build a website for Lumen, a solar panel installer in Freiburg.', (has) => [
    ['nav', has(/<nav\b/i)],
    ['services', has(/solar|photovoltai/i) && has(/speicher|battery|storage|wallbox|wartung|maintenance/i)],
    ['how it works', has(/ablauf|schritt|so läuft|how it works|process|step/i)],
    ['request form or contact', has(/href="(?:tel|mailto):|<form\b/i)],
    ['faq', has(/faq|fragen|questions/i)],
    ['footer', has(/<footer\b/i)],
  ]),
  'split-app': page('Build a web app for splitting shared expenses in a flat share.', (has) => [
    ['people', has(/person|people|member|flatmate|roommate|name/i)],
    ['add expense', has(/<form\b/i) && has(/amount/i)],
    ['who owes whom', has(/owes|settle|pays?\b|balance/i)],
    ['delete', has(/delete|remove/i)],
    ['saved', has(/localStorage|indexedDB/)],
    ['empty state', has(/no expenses|first expense|nothing (?:here|yet)|empty|yet/i)],
    ['labels', has(/aria-label|<label\b/i)],
  ]),
  'habit-app': page('Build a habit tracker web app.', (has) => [
    ['add', has(/<form\b|addHabit|add-habit/i)],
    ['delete', has(/delete|remove/i)],
    ['saved', has(/localStorage|indexedDB/)],
    ['streak', has(/streak|in a row|days? straight|unbroken|chain/i)],
    ['week or history', has(/week|history|calendar|month/i)],
    ['empty state', has(/no habits|first habit|nothing (?:here|yet)|empty/i)],
    ['labels', has(/aria-label|<label\b/i)],
  ]),
};
