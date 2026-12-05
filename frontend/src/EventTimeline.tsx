import { dateTime, eventName, type EventRow } from './dashboard';

export function EventTimeline({ events }: { events: EventRow[] }) {
  return <ol className="timeline">
    {events.map((event) => <li key={event.id}>
      <span className="timeline-dot" />
      <div><strong>{eventName(event.eventType)}</strong><code>{event.eventType}</code></div>
      <time dateTime={event.occurredAt}>{dateTime.format(new Date(event.occurredAt))}</time>
    </li>)}
  </ol>;
}
