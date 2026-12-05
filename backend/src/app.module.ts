import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';
import { EventsModule } from './events/events.module';
import { DetectionModule } from './detection/detection.module';
import { PrismaModule } from './prisma.module';

@Module({
  imports: [PrismaModule, EventsModule, DetectionModule],
  controllers: [HealthController],
})
export class AppModule {}
