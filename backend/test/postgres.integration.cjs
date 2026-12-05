const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { mkdtemp, rename, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const test = require('node:test');
const { PrismaClient } = require('@prisma/client');
const { EventsStore } = require('../dist/events/events.store');
const { importCowrieLogs } = require('../dist/events/cowrie-collector');

test('PostgreSQL atomically stores events and cursors across polls, restart and rotation', async (t) => {
  const schema = `test_${randomUUID().replaceAll('-', '')}`;
  const url = new URL(process.env.DATABASE_URL);
  url.searchParams.set('schema', schema);
  const prisma = new PrismaClient({ datasourceUrl: url.href });
  const directory = await mkdtemp(join(tmpdir(), 'honeytrace-postgres-'));
  t.after(async () => {
    try {
      await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    } finally {
      await prisma.$disconnect();
      await rm(directory, { recursive: true, force: true });
    }
  });
  execFileSync(process.execPath, ['./node_modules/prisma/build/index.js', 'migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: url.href },
  });

  const active = join(directory, 'cowrie.json');
  const event = '{"eventid":"cowrie.login.success","timestamp":"2026-12-05T01:02:03Z","password":"fictional-only"}\n';
  await writeFile(active, event + event);
  await Promise.all([1, 2].map(() => importCowrieLogs(directory, 'test', new EventsStore(prisma))));
  assert.equal(await prisma.event.count(), 2);
  assert.equal(await prisma.cowrieCheckpoint.count(), 1);

  await prisma.$disconnect();
  const restarted = new PrismaClient({ datasourceUrl: url.href });
  try {
    await importCowrieLogs(directory, 'test', new EventsStore(restarted));
    assert.equal(await restarted.event.count(), 2);
    await rename(active, join(directory, 'cowrie.json.2026-12-05'));
    await writeFile(active, '{invalid\n' + event);
    const store = new EventsStore(restarted);
    await importCowrieLogs(directory, 'test', store);
    await importCowrieLogs(directory, 'test', store);
    const events = await restarted.event.findMany();
    assert.equal(events.length, 3);
    assert.equal(new Set(events.map((entry) => entry.sourceRecordId)).size, 3);
    assert(!JSON.stringify(events).includes('fictional-only'));
  } finally {
    await restarted.$disconnect();
  }
});
