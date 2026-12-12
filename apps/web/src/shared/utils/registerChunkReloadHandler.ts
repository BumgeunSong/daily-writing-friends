import * as Sentry from '@sentry/react';
import { shouldReloadForChunkFailure } from './chunkReloadDecision';

const CHUNK_RELOAD_TIMESTAMP_KEY = 'chunkReloadAttemptedAt';

function readLastReloadAt(): number | null {
  try {
    const stored = sessionStorage.getItem(CHUNK_RELOAD_TIMESTAMP_KEY);
    if (stored === null) return null;
    const parsed = Number(stored);
    return Number.isNaN(parsed) ? null : parsed;
  } catch {
    return null;
  }
}

/**
 * Persist the reload timestamp, returning whether it stuck. sessionStorage can
 * throw (private mode, quota) — and if we can't remember that we reloaded, we
 * can't guard against an endless reload cycle, so the caller must not reload.
 */
function tryPersistReloadAttempt(nowMs: number): boolean {
  try {
    sessionStorage.setItem(CHUNK_RELOAD_TIMESTAMP_KEY, String(nowMs));
    return true;
  } catch {
    return false;
  }
}

/**
 * Leave a breadcrumb before the reload throws the JS context away. A stale chunk
 * after a deploy is an environment failure that the reload already recovers, so
 * it must not open an issue of its own. The breadcrumb is context only: if the
 * failure persists and reaches the error boundary, that report carries the
 * history of the earlier reload.
 */
function recordChunkReloadRecovery(payload: unknown): void {
  Sentry.addBreadcrumb({
    category: 'chunk-reload',
    message: 'vite:preloadError auto-reload',
    level: 'info',
    data: { payload: String(payload) },
  });
}

/**
 * Recover from stale-chunk failures after a deploy.
 *
 * Vite fires `vite:preloadError` when a code-split dynamic import can't load —
 * typically because a new deployment replaced the hashed chunk this still-open
 * tab is asking for, and the SPA rewrite serves index.html (text/html) in its
 * place. We swallow the error and reload once so the fresh index.html pulls the
 * new chunks. A repeat failure inside the loop window is left to throw to the
 * error boundary instead of reloading forever.
 *
 * See the Vite build guide, "Load Error Handling".
 */
export function registerChunkReloadHandler(): void {
  window.addEventListener('vite:preloadError', (event) => {
    const nowMs = Date.now();
    if (!shouldReloadForChunkFailure(nowMs, readLastReloadAt())) return;
    if (!tryPersistReloadAttempt(nowMs)) return;
    event.preventDefault();
    recordChunkReloadRecovery(event.payload);
    window.location.reload();
  });
}
