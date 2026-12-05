const assert = require('node:assert/strict');
const { mkdtemp, appendFile, rename, rm, symlink, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const test = require('node:test');
const { importCowrieLogs } = require('../dist/events/cowrie-collector');

const event = JSON.stringify({
  eventid: 'cowrie.login.success', timestamp: '2026-12-05T01:02:03Z',
  message: 'много байт 🐝', password: 'synthetic-secret',
}) + '\n';

class MemoryStore {
  constructor(state = { positions: new Map(), events: new Map() }) {
    this.state = state;
  }
  async readPosition(sensorId, fileId) {
    return this.state.positions.get(`${sensorId}/${fileId}`) ?? 0n;
  }
  async commit(sensorId, fileId, start, end, events) {
    const key = `${sensorId}/${fileId}`;
    if ((this.state.positions.get(key) ?? 0n) !== start) return;
    for (const event of events) this.state.events.set(`${sensorId}/${event.sourceRecordId}`, event);
    this.state.positions.set(key, end);
  }
}

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), 'honeytrace-collector-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return { directory, active: join(directory, 'cowrie.json'), store: new MemoryStore() };
}

test('uses byte positions for identical records and resumes after restart', async (t) => {
  const { directory, active, store } = await fixture(t);
  await writeFile(active, event + event);
  await importCowrieLogs(directory, 'local', store);
  const records = [...store.state.events.values()];
  assert.equal(records.length, 2);
  assert.equal(records[0].eventType, records[1].eventType);
  assert.notEqual(records[0].sourceRecordId, records[1].sourceRecordId);
  assert.equal(Number(records[1].sourceRecordId.split(':')[1]), Buffer.byteLength(event));
  await importCowrieLogs(directory, 'local', new MemoryStore(store.state));
  assert.equal(store.state.events.size, 2);
});

test('resumes renamed logs and imports the replacement without skipping either', async (t) => {
  const { directory, active, store } = await fixture(t);
  await writeFile(active, event);
  await importCowrieLogs(directory, 'local', store);
  await appendFile(active, event);
  await rename(active, join(directory, 'cowrie.json.2026-12-05'));
  await writeFile(active, event + event);
  await importCowrieLogs(directory, 'local', store);
  await importCowrieLogs(directory, 'local', store);
  const ids = [...store.state.events.values()].map((item) => item.sourceRecordId);
  assert.equal(ids.length, 4);
  assert.equal(new Set(ids.map((id) => id.split(':')[0])).size, 2);
});

test('skips malformed and oversized lines, waits for a partial line and ignores symlinks', async (t) => {
  const { directory, active, store } = await fixture(t);
  await writeFile(join(directory, 'excluded.txt'), event);
  await symlink(join(directory, 'excluded.txt'), join(directory, 'cowrie.json.2026-12-04'));
  await writeFile(active, '{broken\n' + 'x'.repeat(70000) + '\n' + event + event.slice(0, -1));
  await importCowrieLogs(directory, 'local', store);
  assert.equal(store.state.events.size, 1);
  await appendFile(active, '\n');
  await importCowrieLogs(directory, 'local', store);
  assert.equal(store.state.events.size, 2);
});

test('imports remaining records after a batch boundary and retries a failed commit', async (t) => {
  const { directory, active, store } = await fixture(t);
  await writeFile(active, event.repeat(251));
  const commit = store.commit.bind(store);
  store.commit = async () => { throw new Error('synthetic failure'); };
  await assert.rejects(importCowrieLogs(directory, 'local', store), /synthetic failure/);
  store.commit = commit;
  await importCowrieLogs(directory, 'local', store);
  assert.equal(store.state.events.size, 250);
  await importCowrieLogs(directory, 'local', store);
  assert.equal(store.state.events.size, 251);
});
