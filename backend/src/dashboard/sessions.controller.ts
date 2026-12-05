import { BadRequestException, Controller, DefaultValuePipe, Get, NotFoundException, Param, ParseIntPipe, Query } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';

interface SessionRow {
  sensorId: string;
  sessionId: string;
  sourceIp: string | null;
  startedAt: Date;
  lastSeenAt: Date;
  eventCount: bigint;
}

function offsetFor(page: number, limit: number) {
  if (page < 1 || page > 10000 || limit < 1 || limit > 100) {
    throw new BadRequestException('Use page between 1 and 10000 and limit between 1 and 100.');
  }
  return (page - 1) * limit;
}

@Controller('sessions')
export class SessionsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(25), ParseIntPipe) limit: number,
  ) {
    const offset = offsetFor(page, limit);
    const sessions = await this.prisma.$queryRaw<SessionRow[]>`
      SELECT "sensorId", "sessionId", MIN("sourceIp") AS "sourceIp",
        MIN("occurredAt") AS "startedAt", MAX("occurredAt") AS "lastSeenAt", COUNT(*) AS "eventCount"
      FROM "Event"
      WHERE "sessionId" IS NOT NULL
      GROUP BY "sensorId", "sessionId"
      ORDER BY "lastSeenAt" DESC, "sensorId" ASC, "sessionId" ASC
      LIMIT ${limit + 1} OFFSET ${offset}
    `;
    return {
      items: sessions.slice(0, limit).map((row) => ({ ...row, eventCount: Number(row.eventCount) })),
      page, limit, hasNext: sessions.length > limit,
    };
  }

  @Get(':sensorId/:sessionId')
  async detail(
    @Param('sensorId') sensorId: string,
    @Param('sessionId') sessionId: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(25), ParseIntPipe) limit: number,
  ) {
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(sensorId) || !/^[a-f0-9]{12}$/.test(sessionId)) {
      throw new BadRequestException('Invalid sensor or session identifier.');
    }

    const skip = offsetFor(page, limit);
    const where = { sensorId, sessionId };
    const [summary, events] = await this.prisma.$transaction([
      this.prisma.event.aggregate({ where, _count: { _all: true }, _min: { occurredAt: true, sourceIp: true }, _max: { occurredAt: true } }),
      this.prisma.event.findMany({
        where, orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }], skip, take: limit + 1,
      }),
    ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    if (!summary._count._all) throw new NotFoundException('Session not found.');
    return {
      session: {
        sensorId, sessionId, eventCount: summary._count._all, sourceIp: summary._min.sourceIp,
        startedAt: summary._min.occurredAt, lastSeenAt: summary._max.occurredAt,
      },
      items: events.slice(0, limit), page, limit, hasNext: events.length > limit,
    };
  }
}
