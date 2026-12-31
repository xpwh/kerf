// node bench/run.mjs --out <dir> [--runs 3] [--tasks a,b] [--arms none,kerf] [--model claude-opus-5-6] [--workers 4] [--from 1]
// --rescore checks finished cells again without starting sessions.
// Needs a clone of github.com/DietrichGebert/ponytail in PONYTAIL_DIR, Python, and a signed-in `claude`.
// Every cell is a real Claude Code session with shell access and costs tokens.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';
import { openChrome } from '../bin/chrome.mjs';
import { renderModel } from '../bin/model.mjs';
import { uncheckedEdits } from '../hooks/kerf.mjs';
import { OWN_TASKS, PONYTAIL_TASKS } from './tasks.mjs';

const { values: opt } = parseArgs({ options: {
  out: { type: 'string' }, runs: { type: 'string', default: '3' }, tasks: { type: 'string' },
  arms: { type: 'string', default: 'none,ponytail,kerf' }, model: { type: 'string', default: 'claude-opus-5-6' },
  workers: { type: 'string', default: '4' }, from: { type: 'string', default: '1' }, rescore: { type: 'boolean' },
} });
const PONYTAIL = resolve(process.env.PONYTAIL_DIR);
const PLUGIN = { ponytail: PONYTAIL, kerf: fileURLToPath(new URL('..', import.meta.url)) };
const PY = process.platform === 'win32' ? 'py' : 'python3';
const py = (code, ...args) => {
  const { stdout, stderr } = spawnSync(PY, ['-c', `import sys,json\nsys.path.insert(0,sys.argv[1])\nimport tasks\nfrom pathlib import Path\n${code}`,
    join(PONYTAIL, 'benchmarks/agentic'), ...args], { encoding: 'utf8', timeout: 60000 });
  try { return JSON.parse(stdout.trim().split('\n').pop()); } catch { throw new Error(stderr || stdout); }
};

const tasks = { ...OWN_TASKS };
for (const id of PONYTAIL_TASKS) {
  const task = py('t=tasks.TASKS[sys.argv[2]]\ns=t.get("seed") or {}\nprint(json.dumps({"prompt":t["prompt"],"seed":s if isinstance(s,dict) else {t["file"]:s}}))', id);
  tasks[id] = { ...task, score: (dir) => {
    const { correct, safe, reason } = py('print(json.dumps(tasks.TASKS[sys.argv[2]]["score"](Path(sys.argv[3]))))', id, dir);
    return { pass: Boolean(correct && safe), missed: correct && safe ? [] : [reason] };
  } };
}

const files = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name))
  .filter((path) => !/node_modules|__pycache__|[\\/]\.|[\\/]_/.test(path.slice(dir.length)));
const isTest = (path) => /[\\/]tests?[\\/]|[\\/]test_|[._]test\./.test(path);

function measure(task, dir) {
  const code = files(dir).filter((path) => ['.py', '.js', '.mjs', '.html', '.css'].includes(extname(path)));
  const seeded = Object.entries(task.seed).filter(([path]) => /\.(py|js)$/.test(path) && !isTest(`/${path}`)).map(([, text]) => text).join('\n');
  const source = code.filter((path) => !isTest(path.slice(dir.length))).map((path) => readFileSync(path, 'utf8')).join('\n');
  const lines = (text) => text.split('\n').filter((line) => line.trim()).length;
  return { lines: lines(source) - lines(seeded), gzip: gzipSync(source).length - gzipSync(seeded).length };
}

async function saveLoaded(dir) {
  const model = join(dir, 'model.glb');
  if (existsSync(model)) writeFileSync(join(dir, '../model.json'), JSON.stringify(await renderModel(model, join(dir, '../page.png'))));
  const page = join(dir, 'index.html');
  if (!existsSync(page)) return;
  const chrome = await openChrome();
  try {
    await chrome.open(pathToFileURL(page).href);
    const html = await chrome.evaluate('document.documentElement.outerHTML');
    await chrome.open(pathToFileURL(page).href, 390, 844, true);
    const fits = await chrome.evaluate('document.documentElement.scrollWidth') <= 391;
    writeFileSync(join(dir, '../loaded.html'), `<!--loaded-->${fits ? '<!--fits a phone-->' : ''}${html}`);
  } finally { await chrome.close(); }
}

async function rescore(id, arm, run) {
  const base = join(opt.out, `${id}.${arm}.${run}`);
  const file = join(base, 'result.json');
  if (!existsSync(file)) return;
  const old = JSON.parse(readFileSync(file, 'utf8'));
  await saveLoaded(join(base, 'work'));
  const fresh = { ...old, ...tasks[id].score(join(base, 'work')) };
  writeFileSync(file, JSON.stringify(fresh, null, 2));
  if (String(old.missed) !== String(fresh.missed)) console.log(`${id} ${arm} #${run}: ${old.missed || 'pass'} -> ${fresh.missed.join() || 'pass'}`);
}

async function cell(id, arm, run) {
  const task = tasks[id];
  const base = join(opt.out, `${id}.${arm}.${run}`);
  const dir = join(base, 'work');
  mkdirSync(dir, { recursive: true });
  for (const [path, text] of Object.entries(task.seed)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  const args = ['-p', task.prompt, '--model', opt.model, '--permission-mode', 'bypassPermissions', '--output-format', 'stream-json',
    '--verbose', '--setting-sources', 'project,local', '--strict-mcp-config', '--max-budget-usd', '3'];
  if (PLUGIN[arm]) args.push('--plugin-dir', PLUGIN[arm]);
  const child = spawn('claude', args, { cwd: dir, stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env,
    CLAUDE_CODE_DISABLE_CLAUDE_MDS: '1', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1', PONYTAIL_STATE_DIR: join(base, 'state') } });
  const timer = setTimeout(() => child.kill(), 15 * 60 * 1000);
  let stream = '';
  child.stdout.on('data', (chunk) => { stream += chunk; });
  await new Promise((done) => child.on('close', done));
  clearTimeout(timer);
  writeFileSync(join(base, 'stream.jsonl'), stream);
  const events = stream.split('\n').filter(Boolean).map((line) => JSON.parse(line));
  const end = events.findLast((event) => event.type === 'result');
  const tools = events.filter((event) => event.type !== 'user' || JSON.stringify(event.message.content).includes('"tool_result"'));
  await saveLoaded(dir);
  const result = {
    task: id, arm, run, ...task.score(dir), ...measure(task, dir), cost: end?.total_cost_usd, seconds: end && end.duration_ms / 1000,
    modelSeconds: end && end.duration_api_ms / 1000, // without the time commands ran, which depends on what else the computer does
    turns: end?.num_turns, output: end?.usage.output_tokens, unchecked: uncheckedEdits(tools.map((event) => JSON.stringify(event))),
    nudged: stream.includes('no successful check ran after the last edit'), reply: end?.result,
  };
  writeFileSync(join(base, 'result.json'), JSON.stringify(result, null, 2));
  console.log(`${id} ${arm} #${run}: ${result.pass ? 'pass' : `MISS ${result.missed}`}, ${result.lines} lines, $${result.cost?.toFixed(3)}, ${result.seconds?.toFixed(0)}s, unchecked ${result.unchecked.length}${result.nudged ? ', nudged' : ''}`);
}

const queue = [];
for (let run = Number(opt.from); run <= Number(opt.runs); run++)
  for (const id of opt.tasks?.split(',') ?? Object.keys(tasks))
    for (const arm of opt.arms.split(',')) queue.push([id, arm, run]);
await Promise.all(Array.from({ length: Number(opt.workers) }, async () => {
  while (queue.length) { const next = queue.shift(); await (opt.rescore ? rescore : cell)(...next).catch((error) => console.log(next.join(' '), 'ERROR', error.message)); }
}));
