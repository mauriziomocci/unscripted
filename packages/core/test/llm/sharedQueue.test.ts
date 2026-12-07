import { describe, expect, it } from 'vitest';
import { LlmError } from '../../src/llm/errors';
import type { LlmClient, LlmRequest, LlmResult } from '../../src/llm/request';
import { withSharedQueue } from '../../src/llm/sharedQueue';
import { instantScheduler } from '../support/instantScheduler';
import { type Answer, rateLimited, scriptedClient } from '../support/scriptedClient';
import { fakeClock, manualScheduler } from '../support/manualTime';

const OK: LlmResult = { value: { ok: true } };
const refused = () => new LlmError('model_refused', 'model not allowed');
/** The queue over a clock that each instant wait moves forward, with the waits it was asked for. */
function instantQueue(client: LlmClient) {
  const clock = fakeClock();
  const { scheduler, waits } = instantScheduler(clock);
  return { queue: withSharedQueue(client, scheduler, clock), waits };
}

const LIGHT: LlmRequest = { kind: 'mente', tier: 'light', prompt: 'ciao' };
const MAIN: LlmRequest = { kind: 'mente', tier: 'main', prompt: 'ciao' };

/** The fields that say which model a request asks for, and how many tries came before it. */
function shape({ tier, lowLatency, attempt }: LlmRequest) {
  return { tier, lowLatency: lowLatency ?? false, attempt: attempt ?? 0 };
}

describe('withSharedQueue, the model fallback (P-01a shared-queue variant, llm.js:42-53)', () => {
  it('passes a successful call through untouched', async () => {
    const { client, requests } = scriptedClient([OK]);
    expect(await instantQueue(client).queue.complete(LIGHT)).toEqual(OK);
    expect(requests).toEqual([{ ...LIGHT, attempt: 0 }]);
  });

  it('fails a denied call at once, with no fallback', async () => {
    const { client, requests } = scriptedClient([new LlmError('denied', 'no')]);
    const { queue } = instantQueue(client);
    await expect(queue.complete(LIGHT)).rejects.toMatchObject({ code: 'denied' });
    expect(requests).toHaveLength(1);
  });

  it('switches Haiku off and resends the same call as main with lowLatency', async () => {
    const { client, requests } = scriptedClient([refused(), OK, OK]);
    const { queue } = instantQueue(client);
    expect(await queue.complete(LIGHT)).toEqual(OK);
    expect(requests.map(shape)).toEqual([
      { tier: 'light', lowLatency: false, attempt: 0 },
      { tier: 'main', lowLatency: true, attempt: 1 },
    ]);
    expect(requests[1]).toMatchObject({ kind: 'mente', prompt: 'ciao' });
    await queue.complete(LIGHT);
    expect(shape(requests[2] as LlmRequest)).toEqual({
      tier: 'main',
      lowLatency: true,
      attempt: 0,
    });
  });
});

describe('withSharedQueue, refusals that end the call (llm.js:52)', () => {
  it('fails a refusal on Sonnet, with no fallback', async () => {
    const { client, requests } = scriptedClient([refused()]);
    const { queue } = instantQueue(client);
    await expect(queue.complete(MAIN)).rejects.toMatchObject({ code: 'model_refused' });
    expect(requests).toHaveLength(1);
  });

  it('fails a refusal on quick Sonnet too', async () => {
    const { client } = scriptedClient([refused()]);
    const { queue } = instantQueue(client);
    await expect(queue.complete({ ...MAIN, lowLatency: true })).rejects.toMatchObject({
      code: 'model_refused',
    });
  });

  it('fails any other error with no retry', async () => {
    const { client, requests } = scriptedClient([new LlmError('unavailable', 'down')]);
    const { queue } = instantQueue(client);
    await expect(queue.complete(LIGHT)).rejects.toMatchObject({ code: 'unavailable' });
    expect(requests).toHaveLength(1);
  });
});

describe('withSharedQueue, rate limits and the race (llm.js:42-53, AM2-05)', () => {
  it('waits the reported time, else the Venture schedule, and retries at most 4 times', async () => {
    const script = [rateLimited(), rateLimited(1234), rateLimited(), rateLimited(), rateLimited()];
    const { client, requests } = scriptedClient(script);
    const { queue, waits } = instantQueue(client);
    await expect(queue.complete(MAIN)).rejects.toMatchObject({
      code: 'rate_limited',
    });
    expect(waits).toEqual([15_000, 1234, 60_000, 120_000]);
    expect(requests.map(({ attempt }) => attempt)).toEqual([0, 1, 2, 3, 4]);
  });

  it('counts an earlier refusal resend as one of the 4 retries', async () => {
    const { client, requests } = scriptedClient([
      refused(),
      rateLimited(),
      rateLimited(),
      rateLimited(),
      rateLimited(),
    ]);
    const { queue } = instantQueue(client);
    await expect(queue.complete(LIGHT)).rejects.toMatchObject({ code: 'rate_limited' });
    expect(requests).toHaveLength(5);
  });

  it('resends as main with lowLatency when a concurrent call already switched Haiku off', async () => {
    const { client, requests } = scriptedClient([refused(), refused(), OK, OK]);
    const { queue } = instantQueue(client);
    const both = Promise.all([queue.complete(LIGHT), queue.complete(LIGHT)]);
    await expect(both).resolves.toEqual([OK, OK]);
    expect(requests.map(shape)).toEqual([
      { tier: 'light', lowLatency: false, attempt: 0 },
      { tier: 'light', lowLatency: false, attempt: 0 },
      { tier: 'main', lowLatency: true, attempt: 1 },
      { tier: 'main', lowLatency: true, attempt: 1 },
    ]);
  });
});

/** A client whose calls stay open until the test settles them, in the order they were sent. */
function pendingClient() {
  const requests: LlmRequest[] = [];
  const settle: Array<(answer: Answer) => void> = [];
  const client: LlmClient = {
    complete(request) {
      requests.push(request);
      return new Promise((resolve, reject) => {
        settle.push((answer) => {
          if (answer instanceof LlmError) reject(answer);
          else resolve(answer);
        });
      });
    },
  };
  return { client, requests, settle };
}

/** Lets every resolved promise run its continuation. */
const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

function manualQueue(client: LlmClient) {
  const clock = fakeClock();
  const time = manualScheduler(clock);
  return { queue: withSharedQueue(client, time.scheduler, clock), time };
}

describe('withSharedQueue, two calls at once (llm.js:7-10, 22-23)', () => {
  it('holds a third concurrent call until a slot is free', async () => {
    const { client, requests, settle } = pendingClient();
    const { queue } = manualQueue(client);
    const calls = [queue.complete(MAIN), queue.complete(MAIN), queue.complete(MAIN)];
    await flush();
    expect(requests).toHaveLength(2);
    settle[0]?.(OK);
    await flush();
    expect(requests).toHaveLength(3);
    settle[1]?.(OK);
    settle[2]?.(OK);
    await expect(Promise.all(calls)).resolves.toEqual([OK, OK, OK]);
  });

  it('frees the slot of a call that failed', async () => {
    const { client, requests, settle } = pendingClient();
    const { queue } = manualQueue(client);
    const calls = Promise.allSettled([
      queue.complete(MAIN),
      queue.complete(MAIN),
      queue.complete(MAIN),
    ]);
    await flush();
    expect(requests).toHaveLength(2);
    settle[0]?.(new LlmError('unavailable', 'down'));
    await flush();
    expect(requests).toHaveLength(3);
    settle[1]?.(OK);
    settle[2]?.(OK);
    expect((await calls).map(({ status }) => status)).toEqual([
      'rejected',
      'fulfilled',
      'fulfilled',
    ]);
  });
});

describe('withSharedQueue, the model is chosen when the slot is taken (llm.js:44-45)', () => {
  it('sends a queued light call as main with lowLatency once Haiku was switched off', async () => {
    const { client, requests, settle } = pendingClient();
    const { queue } = manualQueue(client);
    const calls = [
      queue.complete({ ...LIGHT, prompt: 'first' }),
      queue.complete({ ...MAIN, prompt: 'second' }),
      queue.complete({ ...LIGHT, prompt: 'queued' }),
    ];
    await flush();
    settle[0]?.(refused());
    await flush();
    settle[1]?.(OK);
    await flush();
    expect(
      requests.map(({ prompt, ...rest }) => ({ prompt, ...shape(rest as LlmRequest) })),
    ).toEqual([
      { prompt: 'first', tier: 'light', lowLatency: false, attempt: 0 },
      { prompt: 'second', tier: 'main', lowLatency: false, attempt: 0 },
      { prompt: 'queued', tier: 'main', lowLatency: true, attempt: 0 },
      { prompt: 'first', tier: 'main', lowLatency: true, attempt: 1 },
    ]);
    settle[2]?.(OK);
    settle[3]?.(OK);
    await expect(Promise.all(calls)).resolves.toEqual([OK, OK, OK]);
  });
});

describe('withSharedQueue, a call that gives up (llm.js:22-23)', () => {
  it('lets a call that gave up on waiting leave the queue without taking a slot', async () => {
    const { client, requests, settle } = pendingClient();
    const { queue } = manualQueue(client);
    const abort = new AbortController();
    const first = queue.complete(MAIN);
    const second = queue.complete(MAIN);
    const gaveUp = queue.complete({ ...MAIN, signal: abort.signal });
    const fourth = queue.complete({ ...MAIN, prompt: 'quarta' });
    await flush();
    abort.abort();
    await expect(gaveUp).rejects.toMatchObject({ code: 'timeout' });
    settle[0]?.(OK);
    await flush();
    expect(requests.map(({ prompt }) => prompt)).toEqual(['ciao', 'ciao', 'quarta']);
    settle[1]?.(OK);
    settle[2]?.(OK);
    await expect(Promise.all([first, second, fourth])).resolves.toEqual([OK, OK, OK]);
  });
});

describe('withSharedQueue, one cooldown for every call (llm.js:22-23, 39-55)', () => {
  it('makes a second rate-limited call wait for the longest wait of both', async () => {
    const { client, requests, settle } = pendingClient();
    const { queue, time } = manualQueue(client);
    const calls = [queue.complete(MAIN), queue.complete(MAIN)];
    await flush();
    settle[0]?.(rateLimited(10_000));
    settle[1]?.(rateLimited(4000));
    await flush();
    time.advance(4000);
    await flush();
    expect(requests).toHaveLength(2);
    time.advance(6000);
    await flush();
    expect(requests).toHaveLength(4);
    settle[2]?.(OK);
    settle[3]?.(OK);
    await expect(Promise.all(calls)).resolves.toEqual([OK, OK]);
  });
});

describe('withSharedQueue, a call that starts in the cooldown (llm.js:22-23)', () => {
  it('holds a call that starts during the cooldown until it ends', async () => {
    const { client, requests, settle } = pendingClient();
    const { queue, time } = manualQueue(client);
    const first = queue.complete(MAIN);
    await flush();
    settle[0]?.(rateLimited(10_000));
    await flush();
    time.advance(3000);
    const late = queue.complete({ ...MAIN, prompt: 'tardiva' });
    await flush();
    expect(requests).toHaveLength(1);
    time.advance(7000);
    await flush();
    expect(requests.map(({ prompt }) => prompt)).toEqual(['ciao', 'ciao', 'tardiva']);
    settle[1]?.(OK);
    settle[2]?.(OK);
    await expect(Promise.all([first, late])).resolves.toEqual([OK, OK]);
  });
});

describe('withSharedQueue, a call aborted before it starts', () => {
  it('never reaches the client', async () => {
    const { client, requests } = pendingClient();
    const { queue } = manualQueue(client);
    const abort = new AbortController();
    abort.abort();
    await expect(queue.complete({ ...MAIN, signal: abort.signal })).rejects.toMatchObject({
      code: 'timeout',
    });
    expect(requests).toEqual([]);
  });
});

describe('withSharedQueue, a call aborted in the cooldown', () => {
  it('ends a call that is aborted while it waits for the cooldown', async () => {
    const { client, settle } = pendingClient();
    const { queue, time } = manualQueue(client);
    const abort = new AbortController();
    const call = queue.complete({ ...MAIN, signal: abort.signal });
    await flush();
    settle[0]?.(rateLimited(10_000));
    await flush();
    abort.abort();
    await expect(call).rejects.toMatchObject({ code: 'timeout' });
    expect(time.pendingWaits()).toEqual([]);
  });
});
