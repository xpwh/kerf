#!/usr/bin/env node
// kerf [folder] [--still]: a full-screen menu that starts Claude Code with this plugin. No packages.
// --still (or KERF_STILL=1) shows the finished picture without any motion.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, delimiter, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { createScene, MENU, splitScreen } from './saw.mjs';

const ROOT = join(import.meta.dirname, '..');
const { env, platform } = process;
const ITEMS = [
  { label: 'Start Claude here', note: 'new session with Kerf', args: [] },
  { label: 'Continue', note: 'the last session in this folder', args: ['--continue'] },
  { label: 'Trim', note: 'list code that can go', args: ['/kerf:trim'] },
  { label: 'Check a page', note: 'errors, overflow, cut-off text', ask: 'Page (file or URL)' },
  { label: 'Change folder', note: 'type a path or drop a folder here', ask: 'Folder' },
];

export const claudeArgs = (item) => ['--plugin-dir', ROOT, ...item.args];
/** Dropped paths arrive in quotes, sometimes with escaped spaces. */
export const cleanPath = (text) => text.trim().replace(/^(['"])(.*)\1$/, '$2').replace(platform === 'win32' ? /$^/ : /\\ /g, ' ').replace(/^~(?=$|[\\/])/, homedir());

function ponytailIsOn() {
  try {
    const { enabledPlugins = {} } = JSON.parse(readFileSync(join(env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'), 'settings.json'), 'utf8'));
    return Object.entries(enabledPlugins).some(([name, on]) => on && name.startsWith('ponytail@'));
  } catch { return false; }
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

/** Opened by an agent, the launcher inherits that session's private variables. The new Claude must not take them for its own. */
export const freshEnv = (from) => (from.CLAUDECODE ? Object.fromEntries(Object.entries(from).filter(([name]) =>
  !/^(?:CLAUDECODE|CLAUDE_PID|CLAUDE_EFFORT|CLAUDE_AGENT_SDK_VERSION|CLAUDE_CODE_(?:ENTRYPOINT|EXECPATH|TASK_LIST_ID|(?:CHILD|MESSAGING|SESSION|STARTER|STARTUP)_\w+))$/.test(name))) : from);

function runClaude(args, cwd) {
  const paths = (env.PATH ?? env.Path ?? '').split(delimiter);
  // An npm install on Windows only leaves claude.cmd, which needs a shell.
  const script = platform === 'win32' && !paths.some((dir) => existsSync(join(dir, 'claude.exe'))) && paths.some((dir) => existsSync(join(dir, 'claude.cmd')));
  const how = { cwd, stdio: 'inherit', env: freshEnv(env) };
  const child = script ? spawn(['claude', ...args.map((arg) => `"${arg}"`)].join(' '), { ...how, shell: true }) : spawn('claude', args, how);
  process.on('SIGINT', () => {}); // Ctrl+C belongs to Claude now
  child.on('error', () => { console.error('Claude Code was not found. Install it from https://claude.com/claude-code, then run kerf again.'); process.exitCode = 1; });
  child.on('close', (code) => { process.exitCode = code ?? 1; });
}

function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { still: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } });
  const { stdin, stdout } = process;
  if (values.help || !stdin.isTTY || !stdout.isTTY) {
    return console.log('kerf [folder] [--still]\nA menu that starts Claude Code with the Kerf plugin. Needs a real terminal.\n--still turns the animation off.');
  }
  const still = values.still || Boolean(env.KERF_STILL);
  const { version } = JSON.parse(readFileSync(join(ROOT, '.claude-plugin/plugin.json'), 'utf8'));
  const warning = ponytailIsOn() ? 'Ponytail is on too. Turn it off with /plugin, or two rule sets apply.' : '';

  let folder = resolve(cleanPath(positionals[0] ?? '.'));
  let note = '';
  if (!existsSync(folder) || !statSync(folder).isDirectory()) { note = `${folder} is not a folder.`; folder = process.cwd(); }
  let started = performance.now(), last = started, timer, scene, before = null, over = false;
  let chosen = 0, place = null, speed = 0, moved = -9, barAt = 0;
  let asking = null, typed = '', result = null, busy = false, leaving = null;

  let gap = 1;
  const layout = () => { gap = stdout.rows >= 32 ? 2 : 1; scene = createScene(stdout.columns, stdout.rows, ITEMS.length * gap + 5); before = null; place = null; };
  const cut = (text, width) => (text.length > width ? `…${text.slice(1 - Math.max(2, width))}` : text);

  function texts(t) {
    const { left, menuTop, W, H } = scene, room = W - left * 2, rows = H / 2, lines = [];
    const slide = (n) => (still ? 0 : -(Math.max(0, 1 - (t - MENU - n * 0.05) / 0.16) ** 2) * (left + 60));
    const add = (n, line) => { if (still || t > MENU + n * 0.05) lines.push({ ...line, x: line.x + slide(n) }); };
    if (result) {
      result.slice(0, rows - menuTop - 3).forEach((text, n) => lines.push({ x: left, y: menuTop + n, text: text.slice(0, room), light: n ? 200 : 255 }));
    } else if (asking) {
      lines.push({ x: left, y: menuTop, text: asking.ask, light: 160 }, { x: left, y: menuTop + 1, text: `${cut(typed, room - 1)}█` });
    } else {
      ITEMS.forEach(({ label, note: about }, n) => {
        const on = n === chosen, text = ` ${n + 1}  ${label.padEnd(20)}${about} `;
        add(n, { x: left + 8, y: menuTop + n * gap, text: text.slice(0, W - left - 8), light: on ? 255 : 150 });
        // The bar shoots out of the blade.
        const width = Math.round(Math.min(1, still ? 1 : (t - barAt) / 0.13) * Math.min(text.length, W - left - 8));
        if (on) add(n, { x: left + 8, y: menuTop + n * gap, text: text.slice(0, width), light: 0, back: 255 });
      });
    }
    const keys = busy ? 'checking…' : result ? 'any key: back' : asking ? 'enter: go   esc: back' : 'arrows, enter   q: quit';
    if (note || warning) add(ITEMS.length, { x: left, y: rows - 4, text: (note || warning).slice(0, room), light: 255 });
    add(ITEMS.length, { x: left, y: rows - 2, text: cut(`${folder}`, room - 45), light: 150 });
    add(ITEMS.length, { x: Math.max(left, left + room - keys.length - version.length - 3), y: rows - 2, text: `${keys}   ${version}`, light: 110 });
    return lines;
  }

  function frame() {
    if (over) return;
    const now = performance.now(), step = Math.min(0.05, (now - last) / 1000), t = still ? 60 : (now - started) / 1000;
    last = now;
    const goal = (scene.menuTop + chosen * gap) * 2 + 0.5;
    if (place === null || still) place = goal;
    speed += ((goal - place) * 520 - speed * 26) * step; place += speed * step; // a spring that overshoots
    const visible = !asking && !result && (still || t > MENU);
    const cursor = visible && { x: scene.left + 3.5, y: place, turn: still ? 0 : now / (busy ? 40 : 110), moved: still ? -9 : moved };
    let cells = compose(scene.draw(t, cursor), scene.W, scene.H / 2, texts(t));
    if (leaving) {
      const part = still ? 1 : (now - leaving.at) / 520;
      if (part >= 1) return close(leaving.then);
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

  function close(then) {
    if (over) return;
    over = true;
    clearTimeout(timer);
    stdin.setRawMode(false); stdin.pause(); stdin.removeListener('data', key); stdout.removeListener('resize', resized);
    stdout.write('\x1b[0m\x1b[?25h\x1b[?2004l\x1b[?1049l');
    then?.();
  }
  const leave = (then) => { leaving ??= { at: performance.now(), then }; redraw(); };
  const pick = (n) => { if (n !== chosen) { chosen = n; moved = barAt = (performance.now() - started) / 1000; } note = ''; };

  function open(item) {
    if (item.ask) { asking = item; typed = ''; return; }
    leave(() => runClaude(claudeArgs(item), folder));
  }
  function submit() {
    const item = asking, text = cleanPath(typed);
    asking = null;
    if (!text) return;
    if (item.ask === 'Folder') {
      const path = resolve(folder, text);
      if (existsSync(path) && statSync(path).isDirectory()) { folder = path; note = `Now in ${basename(path) || path}.`; } else note = `${path} is not a folder.`;
      return;
    }
    busy = true; result = [`Checking ${text}`];
    const child = spawn(process.execPath, [join(ROOT, 'bin/look.mjs'), text], { cwd: folder });
    let out = '';
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => { out += chunk; });
    child.on('close', () => { busy = false; if (!over) { result = out.trim().split(/\r?\n/); redraw(); } });
  }
  function key(data) {
    if (leaving) return;
    const text = String(data);
    if (text === '\x03') return leave();
    // The first key skips the intro.
    if (!still && performance.now() - started < (MENU + 0.4) * 1000) started = performance.now() - (MENU + 0.6) * 1000;
    if (result) { if (!busy) result = null; } else if (asking) {
      const plain = text.replace(/\x1b\[20[01]~/g, '');
      if (plain === '\x1b') asking = null;
      else if (plain === '\x7f' || plain === '\b') typed = typed.slice(0, -1);
      else if (!plain.startsWith('\x1b')) { typed += plain.replace(/[\x00-\x1f]/g, ''); if (/[\r\n]/.test(plain)) submit(); }
    } else if (/^\x1b[[O]A$/.test(text) || text === 'k') pick((chosen + ITEMS.length - 1) % ITEMS.length);
    else if (/^\x1b[[O]B$/.test(text) || text === 'j' || text === '\t') pick((chosen + 1) % ITEMS.length);
    else if (ITEMS[Number(text) - 1]) { pick(Number(text) - 1); open(ITEMS[chosen]); } else if (text === '\r') open(ITEMS[chosen]);
    else if (text === 'q' || text === '\x1b') leave();
    redraw();
  }
  function resized() { layout(); stdout.write('\x1b[0m\x1b[2J'); redraw(); }

  stdout.write('\x1b[?1049h\x1b[?25l\x1b[?2004h\x1b[0m\x1b[2J');
  process.on('exit', () => close());
  stdin.setRawMode(true); stdin.resume(); stdin.on('data', key);
  stdout.on('resize', resized);
  layout();
  started = last = performance.now();
  frame();
}

// npm starts this file through a link, so compare the real paths.
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) main();
