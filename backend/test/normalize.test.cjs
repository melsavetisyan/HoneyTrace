const assert = require('node:assert/strict');
const test = require('node:test');
const { normalizeCowrieRecord } = require('../dist/events/normalize');

const time = '2026-12-05T01:02:03.123456Z';
const normalize = (record) => normalizeCowrieRecord(JSON.stringify({
  eventid: 'cowrie.login.success', timestamp: time, ...record,
}), 'local-test', '123-456:0');

test('projects only safe typed fields, including for successful logins', () => {
  assert.deepEqual(normalize({
    message: 'never stored', password: 'synthetic-secret', username: 'untrusted',
    apiKey: 'another synthetic secret', input: '<script>throw 1</script>',
    details: { password: 'hidden' }, sensor: 'reported-by-source',
    src_ip: '192.0.2.12', src_port: 50000, dst_port: 2222,
    protocol: 'ssh', session: 'F123ABC456DE', late: true,
  }), {
    sensorId: 'local-test', sourceRecordId: '123-456:0',
    eventType: 'cowrie.login.success', sessionId: 'f123abc456de',
    sourceIp: '192.0.2.12', sourcePort: 50000, destinationPort: 2222,
    protocol: 'ssh', occurredAt: new Date('2026-12-05T01:02:03.123Z'),
    details: { late: true },
  });
});

test('normalizes unknown types without persisting the untrusted label', () => {
  const event = normalize({
    eventid: '<img onerror="evil()">', session: '<bad>', protocol: 'ftp',
    src_ip: 'fe80::1%synthetic-secret', src_port: '22', dst_port: 65536,
    duration: 40, late: 'yes',
  });
  assert.equal(event.eventType, 'cowrie.unknown');
  for (const field of ['sessionId', 'sourceIp', 'sourcePort', 'destinationPort', 'protocol']) {
    assert.equal(event[field], null);
  }
  assert.deepEqual(event.details, {});
});

test('allows a numeric session duration but rejects invalid mandatory fields', () => {
  assert.deepEqual(normalize({ eventid: 'cowrie.session.closed', duration: 4.75 }).details, { duration: 4.75 });
  assert.equal(normalize({ eventid: '' }), null);
  assert.equal(normalize({ timestamp: '2026-02-30T12:00:00Z' }), null);
  assert.equal(normalize({ timestamp: 12345 }), null);
  assert.equal(normalizeCowrieRecord('{broken', 'local-test', 'x'), null);
  assert.equal(normalizeCowrieRecord('[]', 'local-test', 'x'), null);
});
