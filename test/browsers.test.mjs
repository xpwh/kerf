import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import test from 'node:test';
import { browsers } from '../bin/browsers.mjs';
import { openChrome } from '../bin/chrome.mjs';

const tree = (...files) => {
  const root = mkdtempSync(join(tmpdir(), 'kerf-browsers-'));
  for (const file of files) { mkdirSync(dirname(join(root, file)), { recursive: true }); writeFileSync(join(root, file), ''); }
  return { root, short: (paths) => paths.filter((path) => path.startsWith(root)).map((path) => path.slice(root.length + 1).replaceAll('\\', '/')) };
};

test('Windows: any vendor, stable first, no helpers, no Firefox', () => {
  const app = (path, exe) => [`${path}/Application/${exe}`, `${path}/Application/140.0.1.2/x.dll`];
  const { root, short } = tree('Opera GX/opera.exe', 'Opera/opera.exe', ...app('Vivaldi', 'vivaldi.exe'), ...app('Google/Chrome Beta', 'chrome.exe'), ...app('BraveSoftware/Brave-Browser', 'brave.exe'),
    'BraveSoftware/Brave-Browser/Application/chrome_proxy.exe', ...app('Someone/New Browser', 'new.exe'), ...app('Google/Chrome', 'chrome.exe'), 'Mozilla Firefox/firefox.exe', 'Tool/Application/tool.exe');
  assert.deepEqual(short(browsers({ env: { LOCALAPPDATA: root }, platform: 'win32', home: root })), [
    'Google/Chrome/Application/chrome.exe', 'BraveSoftware/Brave-Browser/Application/brave.exe', 'Vivaldi/Application/vivaldi.exe',
    'Someone/New Browser/Application/new.exe', 'Google/Chrome Beta/Application/chrome.exe', 'Opera/opera.exe', 'Opera GX/opera.exe']);
});
test('macOS: Chromium apps, no Electron, no Firefox', () => {
  const app = (name, frame) => [`Applications/${name}.app/Contents/MacOS/${name}`, `Applications/${name}.app/Contents/Frameworks/${frame} Framework.framework/Versions/1/x`];
  const { root, short } = tree(...app('Opera', 'Opera'), ...app('Brave Browser', 'Brave Browser'), ...app('Slack', 'Electron'), 'Applications/Firefox.app/Contents/MacOS/Firefox');
  assert.deepEqual(short(browsers({ env: {}, platform: 'darwin', home: root })), ['Applications/Brave Browser.app/Contents/MacOS/Brave Browser', 'Applications/Opera.app/Contents/MacOS/Opera']);
});
test('Linux: PATH, Flatpak and Playwright', () => {
  const { root, short } = tree('bin/brave-browser', 'bin/opera', 'bin/chromedriver', 'bin/firefox', 'bin/operator', 'bin/chrome-remote-desktop', 'bin/google-chrome-beta', '.local/share/flatpak/exports/bin/com.vivaldi.Vivaldi',
    '.cache/ms-playwright/chromium-1100/chrome-linux/chrome', '.cache/ms-playwright/chromium-1200/chrome-linux/chrome');
  assert.deepEqual(short(browsers({ env: { PATH: ['/nope', join(root, 'bin')].join(delimiter) }, platform: 'linux', home: root })), [
    'bin/brave-browser', '.local/share/flatpak/exports/bin/com.vivaldi.Vivaldi', '.cache/ms-playwright/chromium-1200/chrome-linux/chrome', '.cache/ms-playwright/chromium-1100/chrome-linux/chrome', 'bin/google-chrome-beta', 'bin/opera']);
});
test('a browser that does not start is skipped, and without any the reason is given', async () => {
  const real = browsers()[0];
  const chrome = await openChrome([process.execPath, real]); // Node ends at once, it does not know these options
  assert.equal(await chrome.evaluate('1 + 1'), 2);
  await chrome.close();
  await assert.rejects(openChrome([]), /no Chromium browser found/);
  await assert.rejects(openChrome([process.execPath]), /did not start: .*node/);
});
