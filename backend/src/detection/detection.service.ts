import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { setTimeout as delay } from 'node:timers/promises';
import { PrismaService } from '../prisma.service';
import { detectIncidents, detectionEventTypes } from './rules';

const MAX_TRANSACTION_ATTEMPTS = 3;
const RETRY_DELAY_MS = 50;

@Injectable()
export class DetectionService {
  constructor(private readonly prisma: PrismaService) {}

  async process(force = false): Promise<void> {
    const groups = await this.prisma.event.groupBy({
      by: ['sensorId'],
      where: { eventType: { in: detectionEventTypes } },
      _count: { _all: true },
    });
    const checkpoints = await this.prisma.detectionCheckpoint.findMany();
    const seen = new Map(checkpoints.map(({ sensorId, eventCount }) => [sensorId, eventCount]));
    const pending = new Map(groups.map(({ sensorId, _count }) => [sensorId, _count._all]));
    for (const sensorId of seen.keys()) {
      if (!pending.has(sensorId)) pending.set(sensorId, 0);
    }
    for (const [sensorId, count] of pending) {
      if (force || seen.get(sensorId) !== count) await this.processSensor(sensorId);
    }
  }

  private async processSensor(sensorId: string): Promise<void> {
    for (let attempt = 1; attempt <= MAX_TRANSACTION_ATTEMPTS; attempt++) {
      try {
        await this.reconcileSensor(sensorId);
        return;
      } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError) ||
            error.code !== 'P2034' || attempt >= MAX_TRANSACTION_ATTEMPTS) {
          throw error;
        }
        await delay(RETRY_DELAY_MS * attempt);
      }
    }
  }

  private async reconcileSensor(sensorId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const events = await tx.event.findMany({
        where: { sensorId, eventType: { in: detectionEventTypes } },
        select: { id: true, sensorId: true, sourceIp: true, protocol: true, sessionId: true, eventType: true, occurredAt: true },
      });
      const previous = await tx.incident.findMany({
        where: { sensorId },
        include: { evidence: { select: { eventId: true } } },
      });
      const current = new Map(previous.map((entry) => [entry.detectionKey, entry]));

      for (const { eventIds, ...data } of detectIncidents(events)) {
        const existing = current.get(data.detectionKey);
        current.delete(data.detectionKey);

        if (!existing) {
          await tx.incident.create({
            data: { ...data, evidence: { createMany: { data: eventIds.map((eventId) => ({ eventId })) } } },
          });
          continue;
        }

        const oldIds = new Set(existing.evidence.map(({ eventId }) => eventId));
        const newIds = new Set(eventIds);
        const added = eventIds.filter((id) => !oldIds.has(id));
        const removed = [...oldIds].filter((id) => !newIds.has(id));
        if (added.length || removed.length || existing.description !== data.description ||
            existing.type !== data.type || existing.severity !== data.severity ||
            existing.sourceIp !== data.sourceIp || existing.sessionId !== data.sessionId ||
            +existing.firstSeenAt !== +data.firstSeenAt || +existing.lastSeenAt !== +data.lastSeenAt ||
            existing.eventCount !== data.eventCount) {
          await tx.incident.update({
            where: { id: existing.id },
            data: {
              ...data,
              evidence: {
                ...(removed.length ? { deleteMany: { eventId: { in: removed } } } : {}),
                ...(added.length ? { createMany: { data: added.map((eventId) => ({ eventId })) } } : {}),
              },
            },
          });
        }
      }

      if (current.size) {
        await tx.incident.deleteMany({ where: { id: { in: [...current.values()].map(({ id }) => id) } } });
      }
      await tx.detectionCheckpoint.upsert({
        where: { sensorId },
        create: { sensorId, eventCount: events.length },
        update: { eventCount: events.length },
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30_000 });
  }
}
