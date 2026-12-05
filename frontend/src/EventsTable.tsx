import { FeedPagination } from './FeedPagination';
import { usePaginatedFeed } from './usePaginatedFeed';

interface EventRow {
  id: string;
  occurredAt: string;
  eventType: string;
  sourceIp: string | null;
  sourcePort: number | null;
  destinationPort: number | null;
  protocol: string | null;
  sessionId: string | null;
}

const formatDate = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'medium' });

export function EventsTable() {
  const { page, setPage, current, error } = usePaginatedFeed<EventRow>('/api/events');

  return (
    <section aria-labelledby="events-title">
      <h2 id="events-title">События Cowrie</h2>
      {error && <p role="alert">Не удалось обновить события. Проверка повторится автоматически.</p>}
      {!current && !error && <p role="status">Загружаем события…</p>}
      {current?.items.length === 0 && <p>На этой странице пока нет событий.</p>}
      {!!current?.items.length && (
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Журнал событий">
          <table>
            <thead>
              <tr>
                <th scope="col">Время</th>
                <th scope="col">Событие</th>
                <th scope="col">Источник</th>
                <th scope="col">Порт назначения</th>
                <th scope="col">Протокол</th>
                <th scope="col">Сеанс</th>
              </tr>
            </thead>
            <tbody>
              {current.items.map((event) => (
                <tr key={event.id}>
                  <td><time dateTime={event.occurredAt}>{formatDate.format(new Date(event.occurredAt))}</time></td>
                  <td><code>{event.eventType}</code></td>
                  <td>{event.sourceIp ?? '—'}{event.sourcePort != null && <> · {event.sourcePort}</>}</td>
                  <td>{event.destinationPort ?? '—'}</td>
                  <td>{event.protocol ?? '—'}</td>
                  <td><code>{event.sessionId ?? '—'}</code></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <FeedPagination label="Страницы событий" page={page} hasNext={current?.hasNext} onPage={setPage} />
    </section>
  );
}
