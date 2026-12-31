import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { findBlender } from '../bin/blender.mjs';
import { extras, programs, uncheckedEdits } from '../hooks/kerf.mjs';

const HOOK = fileURLToPath(new URL('../hooks/kerf.mjs', import.meta.url));
let n = 0;
const prompt = (text = 'do it') => [{ type: 'user', message: { content: text } }];
const call = (name, input, isError = false) => {
  const id = `t${n++}`;
  return [
    { type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } },
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, is_error: isError }] } },
  ];
};
const edit = (file) => call('Edit', { file_path: file });
const bash = (command, isError) => call('Bash', { command }, isError);
const check = (...entries) => uncheckedEdits(entries.flat().map((entry) => JSON.stringify(entry)));

const cases = [
  ['edit without a check', [prompt(), edit('C:\\p\\a.ts')], ['a.ts']],
  ['edit then test', [prompt(), edit('/p/a.ts'), bash('npm test')], []],
  ['test before the last edit does not count', [prompt(), edit('/p/a.ts'), bash('npm test'), edit('/p/b.ts')], ['b.ts']],
  ['failed test does not count', [prompt(), edit('/p/a.ts'), bash('npm test', true)], ['a.ts']],
  ['reading is no check', [prompt(), edit('/p/a.ts'), bash('cd /p && git diff | head -20; cat a.ts')], ['a.ts']],
  ['installing is no check', [prompt(), edit('/p/a.ts'), bash('npm install zod')], ['a.ts']],
  ['env prefix and own script', [prompt(), edit('/p/a.py'), bash('CI=1 ./verify.sh')], []],
  ['docs and config need no check', [prompt(), edit('/p/README.md'), edit('/p/x.json')], []],
  ['older turn is not reported again', [prompt(), edit('/p/a.ts'), prompt('thanks')], []],
  ['heredoc write', [prompt(), bash("cat > src/a.js <<'EOF'\nnode --test\nEOF")], ['a.js']],
  ['heredoc write and run in one command', [prompt(), bash("cat > a.js <<'EOF'\nlet x\nEOF\nnode a.js")], []],
  ['sed in place', [prompt(), bash("sed -i 's/a/b/' src/a.py")], ['a.py']],
  ['stderr redirect is no write', [prompt(), bash('node a.js 2>/dev/null')], []],
  ['PowerShell write', [prompt(), call('PowerShell', { command: "'x' | Set-Content -Path a.ps1" })], ['a.ps1']],
  ['browser check counts', [prompt(), edit('/p/a.html'), call('mcp__t3__preview_snapshot', {})], []],
  ['broken line is skipped', [prompt(), edit('/p/a.ts')], ['a.ts']],
];
for (const [name, entries, expected] of cases) test(name, () => assert.deepEqual(check(...entries), expected));

const run = (event, input) => {
  const { stdout, status } = spawnSync(process.execPath, [HOOK, event], { input: JSON.stringify(input), encoding: 'utf8' });
  assert.equal(status, 0);
  return stdout && JSON.parse(stdout).hookSpecificOutput;
};
const transcript = join(mkdtempSync(join(tmpdir(), 'kerf-')), 't.jsonl');
writeFileSync(transcript, ['{broken', ...[prompt(), edit('/p/a.ts')].flat().map((entry) => JSON.stringify(entry))].join('\n'));

test('Stop names the file once, then lets go', () => {
  assert.match(run('Stop', { transcript_path: transcript }).additionalContext, /a\.ts/);
  assert.equal(run('Stop', { transcript_path: transcript, stop_hook_active: true }), '');
});
test('a missing transcript never blocks', () => assert.equal(run('Stop', { transcript_path: '/nope' }), ''));
test('programs are read from PATH, without Store stubs', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kerf-path-'));
  writeFileSync(join(dir, 'py.exe'), '');
  writeFileSync(join(dir, 'node'), '');
  const text = programs([dir, '/nope', join(dir, 'WindowsApps')].join(delimiter));
  assert.match(text, /^On PATH: py, node\. Not on PATH: python3, python, pytest/);
});
test('rules reach sessions and subagents', () => {
  for (const event of ['SessionStart', 'SubagentStart']) {
    const text = run(event, {}).additionalContext;
    assert.match(text, /^# Kerf\n/);
    assert.doesNotMatch(text, /# Kerf: (?:pages|3D models)/);
    assert.doesNotMatch(text, /<kerf>/);
  }
});

const visual = ['Build a pricing page for Flowdesk.', 'Build a habit tracker web app.', 'Mach mir eine Webseite', 'verbessere die Seite', 'Bau ein Spiel', 'change the color in src/Card.tsx', 'Die Startseite lädt langsam', 'redesign the settings'];
const plain = ['Raise the retry limit in src/config.js from 3 to 5.', 'Sum the amount column of a CSV file in Python', 'Fix the discount bug in the cart total', 'Was macht dieser Code?', 'run app.py', 'the happy path fails', 'Add a build step'];
const solid = ['Make a 3D model of a chess knight.', 'Bau mir ein Schwert in Blender', 'Modelliere einen Stuhl als glb', '3D-Modell von einem Haus', 'Make a low-poly tree for Roblox', 'fix the normals in chair.obj'];
test('extra rules follow the prompt', () => {
  const files = (text) => extras(text).map(({ file }) => file);
  for (const text of visual) assert.deepEqual(files(text), ['PAGES.md'], text);
  for (const text of solid) assert.deepEqual(files(text), ['MODELS.md'], text);
  for (const text of plain) assert.deepEqual(files(text), [], text);
  assert.deepEqual(files('Build a page with a 3D model'), ['PAGES.md', 'MODELS.md']);
});
test('the newest Blender is named', () => {
  const root = mkdtempSync(join(tmpdir(), 'kerf-blender-'));
  for (const version of ['Blender 4.5', 'Blender 5.2', 'Blender 5.10']) {
    mkdirSync(join(root, 'Blender Foundation', version), { recursive: true });
    writeFileSync(join(root, 'Blender Foundation', version, 'blender.exe'), '');
  }
  assert.match(findBlender([root, '/nope'], ''), /Blender 5\.10[\\/]blender\.exe$/);
  assert.equal(findBlender([undefined, '/nope'], ''), undefined);
});
test('page rules come once, and again after a compaction', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'kerf-')), 'p.jsonl');
  const ask = (...lines) => { writeFileSync(file, lines.join('\n')); return run('UserPromptSubmit', { prompt: 'Build a page', transcript_path: file }); };
  const loaded = JSON.stringify({ attachment: { content: ['# Kerf: pages\n\nx'] } });
  const compacted = JSON.stringify({ type: 'system', subtype: 'compact_boundary' });
  assert.match(ask('').additionalContext, /^# Kerf: pages[\s\S]*\/bin\/look\.mjs/);
  assert.equal(ask(loaded), '');
  assert.match(ask(loaded, compacted).additionalContext, /^# Kerf: pages/);
  assert.match(run('SessionStart', { source: 'compact', transcript_path: file }).additionalContext, /^# Kerf\n[\s\S]*# Kerf: pages/);
  assert.match(run('UserPromptSubmit', { prompt: 'Build a page', transcript_path: '/nope' }).additionalContext, /^# Kerf: pages/);
  assert.equal(run('UserPromptSubmit', { prompt: 'Fix the total', transcript_path: file }), '');
  const model = run('UserPromptSubmit', { prompt: 'Make a 3D model', transcript_path: file }).additionalContext;
  assert.match(model, /^# Kerf: 3D models[\s\S]*\/bin\/look\.mjs" chair\.py/);
  assert.doesNotMatch(model, /<kerf>/);
});
