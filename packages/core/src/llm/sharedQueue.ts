import type { Clock, Scheduler } from '../time/ports';
import { BACKOFF_SCHEDULES } from './backoff';
import { LlmError } from './errors';
import { pause } from './pause';
import type { LlmAbortSignal, LlmClient, LlmRequest, LlmResult } from './request';
import { callWithRetries } from './retry';
import { createSlots } from './slots';

/** The rules of the shared queue: the Venture's schedule, which the novel will share (`llm.js:7-10, 39-55`). */
const SHARED_QUEUE_SCHEDULE = BACKOFF_SCHEDULES.venture;

/** Calls in flight at once; a schedule that sets no limit leaves the queue unbounded (`llm.js:7-10`). */
const MAX_IN_FLIGHT = SHARED_QUEUE_SCHEDULE.maxInFlight ?? Number.POSITIVE_INFINITY;

/** The request resent after Haiku was refused: the same call, on the main model with low latency (P-01a). */
function withoutHaiku(request: LlmRequest): LlmRequest {
  return { ...request, tier: 'main', lowLatency: true };
}

/** The door every attempt passes: the shared cooldown first, then a slot. */
interface Gate {
  /** Moves the cooldown end to the later of itself and now plus `ms`; never waits itself. */
  readonly extendCooldown: (ms: number) => Promise<void>;
  /** Waits for the cooldown and a slot, then runs `task` holding it, so what `task` learns is known before the next waiter starts. */
  readonly inSlot: <T>(signal: LlmAbortSignal | undefined, task: () => Promise<T>) => Promise<T>;
}

function createGate(scheduler: Scheduler, clock: Clock): Gate {
  const slots = createSlots(MAX_IN_FLIGHT);
  let coolUntil = 0;
  const waitForCooldown = async (signal?: LlmAbortSignal): Promise<void> => {
    while (clock.now() < coolUntil) await pause(scheduler, coolUntil - clock.now(), signal);
  };
  return {
    extendCooldown(ms) {
      coolUntil = Math.max(coolUntil, clock.now() + ms);
      return Promise.resolve();
    },
    async inSlot(signal, task) {
      await waitForCooldown(signal);
      const release = await slots.acquire(signal);
      try {
        return await task();
      } finally {
        release();
      }
    },
  };
}

/**
 * The shared queue of P-01a and S-08 (`llm.js:7-10, 22-23, 39-55`) as a
 * decorator over any `LlmClient`:
 *
 * - at most two calls in flight, the rest waiting in line (the slot);
 * - a rate limit pushes one cooldown end, `coolUntil`, to the later of its
 *   own wait and the one already set; every call waits for it before it asks
 *   for a slot, so a second rate-limited call does not retry sooner than the
 *   first. A call already in line for a slot when a cooldown starts is not
 *   held back, as in `llm.js:22-23, 43-44`;
 * - a refusal of Haiku switches it off for the session and resends the same
 *   call as `main` with `lowLatency`; any other refusal and every error but a
 *   rate limit end the call.
 *
 * Every attempt goes back through the cooldown and the slot, the model is
 * chosen once the slot is taken (`llm.js:44-45`), and a call given up on (abort signal) leaves the line or the cooldown at once.
 *
 * The legacy decides a refusal's cause by asking again which model it would
 * send now (`llm.js:48`), so two concurrent refusals of Haiku threw the second
 * one. Here the cause is the model the failed call actually used, and a
 * second refusal of Haiku resends too (AM2-05). The clock reads the cooldown
 * end; the scheduler paces the waits.
 */
export function withSharedQueue(inner: LlmClient, scheduler: Scheduler, clock: Clock): LlmClient {
  const gate = createGate(scheduler, clock);
  let haikuAvailable = true;

  return {
    complete(request) {
      let sentToHaiku = false;
      const refusedHaiku = (error: LlmError): boolean =>
        error.code === 'model_refused' && sentToHaiku;
      const sendOnce = async (attempt: number): Promise<LlmResult> => {
        sentToHaiku = request.tier === 'light' && haikuAvailable;
        const sent = request.tier === 'light' && !haikuAvailable ? withoutHaiku(request) : request;
        try {
          return await inner.complete({ ...sent, attempt });
        } catch (error) {
          if (error instanceof LlmError && refusedHaiku(error)) haikuAvailable = false;
          throw error;
        }
      };
      return callWithRetries((attempt) => gate.inSlot(request.signal, () => sendOnce(attempt)), {
        schedule: SHARED_QUEUE_SCHEDULE,
        scheduler,
        ...(request.signal ? { signal: request.signal } : {}),
        startAttempt: request.attempt ?? 0,
        wait: gate.extendCooldown,
        recoversAtOnce: refusedHaiku,
      });
    },
  };
}
