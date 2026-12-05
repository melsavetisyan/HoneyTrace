import { PrismaService } from '../prisma.service';
import { DetectionService } from './detection.service';

async function replay() {
  const prisma = new PrismaService();
  try {
    await new DetectionService(prisma).process(true);
    console.log('Incident analysis replay completed.');
  } catch {
    console.error('Incident analysis replay failed. Check the database connection and active migrations.');
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

void replay();
