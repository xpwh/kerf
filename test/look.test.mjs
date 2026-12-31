import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { findBlender } from '../bin/blender.mjs';

// Runs in parallel. Needs an installed Chromium browser.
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
it('cut-off text is named, hidden and shortened text is not', async () => {
  const { stdout } = await look(`<svg viewBox="0 0 200 100" width="200"><text x="20" y="4">June</text><text x="20" y="60">whole</text></svg>
    <div style="width:80px;overflow:hidden;white-space:nowrap">a long line without a break</div>
    <div style="width:80px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">shortened on purpose here</div>
    <div style="height:0;overflow:hidden">closed</div>
    <span style="position:absolute;width:1px;height:1px;overflow:hidden">screen reader</span>
    <div style="height:20px;overflow:hidden;font:20px/1 Arial">tight</div>`, '--text');
  assert.match(stdout, /desktop 1280px: text cut off: "June" in svg, "a long line without a break" in div\n/);
});
it('the phone starts fresh and a step that fails only there is named', async () => {
  const saved = "if (localStorage.n) throw Error('not fresh'); localStorage.n = 1; return 'fresh'";
  assert.deepEqual(await look('<p>0</p>', '--text', '--do', saved).then(({ status, stdout }) => [status, stdout.split('\n')[0]]), [0, 'do 1: fresh']);
  const { stdout, status } = await look('<p>0</p>', '--text', '--do', "if (innerWidth < 500) throw Error('no room')");
  assert.equal(status, 1);
  assert.match(stdout, /do 1: ok\ndo 1 on the phone: FAILED, Error: no room/);
});
it('a model is measured, with its colour as it appears', async () => {
  // One red triangle without UVs. The colour is stored linear: 0.5 shows as #bc.
  const corners = Buffer.from(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]).buffer);
  const json = JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'Sheet' }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }], materials: [{ name: 'Red', pbrMetallicRoughness: { baseColorFactor: [0.5, 0, 0, 1], metallicFactor: 0 } }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] }], bufferViews: [{ buffer: 0, byteLength: 36 }], buffers: [{ byteLength: 36 }] });
  const text = Buffer.from(json.padEnd(Math.ceil(json.length / 4) * 4));
  const words = (...list) => Buffer.from(new Uint32Array(list).buffer);
  const file = join(dir, 'sheet.glb');
  writeFileSync(file, Buffer.concat([words(0x46546c67, 2, 28 + text.length + 36, text.length, 0x4e4f534a), text, words(36, 0x004e4942), corners]));
  const stdout = await new Promise((done) => execFile(process.execPath, [LOOK, file], { timeout: 60000 }, (error, out) => done(out)));
  assert.match(stdout, /^1 triangles, 1 meshes, 0 textures, 1 x 1 x 0 m/);
  assert.match(stdout, /Red #bc0000 roughness 1 metallic 0/);
  assert.match(stdout, /no UVs: Sheet\nopen edges.*Sheet 3/);
  assert.ok(existsSync(/: (\S+\.jpg)/.exec(stdout)[1]));
});
it('a model script is built with the kit, and a mistake names its line', { skip: !findBlender() && 'no Blender' }, async () => {
  const run = (text) => { const file = join(mkdtempSync(join(tmpdir(), 'kerf-kit-')), 'thing.py'); writeFileSync(file, text);
    return new Promise((done) => execFile(process.execPath, [LOOK, file, '--text'], { timeout: 90000 }, (error, stdout, stderr) => done({ stdout, stderr, status: error?.code ?? 0 }))); };
  const [good, bad] = await Promise.all([run(`
OAK = wood('Oak'); IRON = surface('Iron', '#77726c', .4, 1, stain='#5c3a24', wear=.4)
board = box('Board', (.4, .1, .02), OAK, wear=.001, at=(0, 0, .01))
pins = copies(lathe('Pin', [(0, 0), (.005, 0), (.005, .004, .002), (0, .004)], IRON, 12), [(-.1, 0, .02), (.1, 0, .02)])
join('Shelf', [board, pins])
tube('Ring', [(.03 * cos(a), 0, .05 + .03 * sin(a)) for a in np.arange(16) * pi / 8], .004, IRON, loop=True)
plate('Sign', [(-.03, 0), (.03, 0), (.03, .04), (-.03, .04)], .004, IRON, at=(0, -.06, 0))
g = Grid((-.02,) * 3, (.02,) * 3, .001); ball = solid('Ball', ellipsoid((g.x, g.y, g.z), (0, 0, 0), (.015, .012, .01)), g, 800, at=(.1, 0, .03)); bake(ball, timber(), 128)
print('built')`), run('\nbox(1)')]);
  assert.match(good.stdout, /^built\n[\d,]+ triangles, 5 meshes/);
  assert.match(good.stdout, /Oak colour texture/);
  assert.doesNotMatch(good.stdout, /no UVs|open edges/);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /thing\.py", line 2/);
});
it('a runaway page is reported, not a crash', async () => {
  const { stdout } = await look('<div style="height:100000px">x</div>');
  assert.match(stdout, /the page is 1000\d\d px tall/);
  assert.match(stdout, /picture/);
});
});
