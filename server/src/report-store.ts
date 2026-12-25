import { mongo } from 'mongoose';
import type { Database } from './db.js';
import type { ReportInput } from './report-input.js';

type ObjectId = InstanceType<typeof mongo.ObjectId>;
type ReportDocument = ReportInput & { createdAt: Date; updatedAt: Date };

function reportView({ _id, ...report }: ReportDocument & { _id: ObjectId }) {
  return { id: _id.toHexString(), ...report };
}

export function createReportStore(getDb: Database['getDb']) {
  async function reports() {
    return (await getDb()).collection<ReportDocument>('reports');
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
  };
}

export type ReportStore = ReturnType<typeof createReportStore>;
