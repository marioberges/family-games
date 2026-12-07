// Token buckets per client address. Room codes are short on purpose, so
// guessing them, and opening rooms, must be slow.
export class RateLimit {
  constructor({ capacity, perMinute, clock = () => Date.now() }) {
    this.capacity = capacity;
    this.rate = perMinute / 60000;
    this.clock = clock;
    this.buckets = new Map();
  }

  allow(key) {
    const now = this.clock();
    const b = this.buckets.get(key) || { tokens: this.capacity, at: now };
    b.tokens = Math.min(this.capacity, b.tokens + (now - b.at) * this.rate);
    b.at = now;
    const ok = b.tokens >= 1;
    if (ok) b.tokens -= 1;
    this.buckets.set(key, b);
    if (this.buckets.size > 5000) this.sweep(now);
    return ok;
  }

  sweep(now = this.clock()) {
    for (const [k, b] of this.buckets) {
      if (b.tokens + (now - b.at) * this.rate >= this.capacity) this.buckets.delete(k);
    }
  }
}
