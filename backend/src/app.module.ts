import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';
import { EventsModule } from './events/events.module';
import { DetectionModule } from './detection/detection.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { PrismaModule } from './prisma.module';

@Module({
  imports: [PrismaModule, EventsModule, DetectionModule, DashboardModule],
  controllers: [HealthController],
})
export class AppModule {}
