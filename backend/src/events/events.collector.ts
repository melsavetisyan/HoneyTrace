import { Injectable, Logger, OnApplicationBootstrap, BeforeApplicationShutdown } from '@nestjs/common';
import { importCowrieLogs } from './cowrie-collector';
import { EventsStore } from './events.store';

@Injectable()
export class EventsCollector implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly logger = new Logger(EventsCollector.name);
  private stopped = false;
  private timer?: NodeJS.Timeout;
  private pending?: Promise<void>;

  constructor(private readonly store: EventsStore) {}

  onApplicationBootstrap() {
    const directory = process.env.COWRIE_LOG_DIR;
    if (!directory) return;
    const sensorId = process.env.COWRIE_SENSOR_ID ?? 'cowrie-local';
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(sensorId)) throw new Error('COWRIE_SENSOR_ID must contain 1–64 letters, digits, underscores or hyphens.');

    const poll = () => {
      this.pending = importCowrieLogs(directory, sensorId, this.store)
        .catch(() => this.logger.warn('Cowrie log import failed. Retrying on the next poll.'))
        .finally(() => {
          if (!this.stopped) this.timer = setTimeout(poll, 5000);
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
