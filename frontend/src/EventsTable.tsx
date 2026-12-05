import { useState, type FormEvent } from 'react';
import { FeedPagination } from './FeedPagination';
import { Icon } from './Icon';
import { PanelState } from './PanelState';
import { usePaginatedFeed } from './usePaginatedFeed';
import { usePolling } from './usePolling';
import { dateTime, eventName, sessionPath, type EventRow } from './dashboard';

export function EventsTable() {
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [validation, setValidation] = useState('');
  const { data: types } = usePolling<string[]>('/api/events/types');
  const { page, setPage, current, error, loading, retry } = usePaginatedFeed<EventRow>('/api/events', filters);

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const from = String(fields.get('from') ?? '');
    const to = String(fields.get('to') ?? '');
    if (from && to && new Date(from) > new Date(to)) {
      setValidation('Start time must precede end time.');
      return;
    }
    const ip = String(fields.get('ip') ?? '').trim();
    const type = String(fields.get('type') ?? '');
    setValidation('');
    setPage(1);
    setFilters({
      ...(from ? { from: new Date(from).toISOString() } : {}),
      ...(to ? { to: new Date(to).toISOString() } : {}),
      ...(ip ? { ip } : {}),
      ...(type ? { type } : {}),
    });
  }

  return <>
    <div className="page-heading"><h1>Events</h1><p>Explore normalized activity recorded by Cowrie.</p></div>
    <form className="panel filters" onSubmit={apply} onReset={() => { setPage(1); setFilters({}); setValidation(''); }}>
      <label>From (local time)<input name="from" type="datetime-local" /></label>
      <label>To (local time)<input name="to" type="datetime-local" /></label>
      <label>Source IP<input name="ip" type="text" placeholder="All source IPs" autoComplete="off" /></label>
      <label>Event type<select name="type"><option value="">All event types</option>{types?.map((type) => <option key={type} value={type}>{eventName(type)}</option>)}</select></label>
      <div className="filter-actions"><button className="primary" type="submit"><Icon name="filter" size={16} /> Apply</button><button type="reset">Reset</button></div>
      {validation && <PanelState error={validation} />}
    </form>
    <section className="panel table-panel" aria-labelledby="events-title">
      <div className="panel-heading"><h2 id="events-title">Event log</h2></div>
      <PanelState error={error} loading={loading} retry={retry} empty={current?.items.length === 0 ? 'No events match these filters.' : undefined} />
      {!!current?.items.length && (
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Event log">
          <table>
            <thead><tr><th>Timestamp (UTC)</th><th>Event type</th><th>Source IP</th><th>Protocol / port</th><th>Session</th></tr></thead>
            <tbody>{current.items.map((event) => <tr key={event.id}>
              <td className="muted"><time dateTime={event.occurredAt}>{dateTime.format(new Date(event.occurredAt))}</time></td>
              <td><strong className="event-name">{eventName(event.eventType)}</strong><code className="cell-secondary">{event.eventType}</code></td>
              <td><code>{event.sourceIp ?? '—'}</code></td>
              <td className="muted">{event.protocol?.toUpperCase() ?? '—'}{event.destinationPort != null && ` · ${event.destinationPort}`}</td>
              <td>{event.sessionId ? <a className="text-link" href={`#${sessionPath({ sensorId: event.sensorId, sessionId: event.sessionId }).slice(1)}`}><code>{event.sessionId}</code></a> : '—'}</td>
            </tr>)}</tbody>
          </table>
        </div>
      )}
      {(page > 1 || current?.hasNext) && <FeedPagination label="Event pages" page={page} hasNext={current?.hasNext} onPage={setPage} />}
    </section>
  </>;
}
