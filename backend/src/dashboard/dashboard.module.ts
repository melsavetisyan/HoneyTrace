import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma.module';
import { DashboardController } from './dashboard.controller';
import { SessionsController } from './sessions.controller';

@Module({
  imports: [PrismaModule],
  controllers: [DashboardController, SessionsController],
})
export class DashboardModule {}
