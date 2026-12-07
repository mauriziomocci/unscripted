import type { Scheduler } from '../time/ports';
import { LlmError } from './errors';
import type { LlmAbortSignal } from './request';

/** The error of a call given up on while it waited, for a pause or for a place in a queue. */
export function abortedWhileWaiting(): LlmError {
  return new LlmError('timeout', 'the call was aborted while it waited');
}

/**
 * Resolves after `ms` on the injected scheduler, so a test chooses when the
 * wait ends. An abort ends the wait at once with `LlmError('timeout')` and
 * cancels the timer: a call that was given up on must not sleep through its
 * backoff.
 */
export function pause(scheduler: Scheduler, ms: number, signal?: LlmAbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted === true) {
      reject(abortedWhileWaiting());
      return;
    }
    const onAbort = (): void => {
      scheduler.clearTimeout(timer);
      reject(abortedWhileWaiting());
    };
    const timer = scheduler.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}
