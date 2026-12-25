import { mongo } from 'mongoose';
import type { Database } from './db.js';
import type { ReportInput, VerificationInput } from './report-input.js';

type ObjectId = InstanceType<typeof mongo.ObjectId>;
type ReportDocument = ReportInput & { createdAt: Date; updatedAt: Date };
type StoredReport = ReportDocument & { id: string };
type VerificationDocument = VerificationInput & { reportId: ObjectId; reportSnapshot: StoredReport; createdAt: Date };

function reportView({ _id, ...report }: ReportDocument & { _id: ObjectId }): StoredReport {
  return { id: _id.toHexString(), ...report };
}

function verificationView({ _id, reportId, ...verification }: VerificationDocument & { _id: ObjectId }) {
  return { id: _id.toHexString(), reportId: reportId.toHexString(), ...verification };
}

export function createReportStore(getDb: Database['getDb']) {
  async function reports() {
    return (await getDb()).collection<ReportDocument>('reports');
  }

  async function verifications() {
    return (await getDb()).collection<VerificationDocument>('verifications');
  }

  return {
    async createReport(input: ReportInput) {
      const now = new Date();
      const document = { ...input, createdAt: now, updatedAt: now };
      const { insertedId } = await (await reports()).insertOne(document, { ignoreUndefined: true });
      return reportView({ ...document, _id: insertedId });
    },
    async listReports() {
      const documents = await (await reports()).find({}, {
        projection: { mode: 1, project: 1, title: 1, createdAt: 1 },
      }).sort({ createdAt: -1, _id: -1 }).toArray();
      return documents.map(({ _id, mode, project, title, createdAt }) => ({
        id: _id.toHexString(), mode, project, title, createdAt,
      }));
    },
    async findReport(id: ObjectId) {
      const document = await (await reports()).findOne({ _id: id });
      return document && reportView(document);
    },
    async listVerifications(reportId: ObjectId) {
      return (await verifications()).find({ reportId }, {
        projection: { source: 1, createdAt: 1, 'comparison.verdict': 1, 'original.revision': 1,
          'candidate.revision': 1 },
      }).sort({ createdAt: -1, _id: -1 }).map(
        ({ _id, source, createdAt, comparison, original, candidate }) => ({
          id: _id.toHexString(), source, createdAt, verdict: comparison.verdict,
          originalRevision: original.revision, candidateRevision: candidate.revision,
        }),
      ).toArray();
    },
    async createVerification(report: StoredReport, input: VerificationInput) {
      const document = {
        ...input, reportId: new mongo.ObjectId(report.id), reportSnapshot: report, createdAt: new Date(),
      };
      const { insertedId } = await (await verifications()).insertOne(document, { ignoreUndefined: true });
      return verificationView({ ...document, _id: insertedId });
    },
    async findVerification(id: ObjectId) {
      const document = await (await verifications()).findOne({ _id: id });
      return document && verificationView(document);
    },
  };
}

export type ReportStore = ReturnType<typeof createReportStore>;
