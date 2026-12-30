// Finds every installed browser built on Chromium by the way its folder looks, not by a fixed list of names.
// node bin/browsers.mjs prints them in the order in which they are tried. CHROME=<path> puts one first.
// Firefox, Safari and their relatives speak another protocol and are left out.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, delimiter, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const list = (dir) => { try { return readdirSync(dir); } catch { return []; } };
/** All paths below `base` that match the steps. A step is a name or a pattern. */
export const expand = (base, ...steps) => steps.reduce((paths, step) => paths.flatMap((path) =>
  (typeof step === 'string' ? (existsSync(join(path, step)) ? [step] : []) : list(path).filter((name) => step.test(name))).map((name) => join(path, name))), base ? [base] : []);

const VERSION = /^\d+(?:\.\d+){2,3}$/;
const PROGRAM = /^(?!.*(?:proxy|helper|updat|install|setup|elevat|crash|notif|new_|pwa|service|uninst|assistant|launcher|wer)).*\.exe$/i;
// PATH is full of other programs, so these are whole names: `opera` must not match `operator`. Flatpak adds its id in front.
const COMMAND = /^(?:google-chrome|chrome|chromium|ungoogled-chromium|microsoft-edge|msedge|brave|brave-browser|vivaldi|opera|thorium-browser|helium-browser|yandex-browser|naver-whale|slimjet|cromite)(?:-(?:browser|stable|beta|dev|nightly|unstable|canary|snapshot|developer|freeworld))?$/;
const FLATPAK = /^(?:com\.google\.Chrome(?:Dev)?|com\.microsoft\.Edge(?:Dev)?|com\.brave\.Browser|com\.vivaldi\.Vivaldi|com\.opera\.Opera|org\.chromium\.Chromium|io\.github\.ungoogled_software\.ungoogled_chromium|ru\.yandex\.Browser)$/;

// Well-known and stable first, test versions and rarely tested relatives last.
const RANK = [/google.chrome(?!.*(?:beta|dev|unstable|canary|sxs))/i, /edge(?!.*(?:beta|dev|canary|sxs))/i, /chromium(?!-\d)/i, /brave(?!.*(?:beta|nightly))/i, /vivaldi/i, /ms-playwright|puppeteer/i, /beta|dev|canary|sxs|nightly|unstable/i, /opera/i];
const rank = (path) => { const at = RANK.findIndex((pattern) => pattern.test(path)); return at < 0 ? 5.5 : at; };

function windows(env) {
  const bases = [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA, env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'Programs')];
  const vendor = /^(?!Packages$|Temp$)/; // these two are huge and never hold a browser
  const folders = bases.flatMap((base) => [...expand(base, vendor, 'Application'), ...expand(base, vendor, /./, 'Application')]);
  // Installed anywhere else, a browser is still registered with Windows. The folder check keeps out Firefox and Electron apps.
  const registered = ['HKLM', 'HKCU'].flatMap((root) => {
    const { stdout } = spawnSync('reg', ['query', `${root}\\SOFTWARE\\Clients\\StartMenuInternet`, '/s', '/f', '.exe', '/d'], { encoding: 'utf8', windowsHide: true, timeout: 5000 });
    return [...(stdout ?? '').matchAll(/REG_SZ\s+"?([a-z]:\\[^"\r\n,]+?\.exe)/gi)].map((match) => match[1]);
  }).filter((path) => existsSync(path) && list(dirname(path)).some((name) => VERSION.test(name)));
  return [
    ...folders.filter((folder) => list(folder).some((name) => VERSION.test(name))).flatMap((folder) => expand(folder, PROGRAM)),
    ...bases.flatMap((base) => expand(base, /^opera/i, 'opera.exe')),
    ...registered,
  ];
}

const mac = (home) => ['/Applications', join(home, 'Applications')].flatMap((base) => expand(base, /\.app$/)
  .filter((app) => expand(app, 'Contents', 'Frameworks', /^(?!Electron |Chromium Embedded ).* Framework\.framework$/, 'Versions').length)
  .flatMap((app) => expand(app, 'Contents', 'MacOS', basename(app, '.app'))));

function linux(env, home) {
  const folders = [...(env.PATH ?? '').split(delimiter), '/usr/bin', '/usr/local/bin', '/snap/bin', '/var/lib/flatpak/exports/bin', join(home, '.local/share/flatpak/exports/bin'), join(home, '.local/bin')];
  return [...folders.flatMap((folder) => [...expand(folder, COMMAND), ...expand(folder, FLATPAK)]), ...expand('/opt', /./, /^(?:chrome|chromium|msedge|brave|vivaldi|opera|thorium|helium|browser|whale)$/)];
}

/** Browsers that Playwright and Puppeteer downloaded, newest first. */
function downloaded(env, platform, home) {
  const cache = { win32: env.LOCALAPPDATA, darwin: join(home, 'Library/Caches') }[platform] ?? join(home, '.cache');
  const inside = (folder) => [...expand(folder, /^chrome-/, /^chrome(?:\.exe)?$/), ...expand(folder, /^chrome-/, /\.app$/, 'Contents', 'MacOS', /^(?:Chromium|Google Chrome)/)];
  const number = (path) => Number(/(\d+)(?:\.[\d.]+)?$/.exec(path)?.[1] ?? 0);
  return [...expand(cache, 'ms-playwright', /^chromium-\d+$/), ...expand(home, '.cache', 'puppeteer', 'chrome', /./)].sort((a, b) => number(b) - number(a)).flatMap(inside);
}

export function browsers({ env = process.env, platform = process.platform, home = homedir() } = {}) {
  const found = { win32: () => windows(env), darwin: () => mac(home) }[platform]?.() ?? linux(env, home);
  const all = [...found, ...downloaded(env, platform, home)].map((path, i) => ({ path, i }));
  const sorted = all.sort((a, b) => rank(a.path) - rank(b.path) || a.i - b.i).map(({ path }) => path);
  const seen = new Set();
  return [env.CHROME, ...sorted].filter((path) => path && existsSync(path) && !seen.has(path.toLowerCase()) && seen.add(path.toLowerCase()));
}

/** The common places first, because the full search reads a few thousand folders. */
export function* candidates(env = process.env) {
  const quick = process.platform === 'win32'
    ? ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe', 'BraveSoftware/Brave-Browser/Application/brave.exe']
      .flatMap((path) => [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean).map((base) => join(base, path)))
    : ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'];
  const tried = new Set();
  for (const path of [env.CHROME, ...quick]) if (path && existsSync(path)) { tried.add(path); yield path; }
  for (const path of browsers({ env })) if (!tried.has(path)) yield path;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) console.log(browsers().join('\n') || 'none found');
