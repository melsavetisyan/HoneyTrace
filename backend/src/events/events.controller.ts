import { BadRequestException, Controller, DefaultValuePipe, Get, NotFoundException, Param, ParseIntPipe, ParseUUIDPipe, Query } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { isIP } from 'node:net';

function dateFilter(value: unknown, label: string): Date | undefined {
  if (value === undefined) return undefined;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value)) {
    const date = new Date(value);
    if (Number.isFinite(+date) && date.toISOString().slice(0, 19) === value.slice(0, 19)) return date;
  }
  throw new BadRequestException(`Use an ISO UTC timestamp for ${label}.`);
}

@Controller('events')
export class EventsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(25), ParseIntPipe) limit: number,
    @Query('from') from: unknown,
    @Query('to') to: unknown,
    @Query('ip') ip: unknown,
    @Query('type') type: unknown,
  ) {
    if (page < 1 || page > 10000 || limit < 1 || limit > 100) {
      throw new BadRequestException('Use page between 1 and 10000 and limit between 1 and 100.');
    }

    const start = dateFilter(from, 'from');
    const end = dateFilter(to, 'to');
    if (start && end && start > end) throw new BadRequestException('From must precede to.');
    if (ip !== undefined && (typeof ip !== 'string' || ip.includes('%') || !isIP(ip))) {
      throw new BadRequestException('Invalid source IP.');
    }
    if (type !== undefined && (typeof type !== 'string' || !/^cowrie\.[a-z0-9._-]{1,57}$/.test(type))) {
      throw new BadRequestException('Invalid event type.');
    }
    const events = await this.prisma.event.findMany({
      where: { sourceIp: ip, eventType: type, occurredAt: { gte: start, lte: end } },
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * limit,
      take: limit + 1,
    });
    return { items: events.slice(0, limit), page, limit, hasNext: events.length > limit };
  }

  @Get('types')
  async types() {
    const rows = await this.prisma.event.groupBy({ by: ['eventType'], orderBy: { eventType: 'asc' } });
    return rows.map(({ eventType }) => eventType);
  }

  @Get(':id')
  async get(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    const event = await this.prisma.event.findUnique({ where: { id } });
    if (!event) throw new NotFoundException('Event not found.');
    return event;
  }
}
