import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import type { CowrieStore } from './cowrie-collector';

@Injectable()
export class EventsStore implements CowrieStore {
  constructor(private readonly prisma: PrismaService) {}

  async readPosition(sensorId: string, fileId: string): Promise<bigint> {
    const checkpoint = await this.prisma.cowrieCheckpoint.findUnique({
      where: { sensorId_fileId: { sensorId, fileId } },
      select: { position: true },
    });
    return checkpoint?.position ?? 0n;
  }

  async commit(sensorId: string, fileId: string, start: bigint, end: bigint, events: Prisma.EventCreateManyInput[]) {
    await this.prisma.$transaction(async (tx) => {
      await tx.cowrieCheckpoint.createMany({ data: [{ sensorId, fileId }], skipDuplicates: true });
      const checkpoint = await tx.cowrieCheckpoint.updateMany({
        where: { sensorId, fileId, position: start },
        data: { position: end },
      });
      if (checkpoint.count && events.length) {
        await tx.event.createMany({ data: events, skipDuplicates: true });
      }
    });
  }
}
