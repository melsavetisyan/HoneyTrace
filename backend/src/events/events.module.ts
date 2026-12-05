import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma.module';
import { EventsCollector } from './events.collector';
import { EventsController } from './events.controller';
import { EventsStore } from './events.store';

@Module({
  imports: [PrismaModule],
  controllers: [EventsController],
  providers: [EventsCollector, EventsStore],
})
export class EventsModule {}
