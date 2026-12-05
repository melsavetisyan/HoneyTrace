import { BeforeApplicationShutdown, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { DetectionService } from './detection.service';

const POLL_INTERVAL_MS = 5_000;

@Injectable()
export class DetectionWorker implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly logger = new Logger(DetectionWorker.name);
  private stopped = false;
  private timer?: NodeJS.Timeout;
  private pending?: Promise<void>;

  constructor(private readonly detection: DetectionService) {}

  onApplicationBootstrap() {
    const poll = () => {
      this.pending = this.detection.process()
        .catch(() => this.logger.warn('Incident detection failed. Retrying on the next poll.'))
        .finally(() => {
          if (!this.stopped) this.timer = setTimeout(poll, POLL_INTERVAL_MS);
        });
    };
    poll();
  }

  async beforeApplicationShutdown() {
    this.stopped = true;
    clearTimeout(this.timer);
    await this.pending;
  }
}
