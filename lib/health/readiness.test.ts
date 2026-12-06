import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ queryRaw: vi.fn() }));

vi.mock('@/lib/db', () => ({ prisma: { $queryRaw: mocks.queryRaw } }));

import { DATABASE_TIMEOUT_MS, isDatabaseReady } from './readiness';

function resolveAfter(ms: number) {
  return new Promise(resolve => setTimeout(() => resolve([{ '?column?': 1 }]), ms));
}

describe('isDatabaseReady', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.queryRaw.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('waits long enough for a database resuming from suspend', async () => {
    mocks.queryRaw.mockImplementation(() => resolveAfter(2_500));

    const ready = isDatabaseReady();
    await vi.advanceTimersByTimeAsync(2_500);

    await expect(ready).resolves.toBe(true);
  });

  it('reports not ready when the database does not answer within the limit', async () => {
    mocks.queryRaw.mockImplementation(() => resolveAfter(DATABASE_TIMEOUT_MS + 1_000));

    const ready = isDatabaseReady();
    await vi.advanceTimersByTimeAsync(DATABASE_TIMEOUT_MS);

    await expect(ready).resolves.toBe(false);
  });

  it('reports not ready without details when the query fails', async () => {
    mocks.queryRaw.mockRejectedValue(new Error('connection refused to db.internal'));

    await expect(isDatabaseReady()).resolves.toBe(false);
  });
});
