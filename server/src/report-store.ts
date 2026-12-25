import { createHash } from 'node:crypto';
import { mongo } from 'mongoose';
import { canonicalJson } from './canonical-json.js';
import { historyOrder, type HistoryQuery, pageSize } from './history.js';
import type { Database } from './db.js';
import type { ReportInput, VerificationInput } from './report-input.js';

type ObjectId = InstanceType<typeof mongo.ObjectId>;
type SaveOptions = { key: string; recover: boolean };
// The original unique index also matches scalar UUIDs from earlier versions.
type Receipt = { idempotencyKey?: string[]; recoveryKey?: string };
type ReportDocument = ReportInput & { createdAt: Date; updatedAt: Date };
type StoredReport = ReportDocument & { id: string };
type VerificationDocument = VerificationInput & { reportId: ObjectId; reportSnapshot: StoredReport; createdAt: Date };

export class IdempotencyConflict extends Error {
  constructor() {
    super('This save key was already used for a different request.');
  }
}

function unique(field: keyof Receipt) {
  return { unique: true, partialFilterExpression: { [field]: { $exists: true } } };
}

// Share initialization across concurrent requests and allow a retry after an outage.
function ensureIndexes(create: () => Promise<unknown>) {
  let ready: Promise<unknown> | undefined;
  return () => ready ??= create().catch((error) => {
    ready = undefined;
    throw error;
  });
}

// Match and bind the retry key in the same MongoDB operation. Acknowledgement
// can release the pending match immediately afterwards without losing the alias.
// On a uniqueness conflict only the original key can identify the right record.
async function writeOrReplay<T>(
  write: () => Promise<T | null>, byKey: () => Promise<T | null>,
): Promise<T> {
  try {
    const result = await write();
    if (!result) throw new Error('Missing save result.');
    return result;
  } catch (error) {
    if (!(error instanceof mongo.MongoServerError) || error.code !== 11000) throw error;
    const bound = await byKey();
    if (!bound) throw error;
    return bound;
  }
}

function recoveryKey(input: unknown) {
  return createHash('sha256').update(canonicalJson(input)).digest('hex');
}

function reportView({ _id, ...report }: ReportDocument & Receipt & { _id: ObjectId }): StoredReport {
  delete report.idempotencyKey;
  delete report.recoveryKey;
  return { id: _id.toHexString(), ...report };
}

function verificationView({ _id, reportId, ...verification }: VerificationDocument & Receipt & { _id: ObjectId }) {
  delete verification.idempotencyKey;
  delete verification.recoveryKey;
  return { id: _id.toHexString(), reportId: reportId.toHexString(), ...verification };
}

function verificationRequest(input: VerificationInput) {
  return input.source === 'manual' ? { original: input.original, candidate: input.candidate } : input.demo;
}

export function createReportStore(getDb: Database['getDb']) {
  async function reports() {
    return (await getDb()).collection<ReportDocument & Receipt>('reports');
  }

  async function verifications() {
    return (await getDb()).collection<VerificationDocument & Receipt>('verifications');
  }

  // Build these on the first read, including workspaces created before pagination.
  const pendingReport = { mode: 'manual' as const, recoveryKey: { $exists: true } };
  const pendingVerification = { recoveryKey: { $exists: true } };
  const ensureReportHistory = ensureIndexes(async () => {
    const collection = await reports();
    await collection.createIndex(historyOrder);
    await collection.createIndex({ mode: 1, ...historyOrder }, { partialFilterExpression: pendingReport });
  });
  const ensureVerificationHistory = ensureIndexes(async () => {
    const collection = await verifications();
    await collection.createIndex({ reportId: 1, ...historyOrder });
    await collection.createIndex({ reportId: 1, ...historyOrder, recoveryKey: 1 },
      { partialFilterExpression: pendingVerification });
  });

  const ensureReportKeys = ensureIndexes(async () => {
    const collection = await reports();
    await collection.createIndex({ idempotencyKey: 1 }, unique('idempotencyKey'));
    await collection.createIndex({ recoveryKey: 1 }, unique('recoveryKey'));
  });
  const ensureVerificationKeys = ensureIndexes(async () => {
    const collection = await verifications();
    await collection.createIndex({ reportId: 1, idempotencyKey: 1 }, unique('idempotencyKey'));
    await collection.createIndex({ reportId: 1, recoveryKey: 1 }, unique('recoveryKey'));
  });

  return {
    async createReport(input: ReportInput, options?: SaveOptions) {
      const collection = await reports();
      if (options) await ensureReportKeys();
      const now = new Date();
      const document = { ...input, createdAt: now, updatedAt: now };
      const saved = await writeOrReplay(async () => {
        if (options?.recover) {
          return collection.findOneAndUpdate({ recoveryKey: recoveryKey(input) },
            { $setOnInsert: document, $addToSet: { idempotencyKey: options.key } },
            { upsert: true, returnDocument: 'after', ignoreUndefined: true });
        }
        const { insertedId } = await collection.insertOne({
          ...document, idempotencyKey: options && [options.key],
        }, { ignoreUndefined: true });
        return { ...document, _id: insertedId };
      }, async () => options ? collection.findOne({ idempotencyKey: options.key }) : null);
      const view = reportView(saved);
      const { id, createdAt, updatedAt, ...original } = view;
      if (options && canonicalJson(input) !== canonicalJson(original)) throw new IdempotencyConflict();
      return { id, createdAt, updatedAt, ...original };
    },
    async listReports({ before, pending }: HistoryQuery) {
      await ensureReportHistory();
      const filter = { ...before, ...(pending && pendingReport) };
      const documents = await (await reports()).find(filter, {
        projection: { mode: 1, project: 1, title: 1, createdAt: 1, recoveryKey: 1 },
      }).sort(historyOrder).limit(pageSize + 1).toArray();
      return documents.map(({ _id, mode, project, title, createdAt, recoveryKey }) => ({
        id: _id.toHexString(), mode, project, title, createdAt,
        ...(mode === 'manual' && recoveryKey && { pending: true }),
      }));
    },
    async findReport(id: ObjectId) {
      const document = await (await reports()).findOne({ _id: id });
      return document && reportView(document);
    },
    async listVerifications(reportId: ObjectId, { before, pending }: HistoryQuery) {
      await ensureVerificationHistory();
      const filter = { reportId, ...before, ...(pending && pendingVerification) };
      return (await verifications()).find(filter, {
        projection: { source: 1, createdAt: 1, 'comparison.verdict': 1, 'original.revision': 1,
          'candidate.revision': 1, recoveryKey: 1 },
      }).sort(historyOrder).limit(pageSize + 1).map(
        ({ _id, source, createdAt, comparison, original, candidate, recoveryKey }) => ({
          id: _id.toHexString(), source, createdAt, verdict: comparison.verdict,
          originalRevision: original.revision, candidateRevision: candidate.revision,
          ...(recoveryKey && { pending: true }),
        }),
      ).toArray();
    },
    async createVerification(report: StoredReport, input: VerificationInput, options?: SaveOptions) {
      const collection = await verifications();
      if (options) await ensureVerificationKeys();
      const reportId = new mongo.ObjectId(report.id);
      const request = verificationRequest(input);
      const document = { ...input, reportSnapshot: report, createdAt: new Date() };
      const saved = await writeOrReplay(async () => {
        if (options?.recover) {
          return collection.findOneAndUpdate({ reportId, recoveryKey: recoveryKey(request) },
            { $setOnInsert: document, $addToSet: { idempotencyKey: options.key } },
            { upsert: true, returnDocument: 'after', ignoreUndefined: true });
        }
        const { insertedId } = await collection.insertOne({
          ...document, reportId, idempotencyKey: options && [options.key],
        }, { ignoreUndefined: true });
        return { ...document, reportId, _id: insertedId };
      }, async () => options ? collection.findOne({ reportId, idempotencyKey: options.key }) : null);
      if (options && canonicalJson(request) !== canonicalJson(verificationRequest(saved))) throw new IdempotencyConflict();
      return verificationView(saved);
    },
    async acknowledge(kind: 'reports' | 'verifications', id: ObjectId) {
      // Demo reports are permanent per date. Only release the pending match
      // for manual reports and individual snapshots. Never edit the evidence.
      const collection = (await getDb()).collection(kind);
      const filter = kind === 'reports' ? { _id: id, mode: 'manual' } : { _id: id };
      const result = await collection.updateOne(filter, { $unset: { recoveryKey: '' } });
      return result.matchedCount === 1;
    },
    async findVerification(id: ObjectId) {
      const document = await (await verifications()).findOne({ _id: id });
      return document && verificationView(document);
    },
  };
}

export type ReportStore = ReturnType<typeof createReportStore>;
