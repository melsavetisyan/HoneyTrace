import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma.module';
import { DetectionService } from './detection.service';
import { DetectionWorker } from './detection.worker';
import { IncidentsController } from './incidents.controller';

@Module({
  imports: [PrismaModule],
  controllers: [IncidentsController],
  providers: [DetectionService, DetectionWorker],
})
export class DetectionModule {}
