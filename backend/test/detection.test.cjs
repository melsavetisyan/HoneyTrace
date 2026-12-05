const assert = require('node:assert/strict');
const test = require('node:test');
const { detectIncidents } = require('../dist/detection/rules');

const failed = 'cowrie.login.failed';
const success = 'cowrie.login.success';
const command = 'cowrie.command.input';

function event(id, ms, eventType = failed, context = {}) {
  return {
    id, eventType, occurredAt: new Date(ms), sensorId: 'lab-a',
    sourceIp: '192.0.2.10', protocol: 'ssh', sessionId: '123456789abc', ...context,
  };
}

function failures(times, context) {
  return times.map((time, index) => event(`f${index}`, time, failed, context));
}

test('R001 uses an inclusive 60-second window and merges overlapping bursts', () => {
  const burst = failures([0, 10000, 20000, 30000, 60000, 70000]);
  const [incident] = detectIncidents(burst);
  assert.equal(incident.ruleId, 'R001');
  assert.equal(incident.severity, 'MEDIUM');
  assert.equal(incident.sessionId, null);
  assert.deepEqual(incident.eventIds, burst.map(({ id }) => id));
  assert.equal(detectIncidents(burst).length, 1);

  const otherBurst = [200000,210000,220000,230000,240000].map((time, i) => event(`other-${i}`, time));
  assert.equal(detectIncidents([...burst, ...otherBurst]).length, 2);
});

test('R001 rejects four failures, an out-of-window fifth, and mixed sources, sensors or protocols', () => {
  const four = failures([0, 1000, 2000, 3000]);
  assert.deepEqual(detectIncidents(four), []);
  assert.deepEqual(detectIncidents([...four, event('too-late', 60001)]), []);

  for (const context of [{ sourceIp: '192.0.2.11' }, { sensorId: 'lab-b' }, { protocol: 'telnet' }, { sourceIp: null }]) {
    assert.deepEqual(detectIncidents([...four, event('different', 4000, failed, context)]), []);
  }
  assert.equal(detectIncidents([...four, event('new-session', 4000, failed, { sessionId: 'abcdef123456' })]).length, 1);
  assert.deepEqual(detectIncidents(failures([0, 1, 2, 3, 4], { protocol: 'telnet' })), []);
});

test('R002 requires a success after three failures in the same context, including the five-minute boundary', () => {
  const three = failures([0, 1000, 2000]);
  const login = event('login', 300000, success);
  const [incident] = detectIncidents([...three, login]);
  assert.equal(incident.ruleId, 'R002');
  assert.equal(incident.severity, 'HIGH');
  assert.equal(incident.sessionId, login.sessionId);
  assert.deepEqual(incident.eventIds, ['f0', 'f1', 'f2', 'login']);
  assert.deepEqual(detectIncidents([...three.slice(1), login]), []);
  assert.deepEqual(detectIncidents([...three, { ...login, occurredAt: new Date(300001) }]), []);

  for (const context of [
    { protocol: 'telnet' }, { sourceIp: '192.0.2.11' }, { sensorId: 'lab-b' },
    { sessionId: 'abcdef123456' }, { sessionId: null },
  ]) {
    assert.deepEqual(detectIncidents([...three, { ...login, ...context }]), []);
  }
  assert.equal(detectIncidents([...three, login, event('second-login', 300001, success)]).length, 1);
  assert.deepEqual(detectIncidents([...three, event('same-time', 2000, success)]), []);
});

test('R003 requires a strictly earlier success in the same sensor and session', () => {
  const login = event('login', 3000, success);
  const before = event('before', 2999, command);
  const simultaneous = event('simultaneous', 3000, command);
  const isolated = [
    event('another-sensor', 4000, command, { sensorId: 'lab-b' }),
    event('another-session', 4000, command, { sessionId: 'abcdef123456' }),
    event('no-session', 4000, command, { sessionId: null }),
  ];
  assert.deepEqual(detectIncidents([login, before, simultaneous, ...isolated]), []);
  const [incident] = detectIncidents([
    login, before, simultaneous, ...isolated, event('input1', 4000, command), event('input2', 5000, command),
  ]);
  assert.equal(incident.ruleId, 'R003');
  assert.equal(incident.severity, 'MEDIUM');
  assert.deepEqual(incident.eventIds, ['login', 'input1', 'input2']);
});

test('late events and different input order yield the same incident keys and evidence', () => {
  const four = failures([0, 1000, 3000, 4000]);
  const late = event('late', 2000);
  const login = event('login', 5000, success);
  const input = event('input', 6000, command);
  const ordered = [...four, late, login, input];
  assert.deepEqual(new Set(detectIncidents(ordered).map(({ ruleId }) => ruleId)), new Set(['R001', 'R002', 'R003']));
  assert.deepEqual(detectIncidents(ordered), detectIncidents([...ordered].reverse()));
});
