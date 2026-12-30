// Drives an installed Chromium browser through its debugging port. No packages. browsers.mjs finds it, CHROME=<path> goes first.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { candidates } from './browsers.mjs';

const START = 8000; // a browser that has not opened its port by then gets replaced by the next one
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** Starts one browser with an empty profile. Some print the port, some only write it to a file. */
async function start(path) {
  const profile = mkdtempSync(join(tmpdir(), 'kerf-chrome-'));
  const child = spawn(path, ['--headless=new', '--remote-debugging-port=0', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  let text = '';
  let over = false;
  const gone = new Promise((done) => { child.on('close', done); child.on('error', done); }).then(() => { over = true; });
  child.stderr.on('data', (chunk) => { text += chunk; });
  const clean = () => { try { rmSync(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 60 }); } catch { /* the system cleans its temp folder */ } };
  for (const end = Date.now() + START; Date.now() < end && !over; await sleep(25)) {
    let port = /127\.0\.0\.1:(\d+)/.exec(text)?.[1];
    try { port ??= /^\d+/.exec(readFileSync(join(profile, 'DevToolsActivePort'), 'utf8'))?.[0]; } catch { /* not written yet */ }
    if (port) return { port, child, gone, clean };
  }
  child.kill();
  await Promise.race([gone, sleep(1000)]);
  clean();
}

export async function openChrome(paths = candidates()) {
  const failed = [];
  let running;
  for (const path of paths) {
    running = await start(path);
    if (running) break;
    failed.push(path);
  }
  if (!running) {
    throw new Error(`${failed.length ? `these browsers did not start: ${failed.join(', ')}` : 'no Chromium browser found (Chrome, Edge, Brave, Vivaldi, Opera and others)'}. Firefox and Safari do not work here. Set CHROME to the path of a browser`);
  }
  const { port, child, gone, clean } = running;
  let target;
  while (!target) {
    target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((entry) => entry.type === 'page');
    if (!target) await sleep(50);
  }
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((done) => { socket.onopen = done; });
  const waiting = new Map();
  const logs = [];
  let id = 0;
  let screen = 0;
  let loaded = () => {};
  socket.onmessage = ({ data }) => {
    const { id: reply, method, params, result, error } = JSON.parse(data);
    if (method === 'Page.loadEventFired') loaded();
    if (method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', { accept: true });
    if (method === 'Runtime.exceptionThrown') logs.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    if (method === 'Runtime.consoleAPICalled' && params.type === 'error') logs.push(params.args.map((arg) => arg.value ?? arg.description).join(' '));
    if (method === 'Log.entryAdded' && params.entry.level === 'error' && !/favicon/.test(params.entry.url ?? '')) logs.push(`${params.entry.text} ${params.entry.url ?? ''}`);
    waiting.get(reply)?.(result ?? { error });
    waiting.delete(reply);
  };
  const send = (method, params = {}) => new Promise((done) => { waiting.set(++id, done); socket.send(JSON.stringify({ id, method, params })); });
  await Promise.all(['Page', 'Runtime', 'Log'].map((domain) => send(`${domain}.enable`)));

  return {
    send,
    logs,
    async evaluate(expression) {
      const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result?.value;
    },
    size(width, height, mobile = false) {
      screen = width;
      return send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    },
    async open(url, width = 1280, height = 900, mobile = false) {
      await this.size(width, height, mobile);
      const load = new Promise((done) => { loaded = done; });
      const { errorText } = await send('Page.navigate', { url });
      if (errorText) throw new Error(`${url}: ${errorText}`);
      let limit;
      await Promise.race([load, new Promise((done) => { limit = setTimeout(done, 10000); })]);
      clearTimeout(limit);
      await this.evaluate('document.fonts.ready.then(() => 1)');
      await sleep(350);
    },
    async save(path, fullPage = false, tallest = 16000) {
      const type = /\.(webp|jpe?g)$/.exec(path)?.[1].replace('jpg', 'jpeg') ?? 'png';
      const clip = fullPage && { x: 0, y: 0, scale: 1, width: screen, height: await this.evaluate('document.documentElement.scrollHeight') };
      if (clip) clip.height = Math.min(clip.height, tallest); // Chrome gives up on very tall captures
      const { data, error } = await send('Page.captureScreenshot', { format: type, ...(type !== 'png' && { quality: 82 }), captureBeyondViewport: fullPage, ...(clip && { clip }) });
      if (!data) throw new Error(`no screenshot: ${error?.message ?? 'the browser returned nothing'}`);
      writeFileSync(path, Buffer.from(data, 'base64'));
    },
    // The profile is about 15 MB, so it goes with the browser.
    async close() {
      const limit = setTimeout(() => child.kill(), 2000);
      send('Browser.close');
      await gone;
      clearTimeout(limit);
      clean();
    },
  };
}
