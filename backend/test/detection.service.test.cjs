const assert = require('node:assert/strict');
const test = require('node:test');
const { Prisma } = require('@prisma/client');
const { DetectionService } = require('../dist/detection/detection.service');

function prismaError(code) {
  return new Prisma.PrismaClientKnownRequestError('Synthetic database error', { code, clientVersion: 'test' });
}

function fixture(errors) {
  let attempts = 0;
  let reads = 0;
  const service = new DetectionService({
    event: { groupBy: async () => [{ sensorId: 'test-sensor', _count: { _all: 1 } }] },
    detectionCheckpoint: { findMany: async () => [] },
    $transaction: async (callback, options) => {
      assert.equal(options.isolationLevel, Prisma.TransactionIsolationLevel.Serializable);
      const attempt = attempts++;
      await callback({
        event: { findMany: async () => { reads++; return []; } },
        incident: { findMany: async () => [] },
        detectionCheckpoint: { upsert: async () => {} },
      });
      if (errors[attempt]) throw errors[attempt];
    },
  });
  return { service, counts: () => ({ attempts, reads }) };
}

test('P2034 retries the full Serializable transaction with fresh reads', async () => {
  const { service, counts } = fixture([prismaError('P2034'), prismaError('P2034')]);
  await service.process();
  assert.deepEqual(counts(), { attempts: 3, reads: 3 });
});

test('the third P2034 is propagated without a fourth attempt', async () => {
  const lastError = prismaError('P2034');
  const { service, counts } = fixture([prismaError('P2034'), prismaError('P2034'), lastError]);
  await assert.rejects(service.process(), (error) => error === lastError);
  assert.deepEqual(counts(), { attempts: 3, reads: 3 });
});

test('other Prisma errors are propagated without retry', async () => {
  const error = prismaError('P2002');
  const { service, counts } = fixture([error]);
  await assert.rejects(service.process(), (actual) => actual === error);
  assert.deepEqual(counts(), { attempts: 1, reads: 1 });
});
