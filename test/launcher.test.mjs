import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import test from 'node:test';
import { changes, claudeArgs, cleanPath, compose } from '../bin/kerf.mjs';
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
test('Claude starts with this folder as the plugin', () => assert.deepEqual(claudeArgs({ args: ['--continue'] }), ['--plugin-dir', join(import.meta.dirname, '..'), '--continue']));
test('dropped paths lose their quotes', () => assert.equal(cleanPath(' "C:/My Files/x" '), 'C:/My Files/x'));
test('without a terminal it prints help and ends', () => {
  const { stdout, status } = spawnSync(process.execPath, [join(import.meta.dirname, '../bin/kerf.mjs')], { encoding: 'utf8', timeout: 5000 });
  assert.equal(status, 0);
  assert.match(stdout, /^kerf \[folder\]/);
});
