export interface ResilientFetchOptions extends RequestInit {
  timeoutMs?: number;
  retries?: number;
  retryDelayMs?: number;
}

const TRANSIENT_STATUS_CODES = new Set([408, 425, 429, 502, 503, 504]);

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Fetches with automatic timeout cancellation and safe retry/backoff
 * for transient network or gateway issues so temporary blips don't crash flows.
 */
export async function resilientFetch(
  input: RequestInfo | URL,
  options: ResilientFetchOptions = {},
): Promise<Response> {
  const {
    timeoutMs = 25000,
    retries = 2,
    retryDelayMs = 450,
    signal: externalSignal,
    ...init
  } = options;

  let lastError: unknown = null;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        clearTimeout(timer);
        throw new DOMException('Request cancelled', 'AbortError');
      }
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }

    try {
      const res = await fetch(input, {
        ...init,
        credentials: init.credentials ?? 'same-origin',
        signal: controller.signal,
      });

      if (TRANSIENT_STATUS_CODES.has(res.status) && attempt < retries) {
        const delay = retryDelayMs * Math.pow(2, attempt);
        await wait(delay);
        continue;
      }

      return res;
    } catch (err) {
      lastError = err;
      if (externalSignal?.aborted) throw err;
      if (attempt < retries) {
        const delay = retryDelayMs * Math.pow(2, attempt);
        await wait(delay);
        continue;
      }
    } finally {
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Connection failed. Please check your internet and try again.');
}

export async function safeJson<T>(res: Response): Promise<Partial<T>> {
  try {
    return (await res.json()) as Partial<T>;
  } catch {
    return {};
  }
}
