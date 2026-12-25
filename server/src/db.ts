import mongoose from 'mongoose';

export class DatabaseUnavailableError extends Error {
  override name = 'DatabaseUnavailableError';
}

export function createDatabase(uri: string, dbName?: string) {
  const connection = mongoose.createConnection();
  let opening: Promise<unknown> | undefined;

  async function getDb() {
    if (!connection.db) {
      opening ??= connection
        .openUri(uri, { dbName, serverSelectionTimeoutMS: 2000 })
        .finally(() => { opening = undefined; });
      try {
        await opening;
      } catch (cause) {
        throw new DatabaseUnavailableError('Could not connect to MongoDB', { cause });
      }
    }
    const db = connection.db;
    if (!db) throw new DatabaseUnavailableError('MongoDB connection is not available');
    return db;
  }

  return {
    getDb,
    async ping() {
      const db = await getDb();
      await db.command({ ping: 1 });
    },
    close: () => connection.close(),
  };
}

export type Database = ReturnType<typeof createDatabase>;
