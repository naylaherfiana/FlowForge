/**
 * FlowForge DAG Engine — Retry Logic
 *
 * Exponential backoff with configurable max delay ceiling.
 * Pure utility — no framework dependencies.
 */

import type { RetryPolicy } from './types';

/** Default retry policy values */
export const DEFAULT_RETRY_POLICY: Required<RetryPolicy> = {
  maxRetries: 3,
  initialDelayMs: 1000,
  maxDelayMs: 30_000,
  backoffMultiplier: 2,
};

/**
 * Calculate the delay before the next retry attempt.
 * Uses exponential backoff capped at maxDelayMs.
 *
 * @param attempt - The retry attempt number (0-based: 0 = first retry)
 * @param policy - Retry policy configuration
 * @returns Delay in milliseconds
 */
export function calculateRetryDelay(
  attempt: number,
  policy: RetryPolicy,
): number {
  const multiplier = policy.backoffMultiplier ?? DEFAULT_RETRY_POLICY.backoffMultiplier;
  const maxDelay = policy.maxDelayMs ?? DEFAULT_RETRY_POLICY.maxDelayMs;
  const delay = policy.initialDelayMs * Math.pow(multiplier, attempt);
  return Math.min(delay, maxDelay);
}

/**
 * Merge a partial retry policy with defaults.
 */
export function resolveRetryPolicy(
  policy?: Partial<RetryPolicy>,
): Required<RetryPolicy> {
  if (!policy) return { ...DEFAULT_RETRY_POLICY };
  return {
    maxRetries: policy.maxRetries ?? DEFAULT_RETRY_POLICY.maxRetries,
    initialDelayMs: policy.initialDelayMs ?? DEFAULT_RETRY_POLICY.initialDelayMs,
    maxDelayMs: policy.maxDelayMs ?? DEFAULT_RETRY_POLICY.maxDelayMs,
    backoffMultiplier:
      policy.backoffMultiplier ?? DEFAULT_RETRY_POLICY.backoffMultiplier,
  };
}

/**
 * Sleep for the given duration, respecting an abort signal.
 */
export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }

    const timer = setTimeout(resolve, ms);

    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new DOMException('Aborted', 'AbortError'));
      },
      { once: true },
    );
  });
}
