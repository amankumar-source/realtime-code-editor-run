/**
 * Lightweight per-socket rate limiter with automatic cleanup.
 */
export class SocketRateLimiter {
  constructor() {
    this.buckets = new Map(); // `${socketId}:${event}` -> number[]
  }

  /**
   * Checks whether the socket may trigger `event`.
   * @returns {{ allowed: boolean, retryAfterMs: number }}
   */
  check(socketId, event, maxRequests, windowMs) {
    const key = `${socketId}:${event}`;
    const now = Date.now();
    const cutoff = now - windowMs;

    let timestamps = this.buckets.get(key);
    if (!timestamps) {
      timestamps = [];
      this.buckets.set(key, timestamps);
    }

    // Drop timestamps outside the rolling window
    while (timestamps.length > 0 && timestamps[0] <= cutoff) {
      timestamps.shift();
    }

    if (timestamps.length >= maxRequests) {
      const retryAfterMs = Math.max(0, timestamps[0] + windowMs - now);
      return { allowed: false, retryAfterMs };
    }

    timestamps.push(now);
    return { allowed: true, retryAfterMs: 0 };
  }

  resetEvent(socketId, event) {
    this.buckets.delete(`${socketId}:${event}`);
  }

  clearSocket(socketId) {
    const prefix = `${socketId}:`;
    for (const key of this.buckets.keys()) {
      if (key.startsWith(prefix)) {
        this.buckets.delete(key);
      }
    }
  }
}
