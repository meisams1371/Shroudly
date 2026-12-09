'use strict';

/* The renderer already runs profile checks serially, but IPC can also be
 * invoked independently of those buttons. Keep the main process authoritative:
 * one diagnosis at a time, duplicate requests for one host share their work,
 * and a different host gets a retryable busy response instead of starting
 * another group of DNS/TLS probes. */
function createDiagnosisQueue({ maxConcurrent = 1 } = {}) {
  const limit = Number.isInteger(maxConcurrent) && maxConcurrent > 0
    ? Math.min(maxConcurrent, 4)
    : 1;
  const active = new Map();

  function run(key, task) {
    const host = String(key || '').trim().toLowerCase();
    if (!host || typeof task !== 'function') {
      return Promise.resolve({ ok: false, error: 'invalid_request' });
    }

    const existing = active.get(host);
    if (existing) return existing;
    if (active.size >= limit) {
      return Promise.resolve({ ok: false, error: 'busy', retryable: true });
    }

    const running = Promise.resolve().then(task).finally(() => {
      if (active.get(host) === running) active.delete(host);
    });
    active.set(host, running);
    return running;
  }

  return Object.freeze({
    run,
    get activeCount() { return active.size; },
    get maxConcurrent() { return limit; },
  });
}

module.exports = { createDiagnosisQueue };
