import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { programs, uncheckedEdits } from '../hooks/kerf.mjs';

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
    assert.match(text, /^# Kerf/);
    assert.doesNotMatch(text, /<kerf>/);
  }
});
