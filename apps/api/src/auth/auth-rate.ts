import { HttpException, Injectable } from '@nestjs/common';
import { digest } from './credentials';

const WINDOW = 15 * 60 * 1000;
const MAX_BUCKETS = 4096;

@Injectable()
export class AuthRate {
  private buckets = new Map<string, { count: number; expiresAt: number }>();
  private nextSweep = 0;

  take(scope: string, subject: string, limit: number) {
    const now = Date.now();
    if (now >= this.nextSweep) {
      for (const [key, item] of this.buckets) {
        if (item.expiresAt <= now) this.buckets.delete(key);
      }
      this.nextSweep = now + 60_000;
    }

    const key = `${scope}:${digest(subject)}`;
    const item = this.buckets.get(key);
    if (item && item.expiresAt > now) {
      if (item.count >= limit)
        throw new HttpException('Réessayez plus tard.', 429);
      item.count += 1;
    } else {
      if (!item && this.buckets.size >= MAX_BUCKETS)
        throw new HttpException('Réessayez plus tard.', 429);
      this.buckets.set(key, { count: 1, expiresAt: now + WINDOW });
    }
  }
}
