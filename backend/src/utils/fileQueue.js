const queues = new Map();

/**
 * Serializes async file operations per resolved file path so concurrent HTTP
 * requests never interleave read-modify-write cycles or drop records.
 */
export function runExclusive(lockKey, task) {
  const previous = queues.get(lockKey) || Promise.resolve();
  let releaseNext;
  const current = new Promise((resolve) => {
    releaseNext = resolve;
  });

  queues.set(
    lockKey,
    previous.then(() => current)
  );

  return previous
    .then(() => task())
    .finally(() => {
      releaseNext();
      if (queues.get(lockKey) === current) {
        queues.delete(lockKey);
      }
    });
}
