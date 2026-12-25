import { mongo } from 'mongoose';
import { ComparisonInputError } from './compare.js';

export const historyOrder = { createdAt: -1, _id: -1 } as const;
export const pageSize = 25;

export function historyQuery(query: { cursor?: unknown; pending?: unknown }, parent = 'reports') {
  const { cursor, pending } = query;
  if (pending !== undefined && pending !== 'true') throw new ComparisonInputError('Use pending=true or omit pending.');
  const scope = parent + (pending ? '.pending' : '.all');
  if (cursor === undefined) return { scope, pending: !!pending, before: {} };

  const match = typeof cursor === 'string' && /^([a-z0-9]+\.(?:pending|all))\.(\d{1,15})\.([a-f0-9]{24})$/.exec(cursor);
  if (!match || match[1] !== scope) throw new ComparisonInputError('Invalid cursor for this history.');
  const createdAt = new Date(Number(match[2]));
  const id = new mongo.ObjectId(match[3]);
  // Strictly older in the same order as the index, including millisecond ties.
  const before = { $or: [{ createdAt: { $lt: createdAt } }, { createdAt, _id: { $lt: id } }] };
  return { scope, pending: !!pending, before };
}

export type HistoryQuery = ReturnType<typeof historyQuery>;

export function historyPage<T extends { id: string; createdAt: Date }>(rows: T[], scope: string) {
  const last = rows[pageSize - 1];
  const nextCursor = rows.length > pageSize ? [scope, last.createdAt.getTime(), last.id].join('.') : undefined;
  return { items: rows.slice(0, pageSize), nextCursor };
}
