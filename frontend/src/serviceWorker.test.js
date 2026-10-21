import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { registerServiceWorker } from './serviceWorker';

const ORIGIN = 'https://hfxstart.ca';
const SHELL_HTML =
  '<!doctype html><script type="module" src="/assets/index-abc123.js"></script>' +
  '<link rel="stylesheet" href="/assets/index-def456.css">';

afterEach(() => {
  delete navigator.serviceWorker;
});

describe('registerServiceWorker', () => {
  it('registers /sw.js in production builds', () => {
    const register = vi.fn().mockResolvedValue({});
    navigator.serviceWorker = { register };

    registerServiceWorker(true);

    expect(register).toHaveBeenCalledWith('/sw.js');
  });

  it('does nothing in development or where service workers are not supported', () => {
    const register = vi.fn().mockResolvedValue({});
    navigator.serviceWorker = { register };
    registerServiceWorker(false);
    expect(register).not.toHaveBeenCalled();

    delete navigator.serviceWorker;
    expect(() => registerServiceWorker(true)).not.toThrow();
  });
});

/** Runs public/sw.js against fake `self`, `caches` and `fetch`; returns its event handlers. */
function loadServiceWorker() {
  // Vitest runs from frontend/ (the Vite root).
  const code = readFileSync(resolve(process.cwd(), 'public/sw.js'), 'utf8');
  const pathOf = (input) => (typeof input === 'string' ? input : new URL(input.url).pathname);
  const network = { online: true };
  const stored = new Map();

  const fetch = vi.fn(async (input) => {
    if (!network.online) throw new TypeError('Failed to fetch');
    const path = pathOf(input);
    if (path.startsWith('/assets/')) return new Response(`asset ${path}`);
    return new Response(SHELL_HTML, { headers: { 'Content-Type': 'text/html' } });
  });
  const cache = {
    put: async (input, response) => stored.set(pathOf(input), response),
    addAll: async (urls) => {
      for (const url of urls) stored.set(url, await fetch(url));
    },
  };
  const caches = {
    open: async () => cache,
    match: async (input) => stored.get(pathOf(input)),
    keys: async () => [],
    delete: async () => true,
  };
  const listeners = {};
  const scope = {
    location: { origin: ORIGIN },
    addEventListener: (type, handler) => {
      listeners[type] = handler;
    },
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn() },
  };
  new Function('self', 'caches', 'fetch', code)(scope, caches, fetch);

  async function install() {
    let done;
    listeners.install({ waitUntil: (promise) => (done = promise) });
    await done;
  }

  async function request(path, { mode = 'cors', method = 'GET' } = {}) {
    let response;
    listeners.fetch({
      request: { url: `${ORIGIN}${path}`, mode, method },
      respondWith: (promise) => (response = promise),
    });
    return response && (await response);
  }

  return { network, stored, install, request };
}

describe('service worker (public/sw.js)', () => {
  it('saves the app shell and its assets when installed', async () => {
    const sw = loadServiceWorker();

    await sw.install();

    expect([...sw.stored.keys()].sort()).toEqual([
      '/assets/index-abc123.js',
      '/assets/index-def456.css',
      '/index.html',
    ]);
  });

  it('opens /emergency with no connection after the first visit', async () => {
    const sw = loadServiceWorker();
    await sw.install();
    sw.network.online = false;

    const page = await sw.request('/emergency', { mode: 'navigate' });
    const script = await sw.request('/assets/index-abc123.js');

    expect(await page.text()).toBe(SHELL_HTML);
    expect(await script.text()).toBe('asset /assets/index-abc123.js');
  });

  it('uses the network for pages when online, so new deploys show up', async () => {
    const sw = loadServiceWorker();
    await sw.install();

    const page = await sw.request('/emergency', { mode: 'navigate' });

    expect(page.headers.get('Content-Type')).toBe('text/html');
  });

  it('never caches API calls, so the page knows when it is offline', async () => {
    const sw = loadServiceWorker();
    await sw.install();

    expect(await sw.request('/api/v1/emergency')).toBeUndefined();
    expect(sw.stored.has('/api/v1/emergency')).toBe(false);
  });
});
