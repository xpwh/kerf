// node bench/judge.mjs <run dir> <task>: a model compares Ponytail's and Kerf's page for the same prompt, without knowing which is which.
// Every pair is judged twice with the order swapped. Costs tokens.
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { openChrome } from '../bin/chrome.mjs';
import { OWN_TASKS } from './tasks.mjs';

const root = resolve(process.argv[2]);
const task = process.argv[3];
const pairs = readdirSync(root).filter((name) => name.startsWith(`${task}.kerf.`) && existsSync(join(root, name, 'result.json')))
  .map((name) => ({ run: name.split('.')[2] }));

const chrome = await openChrome();
if (!OWN_TASKS[task].judge) for (const { run } of pairs) for (const arm of ['ponytail', 'kerf']) {
  await chrome.open(pathToFileURL(join(root, `${task}.${arm}.${run}`, 'work/index.html')).href);
  await chrome.save(join(root, `${task}.${arm}.${run}`, 'page.png'), true);
}
chrome.close();

const ask = (cwd, prompt) => new Promise((done) => {
  const child = spawn('claude', ['-p', prompt, '--model', 'claude-opus-5-6', '--output-format', 'json', '--setting-sources', 'project,local',
    '--strict-mcp-config', '--allowedTools', 'Read'], { cwd, stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, CLAUDE_CODE_DISABLE_CLAUDE_MDS: '1', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' } });
  let out = '';
  child.stdout.on('data', (chunk) => { out += chunk; });
  child.on('close', () => done(JSON.parse(out)));
});

const queue = pairs.flatMap((pair) => [['ponytail', 'kerf'], ['kerf', 'ponytail']].map((order) => ({ ...pair, order })));
const votes = [];
await Promise.all([0, 1, 2].map(async () => {
  while (queue.length) {
    const { run, order } = queue.shift();
    const cwd = join(root, 'judge', `${task}.${run}.${order[0]}-first`);
    mkdirSync(cwd, { recursive: true });
    order.forEach((arm, index) => copyFileSync(join(root, `${task}.${arm}.${run}`, 'page.png'), join(cwd, `${'AB'[index]}.png`)));
    const { result, total_cost_usd: cost } = await ask(cwd, `Two people got the same request: "${OWN_TASKS[task].prompt}" ${OWN_TASKS[task].judge ?? 'Read A.png and B.png, full-page screenshots of what each delivered. Which one would you rather give to the person who asked, as finished work? Judge usefulness, completeness for this kind of page, and visual design. Length alone is no merit, and padding counts against a page.'} Reply with one JSON object only: {"better":"A"|"B"|"tie","why":"<one sentence>"}`);
    const { better, why } = JSON.parse(/\{[\s\S]*\}/.exec(result)[0]);
    const vote = { task, run, first: order[0], winner: better === 'tie' ? 'tie' : order['AB'.indexOf(better)], why, cost };
    votes.push(vote);
    console.log(`${task} #${run} (${order[0]} first): ${vote.winner}. ${why}`);
  }
}));
writeFileSync(join(root, `votes.${task}.json`), JSON.stringify(votes, null, 2));
console.log(Object.entries(Object.groupBy(votes, (vote) => vote.winner)).map(([name, list]) => `${name} ${list.length}`).join(', '));
