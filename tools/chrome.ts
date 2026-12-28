// Opens the game in a local headless Chrome through its debugging port. No packages needed.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serveGame } from '../serve.ts';

const CHROMES = [
  process.env.CHROME,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
];
const KEY_CODES: Record<string, number> = { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Enter: 13 };

export async function openGame(width: number, height: number) {
  const server = await serveGame(0);
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  const profile = mkdtempSync(join(tmpdir(), 'neon-pup-'));
  const chrome = await startChrome(profile);
  const target = await (await fetch(`${chrome.endpoint}/json/new?about:blank`, { method: 'PUT' })).json();
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((open) => socket.addEventListener('open', open, { once: true }));

  const waiting = new Map<number, (message: any) => void>();
  const problems: string[] = [];
  const requests: string[] = [];
  let loaded = () => {};
  let nextId = 0;
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(String(data));
    if (message.id) waiting.get(message.id)?.(message);
    if (message.method === 'Page.loadEventFired') loaded();
    if (message.method === 'Network.requestWillBeSent') requests.push(message.params.request.url);
    if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') problems.push(message.params.entry.text);
    if (message.method === 'Runtime.exceptionThrown') {
      const { exception, text } = message.params.exceptionDetails;
      problems.push(exception?.description ?? text);
    }
  });
  const send = (method: string, params = {}) =>
    new Promise<any>((done, fail) => {
      const id = ++nextId;
      waiting.set(id, (message) => (message.error ? fail(new Error(message.error.message)) : done(message.result)));
      socket.send(JSON.stringify({ id, method, params }));
    });
  const load = async (method: string, params = {}) => {
    const ready = new Promise<void>((done) => (loaded = done));
    await send(method, params);
    await ready;
    // The street is built from many files: wait until the title stands.
    const { exceptionDetails } = await send('Runtime.evaluate', { expression: 'neonPup.ready.then(() => true)', awaitPromise: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  };

  for (const domain of ['Page', 'Runtime', 'Network', 'Log']) await send(`${domain}.enable`);
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await load('Page.navigate', { url });

  return {
    problems,
    send,
    reload: () => load('Page.reload'),
    outside: () => requests.filter((to) => !to.startsWith(url) && !to.startsWith('data:')),
    async run(expression: string) {
      const { exceptionDetails, result } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    },
    async press(key: string) {
      const params = { key, code: key, windowsVirtualKeyCode: KEY_CODES[key] };
      await send('Input.dispatchKeyEvent', { type: 'keyDown', ...params });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...params });
    },
    async close() {
      const gone = new Promise((done) => chrome.process.once('exit', done));
      chrome.process.kill();
      server.close();
      await gone;
      try {
        rmSync(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 });
      } catch {
        // Chrome can hold its profile a moment longer; it is in the system's temporary folder.
      }
    },
  };
}

async function startChrome(profile: string) {
  for (const program of CHROMES) {
    if (!program) continue;
    const process = spawn(program, [
      '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run',
      '--no-default-browser-check', '--mute-audio', '--force-color-profile=srgb', ...(globalThis.process.env.CHROME_FLAGS?.split(' ') ?? []), 'about:blank',
    ], { stdio: ['ignore', 'ignore', 'pipe'] });
    const endpoint = await new Promise<string | null>((found) => {
      let text = '';
      process.on('error', () => found(null));
      process.stderr.on('data', (chunk) => {
        text += chunk;
        const match = /ws:\/\/127\.0\.0\.1:(\d+)/.exec(text);
        if (match) found(`http://127.0.0.1:${match[1]}`);
      });
    });
    if (endpoint) return { process, endpoint };
  }
  throw new Error('Chrome was not found. Set CHROME to its path.');
}
