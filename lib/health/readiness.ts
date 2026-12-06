import 'server-only';

import { prisma } from '@/lib/db';

// Neon's free plan suspends idle compute; the first query after a suspend waits
// for it to resume, which regularly takes longer than one second. Give the check
// enough time to observe a waking database instead of reporting it as down.
export const DATABASE_TIMEOUT_MS = 5_000;

/** Check the database without returning provider or connection details. */
export async function isDatabaseReady(timeoutMs = DATABASE_TIMEOUT_MS): Promise<boolean> {
  let timeoutHandle: ReturnType<typeof setTimeout> | undefined;

  try {
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      new Promise<never>((_, reject) => {
        timeoutHandle = setTimeout(() => reject(new Error('readiness timeout')), timeoutMs);
      }),
    ]);
    return true;
  } catch {
    // The response intentionally contains no database error, host, or query.
    return false;
  } finally {
    if (timeoutHandle) clearTimeout(timeoutHandle);
  }
}
