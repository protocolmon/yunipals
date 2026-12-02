export class PortalRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly retryAfterMs: number,
    readonly code?: string
  ) {
    super(message);
    this.name = "PortalRequestError";
  }
}

export function portalRetryAfter(value: string | null, now = Date.now()) {
  if (!value) return 0;
  const delay = /^\d+$/.test(value)
    ? Number(value) * 1000
    : Date.parse(value) - now;
  return Number.isFinite(delay) ? Math.max(0, delay) : 0;
}

/** Retry only the relay's explicit confirmation that submission never started. */
export async function retryGiftPreflight<T>(
  request: () => Promise<T>,
  beforeAttempt: () => void,
  onRetry: () => void
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    beforeAttempt();
    try {
      return await request();
    } catch (error) {
      if (
        attempt >= 2 ||
        !(error instanceof PortalRequestError) ||
        error.status !== 503 ||
        error.code !== "gift_preflight_unavailable" ||
        error.retryAfterMs > 30_000
      )
        throw error;
      onRetry();
      await new Promise((resolve) =>
        setTimeout(
          resolve,
          Math.min(
            30_000,
            Math.max(1000, error.retryAfterMs || 15_000) * 2 ** attempt
          )
        )
      );
    }
  }
}
