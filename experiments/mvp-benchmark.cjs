const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { mkdirSync, mkdtempSync, openSync, closeSync, rmSync } = require('node:fs');
const { resolve, join } = require('node:path');
const { createRequire } = require('node:module');
const { performance } = require('node:perf_hooks');

const root = resolve(__dirname, '..');
const backend = join(root, 'backend');
const requireBackend = createRequire(join(backend, 'package.json'));
const { PrismaClient } = requireBackend('@prisma/client');
const { Module } = requireBackend('@nestjs/common');
const { NestFactory } = requireBackend('@nestjs/core');
const { importCowrieLogs } = require('../backend/dist/events/cowrie-collector');
const { EventsStore } = require('../backend/dist/events/events.store');
const { EventsController } = require('../backend/dist/events/events.controller');
const { DetectionService } = require('../backend/dist/detection/detection.service');
const { IncidentsController } = require('../backend/dist/detection/incidents.controller');
const { DashboardModule } = require('../backend/dist/dashboard/dashboard.module');
const { HealthController } = require('../backend/dist/health.controller');
const { PrismaModule } = require('../backend/dist/prisma.module');

class BenchmarkModule {}
Module({
  imports: [DashboardModule, PrismaModule],
  controllers: [HealthController, EventsController, IncidentsController],
})(BenchmarkModule);

const round = (value) => Number(value.toFixed(2));
const rss = () => process.memoryUsage.rss() / (1024 ** 2);
async function measure(operation) {
  let peak = rss();
  const sampler = setInterval(() => { peak = Math.max(peak, rss()); }, 10);
  const cpu = process.cpuUsage();
  const start = performance.now();
  try {
    await operation();
    const elapsed = performance.now() - start;
    const used = process.cpuUsage(cpu);
    const cpuMs = (used.user + used.system) / 1000;
    return {
      wallMs: round(elapsed), cpuMs: round(cpuMs),
      averageCpuPercentOfOneCore: round(100 * cpuMs / elapsed),
      sampledPeakRssMiB: round(Math.max(peak, rss())),
    };
  } finally {
    clearInterval(sampler);
  }
}

async function timings(url) {
  const samples = [];
  for (let i = 0; i < 23; i++) {
    const start = performance.now();
    const response = await fetch(url);
    assert.equal(response.status, 200, new URL(url).pathname);
    await response.json();
    if (i >= 3) samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  return { medianMs: round((samples[9] + samples[10]) / 2), p95Ms: round(samples[18]) };
}

async function main() {
  const count = Number(process.argv[2]);
  if (![1000, 10000].includes(count)) throw new Error('Run one size at a time: 1000 or 10000.');
  const schema = 'test_mvp_' + randomUUID().replaceAll('-', '');
  const url = new URL(process.env.DATABASE_URL);
  url.searchParams.set('schema', schema);
  process.env.DATABASE_URL = url.href;
  const db = new PrismaClient({ datasourceUrl: url.href });
  const cache = join(root, '.cache');
  mkdirSync(cache, { recursive: true });
  const directory = mkdtempSync(join(cache, 'mvp-bench-'));
  let app;
  try {
    execFileSync(process.execPath, ['./node_modules/prisma/build/index.js', 'migrate', 'deploy'], { cwd: backend });
    const fixture = openSync(join(directory, 'cowrie.json'), 'w', 0o600);
    try {
      execFileSync(process.execPath, [join(__dirname, 'mvp-fixture.cjs'), String(count)], { stdio: ['ignore', fixture, 'inherit'] });
    } finally {
      closeSync(fixture);
    }
    await db.$connect();
    const store = new EventsStore(db);
    const detection = new DetectionService(db);
    const sensor = 'mvp-benchmark';
    const baselineRssMiB = round(rss());
    const importer = await measure(async () => {
      // The collector reads up to 250 complete rows from each file per pass.
      const batchCount = Math.ceil(count / 250);
      for (let i = 0; i < batchCount; i++) await importCowrieLogs(directory, sensor, store);
    });
    assert.equal(await db.event.count(), count);
    const detector = await measure(() => detection.process());
    const incidents = await db.incident.count();
    assert.equal(incidents, count / 10 * 3);
    const links = await db.incidentEvent.count();
    const before = await db.incident.findMany({ orderBy: { id: 'asc' }, select: { id: true, updatedAt: true } });
    const reimport = await measure(() => importCowrieLogs(directory, sensor, store));
    const replay = await measure(() => detection.process(true));
    assert.deepEqual(await db.incident.findMany({ orderBy: { id: 'asc' }, select: { id: true, updatedAt: true } }), before);
    assert.equal(await db.event.count(), count);
    assert.equal(await db.incidentEvent.count(), links);
    const duplicateRows = await db.$queryRaw`
      SELECT COUNT(*)::integer AS count FROM (
        SELECT "sensorId", "sourceRecordId" FROM "Event" GROUP BY 1,2 HAVING COUNT(*)>1
        UNION ALL
        SELECT "sensorId", "detectionKey" FROM "Incident" GROUP BY 1,2 HAVING COUNT(*)>1
      ) duplicates
    `;
    assert.equal(duplicateRows[0].count, 0);

    app = await NestFactory.create(BenchmarkModule, { logger: false });
    app.setGlobalPrefix('api');
    await app.listen(0, '127.0.0.1');
    const base = (await app.getUrl()) + '/api';
    const endpoints = [
      '/health', '/dashboard?range=24h', '/events?limit=25', '/incidents?limit=25',
      '/incidents/' + before[0].id, '/sessions?limit=25', '/sessions/' + sensor + '/000000000001',
    ];
    const results = {};
    const rest = await measure(async () => {
      for (const endpoint of endpoints) results[endpoint.replace(before[0].id, ':id')] = await timings(base + endpoint);
    });
    const result = {
      events: count, incidents, links, duplicates: duplicateRows[0].count,
      replayPreservedIdsAndUpdatedAt: true, baselineRssMiB,
      importer, detector, reimport, replay, rest, endpoints: results,
    };
    console.log(JSON.stringify(result, null, 2));
  } finally {
    try {
      await app?.close();
      await db.$executeRawUnsafe('DROP SCHEMA IF EXISTS "' + schema + '" CASCADE');
    } finally {
      await db.$disconnect();
      rmSync(directory, { recursive: true, force: true });
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
