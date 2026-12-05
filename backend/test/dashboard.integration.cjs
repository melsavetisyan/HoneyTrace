const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const test = require('node:test');
const { Module } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const { PrismaClient } = require('@prisma/client');
const { DashboardModule } = require('../dist/dashboard/dashboard.module');
const { EventsController } = require('../dist/events/events.controller');
const { IncidentsController } = require('../dist/detection/incidents.controller');
const { PrismaModule } = require('../dist/prisma.module');

class ApiTestModule {}
Module({ imports: [DashboardModule, PrismaModule], controllers: [EventsController, IncidentsController] })(ApiTestModule);

test('dashboard aggregates, filters and session timelines use PostgreSQL', async (t) => {
  const schema = `test_${randomUUID().replaceAll('-', '')}`;
  const original = process.env.DATABASE_URL;
  const url = new URL(original);
  url.searchParams.set('schema', schema);
  process.env.DATABASE_URL = url.href;
  const database = new PrismaClient({ datasourceUrl: url.href });
  let app;
  t.after(async () => {
    try {
      await app?.close();
      await database.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    } finally {
      await database.$disconnect();
      process.env.DATABASE_URL = original;
    }
  });
  execFileSync(process.execPath, ['./node_modules/prisma/build/index.js', 'migrate', 'deploy']);
  app = await NestFactory.create(ApiTestModule, { logger: false });
  app.setGlobalPrefix('api');
  await app.listen(0, '127.0.0.1');
  const base = await app.getUrl();
  const request = (route) => fetch(base + '/api' + route);
  const get = async (route) => {
    const response = await request(route);
    assert.equal(response.status, 200, route);
    return response.json();
  };

  const empty = await get('/dashboard');
  assert.deepEqual(empty.totals, { events: 0, uniqueIps: 0, incidents: 0, high: 0 });
  assert.equal(empty.activity.length, 24);
  assert(empty.activity.every(({ count }) => count === 0));
  const now = Date.now();
  const sessionId = 'abcdef000001';
  const one = await database.event.create({ data: {
    sensorId: 'test-a', sessionId, sourceIp: '192.0.2.10', eventType: 'cowrie.login.failed',
    occurredAt: new Date(now - 60_000), details: {}, sourceRecordId: 'demo:1',
  } });
  await database.event.createMany({ data: [
    { sensorId: 'test-a', sessionId, sourceIp: '192.0.2.10', eventType: 'cowrie.login.success', occurredAt: new Date(now - 1000), details: {}, sourceRecordId: 'demo:2' },
    { sensorId: 'test-b', sessionId, sourceIp: '192.0.2.20', eventType: 'cowrie.login.failed', occurredAt: new Date(now - 48 * 3600 * 1000), details: {}, sourceRecordId: 'demo:1' },
    { sensorId: 'test-b', eventType: 'cowrie.unknown', occurredAt: new Date(now - 500), details: {}, sourceRecordId: 'demo:2' },
  ] });
  const incident = await database.incident.create({
    data: {
      ruleId: 'R002', type: 'LOGIN_AFTER_FAILURES', severity: 'HIGH', sensorId: one.sensorId,
      sourceIp: one.sourceIp, sessionId, firstSeenAt: one.occurredAt, lastSeenAt: one.occurredAt,
      eventCount: 1, description: 'Synthetic test incident', detectionKey: 'test:1',
      evidence: { create: { event: { connect: { id: one.id } } } },
    },
  });

  const overview = await get('/dashboard');
  assert.deepEqual(overview.totals, { events: 4, uniqueIps: 2, incidents: 1, high: 1 });
  assert.equal(overview.activity.reduce((sum, bucket) => sum + bucket.count, 0), 3);
  assert.equal(overview.recent[0].id, incident.id);
  assert.deepEqual(overview.types, [{ type: 'LOGIN_AFTER_FAILURES', count: 1 }]);
  const seven = await get('/dashboard?range=7d');
  assert.equal(seven.activity.length, 7);
  assert.equal(seven.activity.reduce((sum, bucket) => sum + bucket.count, 0), 4);
  assert.equal((await request('/dashboard?range=bad')).status, 400);

  assert.deepEqual(await get('/events/types'), ['cowrie.login.failed', 'cowrie.login.success', 'cowrie.unknown']);
  const filters = new URLSearchParams({
    ip: one.sourceIp, type: one.eventType, from: one.occurredAt.toISOString(), to: one.occurredAt.toISOString(),
  });
  assert.deepEqual((await get('/events?' + filters)).items.map(({ id }) => id), [one.id]);
  assert.equal((await request('/events?ip=invalid')).status, 400);
  assert.equal((await request('/events?from=2026-02-30T12:00:00Z')).status, 400);
  assert.equal((await get('/incidents?severity=HIGH&rule=R002')).items.length, 1);
  assert.equal((await get('/incidents?severity=MEDIUM&rule=R002')).items.length, 0);
  assert.equal((await request('/incidents?rule=bad')).status, 400);
  assert.equal((await get('/incidents/' + incident.id)).events[0].id, one.id);

  const sessions = await get('/sessions?limit=1');
  assert.equal(sessions.items[0].eventCount, 2);
  assert(sessions.hasNext);
  assert.equal((await get('/sessions?limit=1&page=2')).items[0].sensorId, 'test-b');
  const timeline = await get('/sessions/test-a/' + sessionId + '?limit=1');
  assert.equal(timeline.session.eventCount, 2);
  assert.equal(timeline.items[0].id, one.id);
  assert(timeline.hasNext);
  assert.equal((await request('/sessions/test-z/' + sessionId)).status, 404);
});
