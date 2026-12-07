import { LlmError } from '../../src/llm/errors';
import type { LlmClient, LlmRequest, LlmResult } from '../../src/llm/request';

/** One scripted answer: a result to return or an error to throw. */
export type Answer = LlmResult | LlmError;

/** A `rate_limited` error, with the wait the server reported when the test gives one. */
export const rateLimited = (retryAfterMs?: number): LlmError =>
  new LlmError('rate_limited', 'slow down', retryAfterMs === undefined ? {} : { retryAfterMs });

/** A client that answers from a script in order and remembers each request. */
export function scriptedClient(script: readonly Answer[]) {
  const requests: LlmRequest[] = [];
  const client: LlmClient = {
    complete(request) {
      requests.push(request);
      const entry = script[requests.length - 1];
      if (entry === undefined) throw new Error('the client was asked more than scripted');
      return entry instanceof LlmError ? Promise.reject(entry) : Promise.resolve(entry);
    },
  };
  return { client, requests };
}
