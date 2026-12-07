import { abortedWhileWaiting } from './pause';
import type { LlmAbortSignal } from './request';

/** Frees the slot it was handed; calling it twice frees nothing more. */
export type ReleaseSlot = () => void;

/** A fixed number of places for calls in flight, handed to waiters in the order they asked. */
export interface Slots {
  /** Resolves with the release function once a place is free; rejects with `timeout` if `signal` aborts first, leaving the line. */
  acquire(signal?: LlmAbortSignal): Promise<ReleaseSlot>;
}

/**
 * The slots of the shared queue (`llm.js:22-23`): at most `limit` calls at
 * once, the rest in line. A freed place passes straight to the first waiter
 * instead of being freed and fought over again, so the count never dips below
 * the real load; a waiter that aborts takes itself out of the line, so it can
 * never swallow a place.
 */
export function createSlots(limit: number): Slots {
  let inFlight = 0;
  const line: Array<() => void> = [];

  const release = (): void => {
    const next = line.shift();
    if (next === undefined) inFlight -= 1;
    else next();
  };
  const releaseOnce = (): ReleaseSlot => {
    let released = false;
    return () => {
      if (!released) release();
      released = true;
    };
  };

  return {
    acquire(signal) {
      if (signal?.aborted === true) return Promise.reject(abortedWhileWaiting());
      if (inFlight < limit) {
        inFlight += 1;
        return Promise.resolve(releaseOnce());
      }
      return new Promise((resolve, reject) => {
        const onAbort = (): void => {
          line.splice(line.indexOf(handOver), 1);
          reject(abortedWhileWaiting());
        };
        const handOver = (): void => {
          signal?.removeEventListener('abort', onAbort);
          resolve(releaseOnce());
        };
        line.push(handOver);
        signal?.addEventListener('abort', onAbort, { once: true });
      });
    },
  };
}
