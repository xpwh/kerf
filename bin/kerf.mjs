#!/usr/bin/env node
// kerf [--still]: a full-screen installer for the Kerf plugin of Claude Code. No packages.
// --still (or KERF_STILL=1) shows the finished picture without any motion.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createScene, MENU, splitScreen } from './saw.mjs';

const ROOT = join(import.meta.dirname, '..');
const { argv, env, platform } = process;
const ID = 'kerf@kerf', USER = ['--scope', 'user'];
const NEXT = 'New Claude Code sessions use it. Open ones do after a restart.';
const INSTALL = { label: 'Install', note: 'for every folder on this computer', done: `Kerf is installed. ${NEXT}`,
  steps: [['Add the source', ['marketplace', 'add', 'xpwh/kerf', ...USER]], ['Install the plugin', ['install', ID, ...USER]]] };
const ENABLE = { label: 'Turn on', note: 'installed, but switched off', done: `Kerf is on. ${NEXT}`, steps: [['Turn the plugin on', ['enable', ID, ...USER]]] };
const UPDATE = { label: 'Update', note: 'get the latest version', done: `Kerf is up to date. ${NEXT}`,
  steps: [['Fetch the latest version', ['marketplace', 'update', 'kerf']], ['Update the plugin', ['update', ID, ...USER]]] };
const REMOVE = { label: 'Remove', note: 'take Kerf off this computer', sure: 'Press enter again to remove Kerf.', done: 'Kerf is removed. Open sessions keep it until a restart.',
  steps: [['Remove the plugin', ['uninstall', ID, ...USER]], ['Remove the source', ['marketplace', 'remove', 'kerf']]] };
const QUIT = { label: 'Quit', note: '' };

/** Reads `claude plugin list --json`. An install for one project only does not count. */
export function readPlugins(json) {
  const list = JSON.parse(json);
  return { kerf: list.find(({ id, scope }) => id === ID && scope === 'user'), ponytail: list.some(({ id, enabled }) => enabled && id.startsWith('ponytail@')) };
}
export const choices = ({ kerf }) => (kerf ? [...(kerf.enabled ? [] : [ENABLE]), UPDATE, REMOVE, QUIT] : [INSTALL, QUIT]);

/** Runs `claude plugin …`. A missing Claude Code has the code null. */
function plugin(args) {
  const paths = (env.PATH ?? env.Path ?? '').split(delimiter);
  // An npm install on Windows only leaves claude.cmd, which needs a shell.
  const script = platform === 'win32' && !paths.some((dir) => existsSync(join(dir, 'claude.exe'))) && paths.some((dir) => existsSync(join(dir, 'claude.cmd')));
  const how = { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true };
  const child = script ? spawn(['claude', 'plugin', ...args].join(' '), { ...how, shell: true }) : spawn('claude', ['plugin', ...args], how);
  let out = '', err = '';
  child.stdout.on('data', (chunk) => { out += chunk; });
  child.stderr.on('data', (chunk) => { err += chunk; });
  return new Promise((done) => { child.on('error', () => done({ code: null, out, err })); child.on('close', (code) => done({ code, out, err })); });
}

/** Turns grey pixels and lines of text into character cells. */
export function compose(pixels, cols, rows, texts) {
  const size = cols * rows, ch = new Uint32Array(size), fg = new Uint8Array(size), bg = new Uint8Array(size);
  const grey = (value) => Math.min(255, Math.round(value * 51) * 5); // fewer steps, fewer changed cells
  for (let i = 0; i < size; i++) {
    const x = i % cols, y = (i - x) / cols;
    fg[i] = grey(pixels[y * 2 * cols + x]); bg[i] = grey(pixels[(y * 2 + 1) * cols + x]);
    ch[i] = fg[i] === bg[i] ? 32 : 0x2580; // upper half block
  }
  for (const { x, y, text, light = 255, back = 0 } of texts) {
    if (y < 0 || y >= rows) continue;
    [...text].forEach((char, n) => {
      const at = Math.round(x) + n;
      if (at < 0 || at >= cols) return;
      const i = y * cols + at;
      ch[i] = char.codePointAt(0); fg[i] = light; bg[i] = back;
    });
  }
  return { ch, fg, bg };
}

const TRUE_COLOR = platform === 'win32' || /truecolor|24bit/i.test(env.COLORTERM ?? '');
const paint = (code, grey) => (TRUE_COLOR ? `${code};2;${grey};${grey};${grey}` : `${code};5;${grey < 6 ? 16 : grey > 247 ? 231 : 232 + Math.round((grey - 8) / 10.4)}`);

/** Only the cells that changed since the last frame. */
export function changes(cells, before, cols) {
  let out = '', fg = -1, bg = -1, next = -1;
  for (let i = 0; i < cells.ch.length; i++) {
    if (before && cells.ch[i] === before.ch[i] && cells.bg[i] === before.bg[i] && (cells.fg[i] === before.fg[i] || cells.ch[i] === 32)) continue;
    if (i !== next || i % cols === 0) out += `\x1b[${Math.floor(i / cols) + 1};${i % cols + 1}H`;
    if (cells.fg[i] !== fg) out += `\x1b[${paint(38, fg = cells.fg[i])}m`;
    if (cells.bg[i] !== bg) out += `\x1b[${paint(48, bg = cells.bg[i])}m`;
    out += String.fromCodePoint(cells.ch[i]);
    next = i + 1;
  }
  return out;
}

function main() {
  const { stdin, stdout } = process;
  if (argv.includes('--help') || argv.includes('-h') || !stdin.isTTY || !stdout.isTTY) {
    return console.log(`kerf [--still]\nInstalls, updates or removes the Kerf plugin for Claude Code. Needs a real terminal.\n--still turns the animation off.\n\nWithout the menu:\n${INSTALL.steps.map(([, args]) => `claude plugin ${args.join(' ')}`).join('\n')}`);
  }
  const still = argv.includes('--still') || Boolean(env.KERF_STILL);
  const { version } = JSON.parse(readFileSync(join(ROOT, '.claude-plugin/plugin.json'), 'utf8'));

  let started = performance.now(), last = started, timer, scene, before = null, over = false;
  let chosen = 0, place = null, speed = 0, moved = -9, barAt = 0;
  let found = null, items = [], note = '', sure = false, job = null, leaving = null;

  let gap = 1;
  const layout = () => { gap = stdout.rows >= 32 ? 2 : 1; scene = createScene(stdout.columns, stdout.rows, 4 * gap + 6); before = null; place = null; };
  const time = () => (performance.now() - started) / 1000;

  function texts(t) {
    const { left, menuTop, W, H } = scene, room = W - left * 2, rows = H / 2, lines = [];
    const slide = (n) => (still ? 0 : -(Math.max(0, 1 - (t - MENU - n * 0.05) / 0.16) ** 2) * (left + 60));
    const add = (n, line) => { if (still || t > MENU + n * 0.05) lines.push({ ...line, x: line.x + slide(n) }); };
    if (job) {
      job.steps.forEach(([label], n) => {
        const state = n < job.at ? 'done' : n > job.at ? '' : job.lines ? 'failed' : 'working…';
        lines.push({ x: left + 8, y: menuTop + n * gap, text: ` ${label.padEnd(28)}${state}`, light: n > job.at ? 90 : n < job.at ? 150 : 255 });
      });
      const top = menuTop + job.steps.length * gap + 1;
      job.lines?.slice(0, rows - top - 3).forEach((text, n) => lines.push({ x: left + 9, y: top + n, text: text.slice(0, W - left - 9), light: n ? 170 : 255 }));
    } else {
      items.forEach(({ label, note: about }, n) => {
        const on = n === chosen, text = ` ${n + 1}  ${label.padEnd(12)}${about} `;
        add(n, { x: left + 8, y: menuTop + n * gap, text: text.slice(0, W - left - 8), light: on ? 255 : 150 });
        // The bar shoots out of the blade.
        const width = Math.round(Math.min(1, still ? 1 : (t - barAt) / 0.13) * Math.min(text.length, W - left - 8));
        if (on) add(n, { x: left + 8, y: menuTop + n * gap, text: text.slice(0, width), light: 0, back: 255 });
      });
      if (note) add(4, { x: left, y: rows - 4, text: note.slice(0, room), light: 255 });
    }
    const state = !found ? 'looking for Kerf…' : !found.kerf ? 'not installed' : `installed: ${found.kerf.version}${found.kerf.enabled ? '' : ', off'}`;
    const keys = !job ? 'arrows, enter   q: quit' : job.lines ? 'any key: back' : 'please wait';
    add(4, { x: left, y: rows - 2, text: state, light: 150 });
    add(4, { x: Math.max(left + state.length + 2, left + room - keys.length - version.length - 3), y: rows - 2, text: `${keys}   ${version}`, light: 110 });
    return lines;
  }

  function frame() {
    if (over) return;
    const now = performance.now(), step = Math.min(0.05, (now - last) / 1000), t = still ? 60 : (now - started) / 1000;
    last = now;
    const busy = job && !job.lines, goal = (scene.menuTop + (job ? Math.min(job.at, job.steps.length - 1) : chosen) * gap) * 2 + 0.5;
    if (place === null || still) place = goal;
    speed += ((goal - place) * 520 - speed * 26) * step; place += speed * step; // a spring that overshoots
    if (busy && t - moved > 0.3) moved = t; // sparks while it works
    const visible = (job || items.length) && (still || t > MENU);
    const cursor = visible && { x: scene.left + 3.5, y: place, turn: still ? 0 : now / (busy ? 40 : 110), moved: still ? -9 : moved };
    let cells = compose(scene.draw(t, cursor), scene.W, scene.H / 2, texts(t));
    if (leaving) {
      const part = still ? 1 : (now - leaving.at) / 520;
      if (part >= 1) return close();
      cells = splitScreen(cells, scene.W, scene.H / 2, part);
    }
    if (!stdout.writableNeedDrain) {
      const out = changes(cells, before, scene.W);
      if (out) stdout.write(`\x1b[?2026h${out}\x1b[?2026l`);
      before = cells;
    }
    if (!still || leaving) timer = setTimeout(frame, t < 3 || leaving || Math.abs(speed) > 1 ? 14 : 33);
  }
  const redraw = () => { if (still) frame(); };

  function close() {
    if (over) return;
    over = true;
    clearTimeout(timer);
    stdin.setRawMode(false); stdin.pause(); stdin.removeListener('data', key); stdout.removeListener('resize', resized);
    stdout.write('\x1b[0m\x1b[?25h\x1b[?1049l');
  }
  const leave = () => { leaving ??= { at: performance.now() }; redraw(); };
  const pick = (n) => { if (n === chosen) return; chosen = n; moved = barAt = time(); note = ''; sure = false; };

  async function look() {
    const { code, out, err } = await plugin(['list', '--json']);
    found = {}; chosen = 0; barAt = Math.max(time(), MENU); note = '';
    if (code === 0) {
      found = readPlugins(out); items = choices(found);
      if (found.ponytail) note = 'Ponytail is on too. Turn one of them off with /plugin.';
    } else { items = [QUIT]; note = code === null ? 'Claude Code is missing. Get it at claude.com/claude-code' : `Claude Code answered: ${(err || out).trim().split('\n')[0]}`; }
    redraw();
  }
  async function start(item) {
    if (item === QUIT) return leave();
    if (item.sure && !sure) { sure = true; note = item.sure; return; }
    sure = false; note = '';
    const mine = job = { steps: item.steps, at: 0, lines: null };
    let failed = null;
    for (; mine.at < item.steps.length; mine.at++) {
      redraw();
      const { code, out, err } = await plugin(item.steps[mine.at][1]);
      if (over || leaving) return;
      if (code !== 0) { failed = (err || out).trim().split(/\r?\n/); break; }
    }
    await look();
    mine.lines = failed ?? [item.done];
    redraw();
  }
  function key(data) {
    if (leaving) return;
    const text = String(data);
    if (text === '\x03') return leave();
    // The first key skips the intro.
    if (!still && time() < MENU + 0.4) started = performance.now() - (MENU + 0.6) * 1000;
    if (job) { if (job.lines) { job = null; barAt = time(); } } else if (text === 'q' || text === '\x1b') leave();
    else if (!items.length) return;
    else if (/^\x1b[[O]A$/.test(text) || text === 'k') pick((chosen + items.length - 1) % items.length);
    else if (/^\x1b[[O]B$/.test(text) || text === 'j' || text === '\t') pick((chosen + 1) % items.length);
    else if (items[Number(text) - 1]) { pick(Number(text) - 1); start(items[chosen]); } else if (text === '\r') start(items[chosen]);
    redraw();
  }
  function resized() { layout(); stdout.write('\x1b[0m\x1b[2J'); redraw(); }

  stdout.write('\x1b[?1049h\x1b[?25l\x1b[0m\x1b[2J');
  process.on('exit', () => close());
  stdin.setRawMode(true); stdin.resume(); stdin.on('data', key);
  stdout.on('resize', resized);
  layout();
  started = last = performance.now();
  frame();
  look();
}

// npm starts this file through a link, so compare the real paths.
if (argv[1] && import.meta.url === pathToFileURL(realpathSync(argv[1])).href) main();
