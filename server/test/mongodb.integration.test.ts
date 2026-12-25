import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db.js';

function testDatabase() {
  const uri = process.env.MONGODB_TEST_URI;
  if (!uri) throw new Error('Set MONGODB_TEST_URI to a dedicated test database.');
  return createDatabase(uri);
}

it('shares the same database across concurrent first requests', async () => {
  const database = testDatabase();
  try {
    const [first, second] = await Promise.all([database.getDb(), database.getDb()]);
    expect(first).toBe(second);
    await database.ping();
  } finally {
    await database.close();
  }
});

it('checks Express readiness and writes, reads and removes a record in MongoDB', async () => {
  const database = testDatabase();
  try {
    await request(createApp(database)).get('/api/health').expect(200, {
      status: 'ok', database: 'ready',
    });

    const records = (await database.getDb()).collection('phase1_smoke');
    const record = { runId: randomUUID(), name: 'Verity Phase 1' };
    const inserted = await records.insertOne(record);
    try {
      expect(inserted.acknowledged).toBe(true);
      expect(await records.findOne({ _id: inserted.insertedId })).toMatchObject(record);
    } finally {
      await records.deleteOne({ _id: inserted.insertedId });
    }
    expect(await records.findOne({ _id: inserted.insertedId })).toBeNull();
  } finally {
    await database.close();
  }
});
