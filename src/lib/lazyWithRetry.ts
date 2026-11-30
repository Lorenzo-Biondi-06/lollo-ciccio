import { lazy, type ComponentType } from 'react';

const RELOAD_GUARD_KEY = 'lc_chunk_reload_at';
const RELOAD_COOLDOWN_MS = 15_000;

/**
 * Forces the browser to bypass GitHub Pages' HTTP cache (`max-age=600`) for `index.html`
 * and reloads the page once per cooldown window so newly deployed chunks are picked up.
 * Returns `true` if a reload was initiated, `false` if we already reloaded recently.
 */
export function reloadForStaleChunk(): boolean {
  try {
    const lastReload = Number(sessionStorage.getItem(RELOAD_GUARD_KEY) || '0');
    if (Number.isFinite(lastReload) && Date.now() - lastReload < RELOAD_COOLDOWN_MS) {
      return false;
    }
    sessionStorage.setItem(RELOAD_GUARD_KEY, String(Date.now()));
  } catch {
    // sessionStorage unavailable (e.g. strict private mode); still attempt one reload
  }

  const pageUrl = window.location.href.split('#')[0];
  Promise.race([
    fetch(pageUrl, { cache: 'reload' }),
    new Promise((resolve) => window.setTimeout(resolve, 1500)),
  ])
    .catch(() => undefined)
    .finally(() => {
      window.location.reload();
    });

  return true;
}

export function clearChunkReloadGuard(): void {
  try {
    sessionStorage.removeItem(RELOAD_GUARD_KEY);
  } catch {
    // ignore
  }
}

/**
 * Drop-in replacement for `React.lazy` that automatically recovers from stale
 * hashed JS chunks after a new deployment by refreshing `index.html` and reloading.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyWithRetry<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>
) {
  return lazy(async () => {
    try {
      return await importer();
    } catch (err) {
      if (reloadForStaleChunk()) {
        // Keep Suspense fallback visible while the browser reloads to the new build
        return new Promise<{ default: T }>(() => {});
      }
      throw err;
    }
  });
}
