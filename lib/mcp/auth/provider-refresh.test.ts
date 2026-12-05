import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  refreshFindUnique: vi.fn(),
  refreshUpdateMany: vi.fn(),
  refreshDelete: vi.fn(),
  refreshCount: vi.fn(),
  accessCreate: vi.fn(),
  refreshCreate: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock('@/lib/db', () => ({
  prisma: {
    oAuthRefreshToken: {
      findUnique: mocks.refreshFindUnique,
      updateMany: mocks.refreshUpdateMany,
      delete: mocks.refreshDelete,
      create: mocks.refreshCreate,
      count: mocks.refreshCount,
    },
    oAuthAccessToken: { create: mocks.accessCreate },
    $transaction: mocks.transaction,
  },
}));

import { hashPKCE, REFRESH_REUSE_GRACE_MS, rotateRefreshToken } from './provider';

describe('refresh token rotation concurrency', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.transaction.mockImplementation(async (callback: (transaction: unknown) => unknown) =>
      callback({
        oAuthRefreshToken: {
          findUnique: mocks.refreshFindUnique,
          updateMany: mocks.refreshUpdateMany,
          delete: mocks.refreshDelete,
          create: mocks.refreshCreate,
          count: mocks.refreshCount,
        },
        oAuthAccessToken: { create: mocks.accessCreate },
      })
    );

    mocks.refreshFindUnique.mockResolvedValue({
      tokenHash: 'hashed-refresh-token',
      clientId: 'client-1',
      userId: 'user-1',
      scope: 'jobmark:read',
      familyId: 'family-1',
      consumedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      pkceCodeVerifier: null,
    });
    mocks.refreshUpdateMany.mockImplementation(({ where }: { where: { tokenHash?: string } }) =>
      where.tokenHash ? { count: 1 } : { count: 0 }
    );
    mocks.accessCreate.mockResolvedValue({});
    mocks.refreshCreate.mockResolvedValue({});
    mocks.refreshCount.mockResolvedValue(1);
  });

  it('allows only one concurrent request to mint a token pair', async () => {
    let consumeAttempts = 0;
    mocks.refreshUpdateMany.mockImplementation(({ where }: { where: { tokenHash?: string } }) => {
      if (where.tokenHash) {
        consumeAttempts += 1;
        return Promise.resolve({ count: consumeAttempts === 1 ? 1 : 0 });
      }
      return Promise.resolve({ count: 0 });
    });

    const results = await Promise.all([
      rotateRefreshToken('refresh-token', 'client-1', 'user-1', 'jobmark:read'),
      rotateRefreshToken('refresh-token', 'client-1', 'user-1', 'jobmark:read'),
    ]);

    expect(results.filter(Boolean)).toHaveLength(1);
    expect(results.filter(result => result === null)).toHaveLength(1);
    expect(mocks.accessCreate).toHaveBeenCalledTimes(1);
    expect(mocks.refreshCreate).toHaveBeenCalledTimes(1);
  });

  const consumedToken = (consumedAgoMs: number, pkceCodeVerifier: string | null = null) => ({
    tokenHash: 'hashed-refresh-token',
    clientId: 'client-1',
    userId: 'user-1',
    scope: 'jobmark:read',
    familyId: 'family-1',
    consumedAt: new Date(Date.now() - consumedAgoMs),
    expiresAt: new Date(Date.now() + 60_000),
    pkceCodeVerifier,
  });
  const familyRevocations = () =>
    mocks.refreshUpdateMany.mock.calls.filter(([args]) => 'familyId' in args.where);

  it('mints a new pair when a just-rotated token is reused within the grace window', async () => {
    mocks.refreshFindUnique.mockResolvedValue(consumedToken(57));

    const result = await rotateRefreshToken('refresh-token', 'client-1', 'user-1', 'jobmark:read');

    expect(result).not.toBeNull();
    expect(mocks.refreshCreate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ familyId: 'family-1' }) })
    );
    expect(familyRevocations()).toHaveLength(0);
  });

  it('does not revive a revoked family within the grace window', async () => {
    mocks.refreshFindUnique.mockResolvedValue(consumedToken(57));
    mocks.refreshCount.mockResolvedValue(0);

    const result = await rotateRefreshToken('refresh-token', 'client-1', 'user-1', 'jobmark:read');

    expect(result).toBeNull();
    expect(mocks.refreshCreate).not.toHaveBeenCalled();
  });

  it('revokes the family when reuse happens after the grace window', async () => {
    mocks.refreshFindUnique.mockResolvedValue(consumedToken(REFRESH_REUSE_GRACE_MS + 1_000));

    const result = await rotateRefreshToken('refresh-token', 'client-1', 'user-1', 'jobmark:read');

    expect(result).toBeNull();
    expect(mocks.refreshCreate).not.toHaveBeenCalled();
    expect(familyRevocations()).toHaveLength(1);
  });

  it('requires the PKCE verifier for reuse within the grace window', async () => {
    mocks.refreshFindUnique.mockResolvedValue(consumedToken(57, hashPKCE('right-verifier')));

    const result = await rotateRefreshToken(
      'refresh-token',
      'client-1',
      'user-1',
      'jobmark:read',
      'wrong-verifier'
    );

    expect(result).toBeNull();
    expect(mocks.refreshCreate).not.toHaveBeenCalled();
    expect(familyRevocations()).toHaveLength(1);
  });

  it('lets the losing concurrent request use the grace once the winner has rotated', async () => {
    mocks.refreshFindUnique
      .mockResolvedValueOnce({ ...consumedToken(0), consumedAt: null })
      .mockResolvedValueOnce(consumedToken(5));
    mocks.refreshUpdateMany.mockResolvedValue({ count: 0 });

    const result = await rotateRefreshToken('refresh-token', 'client-1', 'user-1', 'jobmark:read');

    expect(result).not.toBeNull();
    expect(familyRevocations()).toHaveLength(0);
  });
});
