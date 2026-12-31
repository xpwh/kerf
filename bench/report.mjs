// node bench/report.mjs <run dir>: medians per task, geometric mean of the ratios against the arm without a plugin.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
const rows = readdirSync(dir).flatMap((name) => { try { return [JSON.parse(readFileSync(join(dir, name, 'result.json'), 'utf8'))]; } catch { return []; } });
const median = (list) => { const s = list.toSorted((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const tasks = [...new Set(rows.map((row) => row.task))].sort();
const arms = ['none', 'ponytail', 'kerf'];
const of = (task, arm) => rows.filter((row) => row.task === task && row.arm === arm);

console.log('| task | arm | runs | pass | lines | cost $ | seconds | model seconds | missed |\n|---|---|--:|--:|--:|--:|--:|--:|---|');
for (const task of tasks) for (const arm of arms) {
  const cells = of(task, arm);
  if (!cells.length) continue;
  const m = (key) => median(cells.map((cell) => cell[key]));
  const missed = Object.entries(Object.groupBy(cells.flatMap((cell) => cell.missed), (x) => x)).map(([name, list]) => `${name} ×${list.length}`).join(', ');
  console.log(`| ${task} | ${arm} | ${cells.length} | ${cells.filter((cell) => cell.pass).length} | ${m('lines')} | ${m('cost').toFixed(3)} | ${m('seconds').toFixed(0)} | ${m('modelSeconds').toFixed(0)} | ${missed} |`);
}
console.log('\n| arm | pass | cost | time | ended with unchecked code | nudged | total $ |\n|---|--:|--:|--:|--:|--:|--:|');
for (const arm of arms) {
  const cells = rows.filter((row) => row.arm === arm);
  if (!cells.length) continue;
  const ratio = (key) => {
    const logs = tasks.filter((task) => of(task, arm).length && of(task, 'none').length)
      .map((task) => Math.log(median(of(task, arm).map((c) => c[key])) / median(of(task, 'none').map((c) => c[key]))));
    if (!logs.length) return '-';
    return `${((Math.exp(logs.reduce((a, b) => a + b, 0) / logs.length) - 1) * 100).toFixed(0)}%`;
  };
  console.log(`| ${arm} | ${cells.filter((c) => c.pass).length}/${cells.length} | ${ratio('cost')} | ${ratio('seconds')} | ${cells.filter((c) => c.unchecked.length).length} | ${cells.filter((c) => c.nudged).length} | ${cells.reduce((a, c) => a + c.cost, 0).toFixed(2)} |`);
}
