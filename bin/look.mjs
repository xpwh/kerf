#!/usr/bin/env node
// look.mjs <file or URL> [--do "<js>"]... [--text]
// look.mjs <model.py or model.glb> [--text] measures a 3D model and shows six sides of it. A .py is built first, in Blender with kit.py.
// One command instead of a hand-written browser test: errors, overflow, cut-off text and unnamed controls as text,
// desktop and phone as one picture. Each --do runs in the page, prints what it returns and adds that state to the picture.
// --text skips the picture, for the check after a fix. Exit code 1 means an error or a failed --do.
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { build } from './blender.mjs';
import { openChrome } from './chrome.mjs';
import { describe, renderModel } from './model.mjs';

const DEADLINE = 30000; // An endless script in the page must not hold up the session.
const COLUMNS = 3;
const COLUMN = 1200; // Longer pages continue in the next column, so the picture stays readable.

// The width is passed in: on an emulated phone innerWidth grows along with whatever sticks out.
const audit = (screen) => `(() => {
  const name = (el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\\s+/)[0] : '');
  const shown = (el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  const scrolls = (el) => { for (let up = el.parentElement; up && up !== document.body; up = up.parentElement) if (getComputedStyle(up).overflowX !== 'visible') return true; return false; };
  const all = [...document.body.querySelectorAll('*')];
  const wide = document.documentElement.scrollWidth > ${screen + 1} ? all.filter((el) => shown(el) && !scrolls(el) && el.getBoundingClientRect().right > ${screen + 1}) : [];
  const unnamed = all.filter((el) => shown(el) && el.matches('button, a[href], input:not([type=hidden]), select, textarea, img')
    && !(el.matches('img') ? el.hasAttribute('alt') : el.innerText?.trim() || el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.title || el.labels?.length || el.querySelector('img[alt]:not([alt=""]), svg title')));
  // Text that is partly visible but cut by the edge of a drawing or of a box that hides its overflow.
  const isCut = (node) => {
    const el = node.parentElement;
    if (!node.data.trim() || !shown(el) || el.closest('[aria-hidden=true], select, option, script, style')) return false;
    const range = document.createRange();
    range.selectNodeContents(node);
    const lines = [...range.getClientRects()].filter((line) => line.width > 2 && line.height > 2);
    let { position } = getComputedStyle(el);
    for (let up = el; up && up !== document.documentElement; up = up.parentElement) {
      const style = getComputedStyle(up);
      const contains = up === el || position !== 'fixed' && (position !== 'absolute' || style.position !== 'static');
      if (!contains) continue;
      if (up !== el) position = style.position;
      const hides = (axis) => /hidden|clip/.test(axis) && style.textOverflow !== 'ellipsis';
      const box = up.getBoundingClientRect();
      if (box.width < 3 || box.height < 3) return false; // text for screen readers only
      for (const line of lines) {
        if (line.right <= box.left || line.left >= box.right || line.bottom <= box.top || line.top >= box.bottom) continue;
        if (hides(style.overflowX) && Math.max(box.left - line.left, line.right - box.right) > 4) return true;
        // Line boxes are taller than their letters, so a small vertical excess is normal.
        if (hides(style.overflowY) && Math.max(box.top - line.top, line.bottom - box.bottom) > line.height * 0.3) return true;
      }
    }
    return false;
  };
  const cut = [];
  for (const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); walker.nextNode();) if (isCut(walker.currentNode)) cut.push(walker.currentNode);
  return {
    wide: wide.slice(-3).map(name),
    unnamed: [...new Set(unnamed.map(name))].slice(0, 5),
    cut: cut.slice(0, 3).map((node) => '"' + node.data.trim().slice(0, 40) + '" in ' + name(node.parentElement.closest('svg') ?? node.parentElement)),
  };
})()`;

// An expression, or statements with return.
async function run(chrome, code) {
  try { return await chrome.evaluate(code); } catch (error) {
    if (!/SyntaxError/.test(error.message)) throw error;
    return chrome.evaluate(`(async () => { ${code} })()`);
  }
}

async function main() {
  const { values, positionals: [target] } = parseArgs({ allowPositionals: true, options: { do: { type: 'string', multiple: true, default: [] }, text: { type: 'boolean' } } });
  if (!target) throw new Error('usage: look.mjs <file or URL> [--do "<js>"]... [--text]');
  const url = /^https?:/.test(target) ? target : pathToFileURL(resolve(target)).href;
  if (url.startsWith('file:') && !existsSync(resolve(target))) throw new Error(`${target} does not exist`);

  if (/\.(?:glb|py)$/i.test(target)) {
    const model = /\.py$/i.test(target) ? build(target) : resolve(target);
    const picture = values.text ? undefined : join(tmpdir(), `kerf-look-${process.pid}.jpg`);
    const info = await renderModel(model, picture);
    if (info.error) throw new Error(info.error);
    console.log(describe(info).join('\n'));
    if (picture) console.log(`picture (front, front left, left; back, back right, above): ${picture.replaceAll('\\', '/')}`);
    return;
  }

  const browsers = [];
  const closeAll = () => Promise.all(browsers.map((chrome) => chrome.close()));
  setTimeout(async () => { console.error(`look: the page did not settle within ${DEADLINE / 1000} s`); await closeAll(); process.exit(1); }, DEADLINE).unref();

  // Desktop and phone each get their own browser: at the same time, and neither sees what the other saved.
  const view = async ([label, width, height, scale]) => {
    const phone = label === 'phone';
    const chrome = await openChrome();
    browsers.push(chrome);
    // Reduced motion puts entrance effects in their final state, so nothing is missing from the picture.
    await chrome.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await chrome.open(url, width, height, phone);
    const shots = [];
    const steps = [];
    const findings = [];
    const take = async (part) => {
      if (values.text) return;
      const file = join(temp, `${label}-${part}.jpg`);
      const tallest = Math.floor(COLUMNS * COLUMN / scale);
      await chrome.save(file, true, tallest);
      shots.push({ file, width: width * scale, height: scale * Math.min(tallest, await chrome.evaluate('document.documentElement.scrollHeight')) });
    };
    if (!phone) await take('start');
    for (const [i, code] of values.do.entries()) {
      // A failed step still gets its picture, so one run is enough to see why.
      steps.push(await run(chrome, code).then(
        (value) => ({ says: typeof value === 'string' ? value : JSON.stringify(value) ?? 'ok' }),
        (error) => ({ failed: true, says: `FAILED, ${error.message.split('\n')[0]}` })));
      if (!phone) await take(i);
    }
    if (phone) await take('end');
    const tall = await chrome.evaluate('document.documentElement.scrollHeight');
    if (tall > 15000) findings.push(`${label} ${width}px: the page is ${tall} px tall`);
    const { wide, unnamed, cut } = await chrome.evaluate(audit(width));
    if (wide.length) findings.push(`${label} ${width}px: wider than the screen: ${wide.join(', ')}`);
    if (cut.length) findings.push(`${label} ${width}px: text cut off: ${cut.join(', ')}`);
    if (unnamed.length && !phone) findings.push(`no accessible name: ${unnamed.join(', ')}`);
    if (phone) {
      await chrome.size(320, 700, true);
      const narrow = (await chrome.evaluate(audit(320))).wide;
      if (narrow.length) findings.push(`phone 320px: wider than the screen: ${narrow.join(', ')}`);
    }
    return { chrome, shots, steps, findings };
  };

  const temp = mkdtempSync(join(tmpdir(), 'kerf-look-'));
  try {
    const [desktop, phone] = await Promise.all([['desktop', 1280, 800, 0.42], ['phone', 390, 844, 0.46]].map(view));
    desktop.steps.forEach(({ says, failed }, i) => {
      console.log(`do ${i + 1}: ${says}`);
      if (!failed && phone.steps[i].failed) console.log(`do ${i + 1} on the phone: ${phone.steps[i].says}`);
    });
    const errors = [...new Set([...desktop.chrome.logs, ...phone.chrome.logs].map((line) => `error: ${line.split('\n').slice(0, 2).join(' ')}`))];
    const findings = [...errors, ...desktop.findings, ...phone.findings];
    if (errors.length || [...desktop.steps, ...phone.steps].some(({ failed }) => failed)) process.exitCode = 1;
    console.log(findings.length ? findings.join('\n') : 'no errors, no overflow at 1280, 390 and 320, no text cut off, every control has a name');
    if (values.text) return;

    const shots = [...desktop.shots, ...phone.shots];
    const strips = shots.flatMap(({ file, width, height }) => Array.from({ length: Math.ceil(height / COLUMN) }, (_, i) =>
      `<div style="width:${width}px;height:${Math.min(COLUMN, height - i * COLUMN)}px;background:url('${pathToFileURL(file).href}') 0 ${-i * COLUMN}px/${width}px auto"></div>`));
    const total = shots.reduce((sum, { width, height }) => sum + (width + 12) * Math.ceil(height / COLUMN), 0);
    const layout = join(temp, 'sheet.html');
    writeFileSync(layout, `<!doctype html><title>look</title><body style="margin:0;display:flex;gap:12px;align-items:flex-start;background:#888">${strips.join('')}`);
    await desktop.chrome.open(pathToFileURL(layout).href, Math.ceil(total), 200);
    const sheet = join(tmpdir(), `kerf-look-${process.pid}.jpg`);
    await desktop.chrome.save(sheet, true);
    console.log(`picture (desktop left, one column per state, phone right): ${sheet.replaceAll('\\', '/')}`);
  } finally {
    await closeAll();
    rmSync(temp, { recursive: true, force: true });
  }
}

main().catch((error) => { console.error(`look: ${error.message}`); process.exitCode = 1; });
