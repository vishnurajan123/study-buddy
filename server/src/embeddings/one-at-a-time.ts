// Runs the local models one call at a time, in arrival order, across both services in this process.
//
// Why: each model run needs a burst of working memory on top of the loaded models. Two documents
// processed together (ingestion runs 2 at once) plus a chat reranking alongside them peaked at
// 988 MB in a container limited to 1 GB (measured 2026-12-19), and each run was slowed by the others
// competing for the same 2 CPUs (first word of a chat answer about 20 s). One run at a time keeps
// the peak at about one run's worth, and is not slower overall: the CPUs were already full.
//
// The lock is taken per embedding batch (16 chunks, a few seconds) and per reranking call (10
// excerpts, about 2 s), so a chat question waits for at most one batch of a document being
// processed, not for the whole document.
//
// How: a promise chain, the JavaScript version of a queue. Each call starts when the one before it
// settles (succeeds or fails); one call failing never blocks the next.
let tail: Promise<unknown> = Promise.resolve();

export function oneAtATime<T>(run: () => Promise<T>): Promise<T> {
  const result = tail.then(run, run);
  tail = result.catch(() => undefined);
  return result;
}
