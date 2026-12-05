import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@/lib/db';
import {
  createRefreshToken,
  hashToken,
  REFRESH_REUSE_GRACE_MS,
  rotateRefreshToken,
} from './provider';

const integrationEnabled = process.env.INTEGRATION_TESTS === '1';

describe.skipIf(!integrationEnabled)('PostgreSQL OAuth refresh rotation', () => {
  const clientId = `rotation-test-${randomUUID()}`;
  const userId = randomUUID();

  beforeAll(async () => {
    await prisma.oAuthAccessToken.deleteMany({ where: { clientId } });
    await prisma.oAuthRefreshToken.deleteMany({ where: { clientId } });
  });

  afterAll(async () => {
    await prisma.oAuthAccessToken.deleteMany({ where: { clientId } });
    await prisma.oAuthRefreshToken.deleteMany({ where: { clientId } });
  });

  it('keeps the family usable when one refresh token is reused concurrently', async () => {
    const initial = await createRefreshToken(clientId, userId, 'jobmark:read');
    const original = await prisma.oAuthRefreshToken.findUniqueOrThrow({
      where: { tokenHash: hashToken(initial.token) },
    });

    const results = await Promise.all([
      rotateRefreshToken(initial.token, clientId, userId, 'jobmark:read'),
      rotateRefreshToken(initial.token, clientId, userId, 'jobmark:read'),
    ]);

    expect(results.every(Boolean)).toBe(true);
    const family = await prisma.oAuthRefreshToken.findMany({
      where: { familyId: original.familyId },
    });
    expect(family).toHaveLength(3);
    expect(family.filter(token => token.consumedAt === null)).toHaveLength(2);
    expect(family.find(token => token.tokenHash === original.tokenHash)?.consumedAt).not.toBeNull();
  });

  it('revokes the whole family when a rotated token is replayed after the grace window', async () => {
    const initial = await createRefreshToken(clientId, userId, 'jobmark:read');
    const rotated = await rotateRefreshToken(initial.token, clientId, userId, 'jobmark:read');
    expect(rotated).not.toBeNull();
    await prisma.oAuthRefreshToken.update({
      where: { tokenHash: hashToken(initial.token) },
      data: { consumedAt: new Date(Date.now() - REFRESH_REUSE_GRACE_MS - 1_000) },
    });

    const replay = await rotateRefreshToken(initial.token, clientId, userId, 'jobmark:read');

    expect(replay).toBeNull();
    const successor = await prisma.oAuthRefreshToken.findUniqueOrThrow({
      where: { tokenHash: hashToken(rotated!.refreshToken.token) },
    });
    expect(successor.consumedAt).not.toBeNull();
    expect(
      await rotateRefreshToken(rotated!.refreshToken.token, clientId, userId, 'jobmark:read')
    ).toBeNull();
  });
});
