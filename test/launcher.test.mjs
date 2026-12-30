import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { changes, choices, compose, readPlugins } from '../bin/kerf.mjs';
import { createScene, splitScreen } from '../bin/saw.mjs';

test('the word stays inside the window at every size and moment', () => {
  for (const [cols, rows] of [[80, 24], [120, 34], [220, 60]]) {
    const scene = createScene(cols, rows, 10);
    assert.ok(scene.art && scene.menuTop + 5 < rows);
    for (const t of [0, 0.1, 0.5, 0.9, 1.3, 1.4, 1.6, 9]) {
      const pixels = scene.draw(t);
      assert.ok(pixels.every((light) => light >= 0 && light <= 1));
      if (t > 1.2) for (let y = 0; y < scene.H; y++) assert.equal(pixels[y * cols + cols - 1] + (y ? 0 : pixels[y * cols]), 0, `${cols}x${rows} at ${t} s, row ${y}`);
    }
  }
});
test('a tiny window drops the picture and keeps the menu', () => assert.equal(createScene(30, 12, 10).art, false));
test('text lies over pixels and only changed cells are written', () => {
  const pixels = new Float32Array(20), first = compose(pixels, 5, 2, []), second = compose(pixels, 5, 2, [{ x: 3, y: 1, text: 'abc' }]);
  assert.equal(changes(first, first, 5), '');
  assert.match(changes(second, first, 5), /^\x1b\[2;4H[^H]*ab$/);
  assert.equal(splitScreen(second, 5, 2, 1).ch.length, 10);
});
test('the menu offers what fits the installed state', () => {
  const labels = (...list) => choices(readPlugins(JSON.stringify(list))).map(({ label }) => label);
  const kerf = { id: 'kerf@kerf', scope: 'user', enabled: true };
  assert.deepEqual(labels(), ['Install', 'Quit']);
  assert.deepEqual(labels({ ...kerf, scope: 'project' }), ['Install', 'Quit']);
  assert.deepEqual(labels(kerf), ['Update', 'Remove', 'Quit']);
  assert.deepEqual(labels({ ...kerf, enabled: false }), ['Turn on', 'Update', 'Remove', 'Quit']);
  assert.equal(readPlugins(JSON.stringify([{ id: 'ponytail@ponytail', enabled: false }])).ponytail, false);
});
test('it also starts through a link, the way npm installs it', () => {
  const link = join(mkdtempSync(join(tmpdir(), 'kerf-link-')), 'kerf');
  symlinkSync(join(import.meta.dirname, '..'), link, 'junction');
  assert.match(spawnSync(process.execPath, [join(link, 'bin/kerf.mjs')], { encoding: 'utf8', timeout: 5000 }).stdout, /^kerf \[--still\]/);
  assert.match(spawnSync(process.execPath, [join(link, 'hooks/kerf.mjs'), 'SessionStart'], { encoding: 'utf8', input: '{}', timeout: 5000 }).stdout, /# Kerf/);
});
test('without a terminal it prints help and ends', () => {
  const { stdout, status } = spawnSync(process.execPath, [join(import.meta.dirname, '../bin/kerf.mjs')], { encoding: 'utf8', timeout: 5000 });
  assert.equal(status, 0);
  assert.match(stdout, /^kerf \[--still\]/);
});
