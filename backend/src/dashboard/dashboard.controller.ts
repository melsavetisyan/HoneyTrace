import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
import { IncidentType, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';

const HOUR = 60 * 60 * 1000;

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async overview(@Query('range') range: unknown = '24h') {
    if (range !== '24h' && range !== '7d') throw new BadRequestException('Use range 24h or 7d.');

    const now = new Date();
    const span = range === '24h' ? HOUR : 24 * HOUR;
    const bucketCount = range === '24h' ? 24 : 7;
    const start = new Date(Math.floor(now.getTime() / span) * span - (bucketCount - 1) * span);
    const step = range === '24h' ? 'hour' : 'day';
    const [totals, incidents, high, activity, types, recent] = await this.prisma.$transaction([
      this.prisma.$queryRaw<{ events: bigint; uniqueIps: bigint }[]>`
        SELECT COUNT(*) AS events, COUNT(DISTINCT "sourceIp") AS "uniqueIps" FROM "Event"
      `,
      this.prisma.incident.count(),
      this.prisma.incident.count({ where: { severity: 'HIGH' } }),
      this.prisma.$queryRaw<{ start: Date; count: bigint }[]>`
        SELECT date_trunc(${step}, "occurredAt", 'UTC') AS start, COUNT(*) AS count
        FROM "Event"
        WHERE "occurredAt" >= ${start} AND "occurredAt" <= ${now}
        GROUP BY 1
      `,
      this.prisma.$queryRaw<{ type: IncidentType; count: bigint }[]>`
        SELECT "type", COUNT(*) AS count FROM "Incident" GROUP BY "type" ORDER BY "type"
      `,
      this.prisma.incident.findMany({
        orderBy: [{ lastSeenAt: 'desc' }, { id: 'desc' }],
        take: 5,
        select: { id: true, ruleId: true, type: true, severity: true, sensorId: true, sourceIp: true, lastSeenAt: true },
      }),
    ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });

    const counts = new Map(activity.map((bucket) => [bucket.start.getTime(), Number(bucket.count)]));
    return {
      totals: { events: Number(totals[0].events), uniqueIps: Number(totals[0].uniqueIps), incidents, high },
      activity: Array.from({ length: bucketCount }, (_, i) => {
        const time = start.getTime() + i * span;
        return { start: new Date(time), count: counts.get(time) ?? 0 };
      }),
      types: types.map(({ type, count }) => ({ type, count: Number(count) })),
      recent,
    };
  }
}
