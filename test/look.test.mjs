import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';

// Runs in parallel. Needs an installed Chrome or Edge.
const LOOK = fileURLToPath(new URL('../bin/look.mjs', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'kerf-look-'));
const look = (html, ...args) => {
  const file = join(dir, `${Math.random()}.html`);
  writeFileSync(file, `<!doctype html><meta name="viewport" content="width=device-width"><body>${html}`);
  return new Promise((done) => execFile(process.execPath, [LOOK, file, ...args], { timeout: 40000 }, (error, stdout) => done({ stdout, status: error?.code ?? 0 })));
};

describe('look', { concurrency: 4 }, () => {
it('a clean page gets a picture', async () => {
  const { stdout, status } = await look('<h1>Hi</h1>');
  assert.equal(status, 0);
  assert.match(stdout, /no errors/);
  assert.ok(existsSync(/: (\S+\.jpg)/.exec(stdout)[1]));
});
it('errors, overflow and unnamed controls are named', async () => {
  const { stdout, status } = await look('<div id="w" style="width:900px">x</div><button></button><script>boom()</script>', '--text');
  assert.equal(status, 1);
  assert.match(stdout, /boom is not defined/);
  assert.match(stdout, /phone 390px: wider than the screen: div#w/);
  assert.match(stdout, /no accessible name: button/);
  assert.doesNotMatch(stdout, /picture/);
});
it('steps run in order and a failed one keeps the picture', async () => {
  const { stdout, status } = await look('<p>0</p>', '--do', "document.querySelector('p').textContent = 1", '--do', "return document.querySelector('p').textContent + '!'", '--do', 'nope()');
  assert.equal(status, 1);
  assert.match(stdout, /do 1: 1\ndo 2: 1!\ndo 3: FAILED, ReferenceError: nope/);
  assert.match(stdout, /picture/);
});
it('the phone starts fresh and a step that fails only there is named', async () => {
  const saved = "if (localStorage.n) throw Error('not fresh'); localStorage.n = 1; return 'fresh'";
  assert.deepEqual(await look('<p>0</p>', '--text', '--do', saved).then(({ status, stdout }) => [status, stdout.split('\n')[0]]), [0, 'do 1: fresh']);
  const { stdout, status } = await look('<p>0</p>', '--text', '--do', "if (innerWidth < 500) throw Error('no room')");
  assert.equal(status, 1);
  assert.match(stdout, /do 1: ok\ndo 1 on the phone: FAILED, Error: no room/);
});
it('a runaway page is reported, not a crash', async () => {
  const { stdout } = await look('<div style="height:100000px">x</div>');
  assert.match(stdout, /the page is 1000\d\d px tall/);
  assert.match(stdout, /picture/);
});
});
