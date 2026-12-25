export type Health =
  | { status: 'ready' }
  | { status: 'database-unavailable' }
  | { status: 'timed-out' }
  | { status: 'invalid-response' }
  | { status: 'api-unavailable' };

export async function getHealth(signal: AbortSignal): Promise<Health> {
  const deadline = AbortSignal.timeout(5000);
  const requestSignal = AbortSignal.any([signal, deadline]);
  try {
    const response = await fetch('/api/health', { signal: requestSignal, cache: 'no-store' });
    const body = await response.json() as { status?: string; database?: string; code?: string } | null;
    if (response.status === 200 && body?.status === 'ok' && body.database === 'ready') {
      return { status: 'ready' };
    }
    if (response.status === 503 && body?.code === 'DATABASE_UNAVAILABLE') {
      return { status: 'database-unavailable' };
    }
    return { status: 'invalid-response' };
  } catch (error) {
    if (deadline.aborted && requestSignal.reason === deadline.reason) {
      return { status: 'timed-out' };
    }
    if (error instanceof SyntaxError) return { status: 'invalid-response' };
    throw error;
  }
}
