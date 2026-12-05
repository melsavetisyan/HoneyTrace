const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { mkdtemp, writeFile, appendFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const test = require('node:test');
const { NestFactory } = require('@nestjs/core');
const { PrismaClient } = require('@prisma/client');
const { AppModule } = require('../dist/app.module');
const { DetectionService } = require('../dist/detection/detection.service');

const start = Date.parse('2026-12-05T10:00:00Z');

function record(eventid, ms, extra = {}) {
  return JSON.stringify({
    eventid, timestamp: new Date(start + ms), protocol: 'ssh',
    src_ip: '192.0.2.20', session: 'abcdef123456', ...extra,
  }) + '\n';
}

async function waitFor(check) {
  const deadline = Date.now() + 18000;
  while (Date.now() < deadline) {
    const value = await check();
    if (value) return value;
    await delay(100);
  }
  throw new Error('Timed out waiting for the incident poll.');
}

test('collector, detection worker, PostgreSQL and REST survive late events, replay and a Nest restart', async (t) => {
  const schema = `test_${randomUUID().replaceAll('-', '')}`;
  const url = new URL(process.env.DATABASE_URL);
  url.searchParams.set('schema', schema);
  const database = new PrismaClient({ datasourceUrl: url.href });
  const directory = await mkdtemp(join(tmpdir(), 'honeytrace-detection-'));
  const config = { DATABASE_URL: url.href, COWRIE_LOG_DIR: directory, COWRIE_SENSOR_ID: 'synthetic-lab' };
  const previous = Object.fromEntries(Object.keys(config).map((key) => [key, process.env[key]]));
  Object.assign(process.env, config);
  let app;
  t.after(async () => {
    try {
      await app?.close();
      await database.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    } finally {
      await database.$disconnect();
      await rm(directory, { recursive: true, force: true });
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });
  execFileSync(process.execPath, ['./node_modules/prisma/build/index.js', 'migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: url.href },
  });

  const file = join(directory, 'cowrie.json');
  const failed = (ms) => record('cowrie.login.failed', ms, { password: 'test-only-password' });
  await writeFile(file, [
    ...[0, 1000, 3000, 4000].map(failed),
    record('cowrie.login.success', 5000),
    record('cowrie.command.input', 6000, { input: 'synthetic-command-body' }),
  ].join(''));

  const startApp = async () => {
    app = await NestFactory.create(AppModule, { logger: false });
    app.setGlobalPrefix('api');
    await app.listen(0, '127.0.0.1');
    return app.getUrl();
  };
  let base = await startApp();
  const request = (route) => fetch(base + '/api' + route);
  const data = async (route) => {
    const response = await request(route);
    assert.equal(response.status, 200);
    return response.json();
  };
  const list = async () => (await data('/incidents')).items;

  const initial = await waitFor(async () => {
    const items = await list();
    return items.length === 2 && items;
  });
  assert.deepEqual(new Set(initial.map(({ ruleId }) => ruleId)), new Set(['R002','R003']));
  const r002 = initial.find(({ ruleId }) => ruleId === 'R002');
  await appendFile(file, failed(2000));
  const all = await waitFor(async () => {
    const items = await list();
    return items.find(({ ruleId }) => ruleId === 'R001')?.eventCount === 5 && items;
  });
  assert.deepEqual(new Set(all.map(({ ruleId }) => ruleId)), new Set(['R001','R002','R003']));
  const revised = all.find(({ ruleId }) => ruleId === 'R002');
  assert.equal(revised.id, r002.id);
  assert.equal(revised.eventCount, 6);
  const detail = await data('/incidents/' + revised.id);
  assert.equal(detail.events.length, 6);
  assert.equal(detail.events[2].occurredAt, new Date(start + 2000).toISOString());
  const postLogin = await data('/incidents/' + all.find(({ ruleId }) => ruleId === 'R003').id);
  for (const value of [detail, postLogin, await data('/events')]) {
    const json = JSON.stringify(value);
    assert(!json.includes('test-only-password') && !json.includes('synthetic-command-body'));
    assert(!json.includes('detectionKey'));
  }
  const pageOne = await data('/incidents?page=1&limit=1');
  assert(pageOne.hasNext);
  assert.notEqual(pageOne.items[0].id, (await data('/incidents?page=2&limit=1')).items[0].id);
  assert.equal((await request('/incidents?limit=101')).status, 400);
  assert.equal((await request('/incidents/' + randomUUID())).status, 404);

  const originalR001 = all.find(({ ruleId }) => ruleId === 'R001');
  await appendFile(file, failed(-1000));
  const expanded = await waitFor(async () => {
    const items = await list();
    return items.find(({ ruleId }) => ruleId === 'R001')?.eventCount === 6 && items;
  });
  const replacement = expanded.find(({ ruleId }) => ruleId === 'R001');
  assert.equal(expanded.length, 3);
  assert.notEqual(replacement.id, originalR001.id);
  assert.equal(replacement.firstSeenAt, new Date(start - 1000).toISOString());
  assert.equal(replacement.lastSeenAt, originalR001.lastSeenAt);
  assert.equal((await request('/incidents/' + originalR001.id)).status, 404);
  const replacementDetail = await data('/incidents/' + replacement.id);
  assert.equal(replacementDetail.events.length, 6);
  assert.equal(replacementDetail.events[0].occurredAt, replacement.firstSeenAt);
  assert.equal(expanded.find(({ ruleId }) => ruleId === 'R002').id, r002.id);

  const detection = new DetectionService(database);
  await detection.process(true);
  await detection.process(true);
  assert.deepEqual(await list(), expanded);

  await app.close();
  app = undefined;
  base = await startApp();
  await waitFor(async () => (await data('/health')).status === 'ok');
  assert.deepEqual(await list(), expanded);
  assert.equal(await database.incident.count(), 3);
  assert.equal(await database.incidentEvent.count(), 15);
});
