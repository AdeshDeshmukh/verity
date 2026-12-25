import { reportBytes, verificationBytes, sizeMessage } from '../../server/src/request-limits.js';
import { canonicalJson } from '../../server/src/canonical-json.js';
import type { DemoParameters, DemoPreview, ReportInput, VerificationInput } from '../../server/src/report-input.js';
import type { RunEvidence } from '../../server/src/evidence.js';

export type Report = ReportInput & { id: string; createdAt: string; updatedAt: string };
export type ManualReportInput = Extract<ReportInput, { mode: 'manual' }>;
export type Verification = VerificationInput & {
  id: string; reportId: string; createdAt: string; reportSnapshot: Report;
};
export type ManualVerificationInput = {
  mode: 'manual';
  original: { revision: string; evidence: RunEvidence };
  candidate: { revision: string; evidence: RunEvidence };
};
type ReportSummary = Pick<Report, 'id' | 'project' | 'title' | 'mode' | 'createdAt'> & { pending?: boolean };
type VerificationSummary = Pick<Verification, 'id' | 'source' | 'createdAt'> & {
  pending?: boolean;
  verdict: Verification['comparison']['verdict'];
  originalRevision: string;
  candidateRevision: string;
};

export type HistoryEntry = ReportSummary | VerificationSummary;

class ApiError extends Error {
  constructor(message: string, readonly fields: string[]) {
    super(message);
  }
}

export class UnknownSaveError extends Error {
  constructor(detail = '') {
    super(['Save outcome unknown.', detail, 'Check saved history before trying again.'].filter(Boolean).join(' '));
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return [error.message, ...error.fields].join(' ');
  if (error instanceof TypeError) return 'Could not reach the Verity API. Check the local server and try again.';
  return error instanceof Error ? error.message : 'The request could not be completed.';
}

type RequestOptions = {
  signal?: AbortSignal;
  post?: { key: 'report' | 'verification'; body: unknown; idempotencyKey?: string } | { key: 'preview'; body: DemoParameters };
};

async function request<T>(path: string, { signal, post }: RequestOptions = {}): Promise<T> {
  const save = post?.key === 'preview' ? undefined : post;
  const deadline = AbortSignal.timeout(5000);
  const combined = signal ? AbortSignal.any([signal, deadline]) : deadline;
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (save?.idempotencyKey) {
    headers.set('Idempotency-Key', save.idempotencyKey);
    headers.set('Verity-Recovery', 'pending');
  }
  const payload = post && JSON.stringify(post.body);
  const limit = post?.key === 'verification' ? verificationBytes : reportBytes;
  if (payload && new TextEncoder().encode(payload).length > limit) throw new Error(sizeMessage(limit));
  const options: RequestInit = post
    ? { method: 'POST', headers, body: payload }
    : { cache: 'no-store' };
  try {
    const response = await fetch(path, { ...options, signal: combined });
    const body = await response.json().catch((error) => {
      if (combined.aborted) throw error;
      return null;
    });
    if (save && response.status >= 500) {
      const detail = response.status === 503 ? 'MongoDB is unavailable.' : '';
      throw new UnknownSaveError(detail);
    }
    if (!response.ok) {
      const message = typeof body?.message === 'string' ? body.message : 'Verity could not complete the request.';
      const fields = Array.isArray(body?.fields)
        ? (body.fields as { path: string; message: string }[]).map((field) => `${field.path} — ${field.message}`)
        : [];
      throw new ApiError(message, fields);
    }
    if (save) {
      const id = body?.[save.key]?.id;
      if (response.status !== 201 || typeof id !== 'string' || !/^[a-f0-9]{24}$/i.test(id)) {
        throw new UnknownSaveError();
      }
      if (save.idempotencyKey && response.headers.get('Location') !== `/api/${save.key}s/${id}`) {
        throw new UnknownSaveError();
      }
    }
    if (!body) throw new Error('The API returned an unreadable response.');
    return body as T;
  } catch (error) {
    if (error instanceof ApiError || error instanceof UnknownSaveError) throw error;
    if (save) throw new UnknownSaveError();
    if (deadline.aborted && combined.reason === deadline.reason) throw new Error('Loading timed out. Try again.', { cause: error });
    throw error;
  }
}

type HistoryOptions = { pending?: boolean; cursor?: string };

function historyPath(path: string, options?: HistoryOptions) {
  const params = new URLSearchParams();
  if (options?.pending) params.set('pending', 'true');
  if (options?.cursor) params.set('cursor', options.cursor);
  return params.size ? path + '?' + params : path;
}

export async function listReports(signal?: AbortSignal, options?: HistoryOptions) {
  const result = await request<{ reports: ReportSummary[]; nextCursor?: string }>(
    historyPath('/api/reports', options), { signal },
  );
  if (!Array.isArray(result.reports)) throw new Error('Could not load saved reports. Try again.');
  return result;
}

export async function createReport(
  body: ManualReportInput | { mode: 'demo'; endDate: string }, signal?: AbortSignal, idempotencyKey?: string,
) {
  const result = await request<{ report: Report }>('/api/reports', { signal, post: { key: 'report', body, idempotencyKey } });
  if (body.mode === 'manual') {
    const { id, createdAt, updatedAt, ...input } = result.report;
    if (!id || !createdAt || !updatedAt || canonicalJson(input) !== canonicalJson(body)) throw new UnknownSaveError();
  }
  return result;
}

export async function getReport(id: string, signal: AbortSignal, options?: HistoryOptions) {
  const result = await request<{ report: Report; verifications: VerificationSummary[]; nextCursor?: string }>(
    historyPath(`/api/reports/${encodeURIComponent(id)}`, options), { signal },
  );
  if (result.report?.id !== id.toLowerCase() || !Array.isArray(result.report.scenarios) ||
    !Array.isArray(result.verifications)) throw new Error('Could not load the requested report. Try again.');
  return result;
}

export async function createVerification(
  id: string, body: ManualVerificationInput | { mode: 'demo'; candidateVariant: DemoParameters['candidateVariant'] },
  signal?: AbortSignal, idempotencyKey?: string,
) {
  const result = await request<{ verification: Verification }>(`/api/reports/${encodeURIComponent(id)}/verifications`, {
    signal, post: { key: 'verification', body, idempotencyKey },
  });
  const saved = result.verification;
  if (body.mode === 'manual' && (saved.source !== 'manual' || saved.reportId !== id ||
    saved.reportSnapshot?.id !== id || canonicalJson(body.original) !== canonicalJson(saved.original) ||
    canonicalJson(body.candidate) !== canonicalJson(saved.candidate))) throw new UnknownSaveError();
  return result;
}

export type SaveKind = 'reports' | 'verifications';

export async function acknowledge(kind: SaveKind, id: string) {
  const response = await fetch('/api/' + kind + '/' + encodeURIComponent(id) + '/acknowledgement', {
    method: 'PUT', keepalive: true, signal: AbortSignal.timeout(5000),
  });
  if (response.status !== 204) throw new Error('Could not confirm receipt. The saved record remains available.');
}

export async function getVerification(id: string, signal: AbortSignal) {
  const result = await request<{ verification: Verification }>(`/api/verifications/${encodeURIComponent(id)}`, { signal });
  const saved = result.verification;
  if (saved?.id !== id.toLowerCase() || !saved.reportId || saved.reportSnapshot?.id !== saved.reportId ||
    !Array.isArray(saved.comparison?.rows)) throw new Error('Could not load the requested verification. Try again.');
  return result;
}

export async function previewDemo(body: DemoParameters, signal: AbortSignal) {
  const result = await request<DemoPreview>('/api/demo/run', { signal, post: { key: 'preview', body } });
  if (result.source !== 'computed-demo' || result.demo?.endDate !== body.endDate ||
    result.demo.candidateVariant !== body.candidateVariant ||
    !Array.isArray(result.comparison?.rows) || !Array.isArray(result.plan?.scenarios)) {
    throw new Error('The preview does not match your selection. Try again.');
  }
  return result;
}

export async function getMarkdown(id: string, signal: AbortSignal) {
  const path = '/api/verifications/' + encodeURIComponent(id) + '/markdown';
  const deadline = AbortSignal.timeout(5000);
  try {
    const response = await fetch(path, { cache: 'no-store', signal: AbortSignal.any([signal, deadline]) });
    if (response.status === 404) throw new Error('This saved verification could not be found.');
    if (response.status !== 200) throw new Error('Could not load the Markdown export.');
    const type = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
    if (type !== 'text/markdown' || response.headers.get('Content-Location') !== path) {
      throw new Error('The export did not match this verification.');
    }
    const text = await response.text();
    if (!text.trim()) throw new Error('The Markdown export was empty.');
    return text;
  } catch (error) {
    if (deadline.aborted && !signal.aborted) throw new Error('The Markdown export timed out.', { cause: error });
    throw error;
  }
}
