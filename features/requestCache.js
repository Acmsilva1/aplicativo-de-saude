/** Cache em memória de respostas JSON. Não usar para autenticação ou sessão. */
export function createRequestCache({ ttlMs = 30_000, maxEntries = 40, now = Date.now } = {}) {
  if (!Number.isFinite(ttlMs) || ttlMs < 0) throw new RangeError('ttlMs must be finite and nonnegative.');
  if (!Number.isInteger(maxEntries) || maxEntries <= 0) throw new RangeError('maxEntries must be a positive integer.');
  if (typeof now !== 'function') throw new TypeError('now must be a function.');

  const entries = new Map();
  const inFlight = new Map();
  let generation = 0;
  const clone = (value) => structuredClone(value);

  function get(key, loader) {
    const entry = entries.get(key);
    if (entry && entry.expiresAt > now()) {
      // Map insertion order is the least-recently-used order.
      entries.delete(key);
      entries.set(key, entry);
      return Promise.resolve(clone(entry.value));
    }
    if (entry) entries.delete(key);

    let pending = inFlight.get(key);
    if (!pending) {
      const startedGeneration = generation;
      pending = Promise.resolve()
        .then(() => loader())
        .then((value) => {
          // Isolate the cached value from references retained by the loader.
          const snapshot = clone(value);
          if (startedGeneration === generation && inFlight.get(key) === pending) {
            entries.set(key, { value: snapshot, expiresAt: now() + ttlMs });
            while (entries.size > maxEntries) entries.delete(entries.keys().next().value);
          }
          return snapshot;
        })
        .finally(() => {
          // A clear may already have allowed a newer request for this same key.
          if (inFlight.get(key) === pending) inFlight.delete(key);
        });
      inFlight.set(key, pending);
    }
    // Every consumer gets its own copy, including consumers of the same request.
    return pending.then(clone);
  }

  function clear() {
    generation += 1;
    entries.clear();
    inFlight.clear();
  }

  return { get, clear };
}
