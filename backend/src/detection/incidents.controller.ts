import { BadRequestException, Controller, DefaultValuePipe, Get, NotFoundException, Param, ParseIntPipe, ParseUUIDPipe, Query } from '@nestjs/common';
import { PrismaService } from '../prisma.service';

const incidentFields = {
  id: true,
  ruleId: true,
  type: true,
  severity: true,
  sensorId: true,
  sourceIp: true,
  sessionId: true,
  firstSeenAt: true,
  lastSeenAt: true,
  eventCount: true,
  description: true,
  createdAt: true,
  updatedAt: true,
} as const;

@Controller('incidents')
export class IncidentsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(25), ParseIntPipe) limit: number,
    @Query('severity') severity: unknown,
    @Query('rule') rule: unknown,
  ) {
    if (page < 1 || page > 10000 || limit < 1 || limit > 100) {
      throw new BadRequestException('Use page between 1 and 10000 and limit between 1 and 100.');
    }
    if (severity !== undefined && severity !== 'HIGH' && severity !== 'MEDIUM') {
      throw new BadRequestException('Invalid incident severity.');
    }
    if (rule !== undefined && rule !== 'R001' && rule !== 'R002' && rule !== 'R003') {
      throw new BadRequestException('Invalid rule.');
    }
    const items = await this.prisma.incident.findMany({
      where: { severity, ruleId: rule },
      select: incidentFields,
      orderBy: [{ lastSeenAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * limit,
      take: limit + 1,
    });
    return { items: items.slice(0, limit), page, limit, hasNext: items.length > limit };
  }

  @Get(':id')
  async get(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    const incident = await this.prisma.incident.findUnique({
      where: { id },
      select: {
        ...incidentFields,
        evidence: {
          orderBy: [{ event: { occurredAt: 'asc' } }, { eventId: 'asc' }],
          select: { event: true },
        },
      },
    });
    if (!incident) throw new NotFoundException('Incident not found.');
    const { evidence, ...details } = incident;
    return { ...details, events: evidence.map(({ event }) => event) };
  }
}
