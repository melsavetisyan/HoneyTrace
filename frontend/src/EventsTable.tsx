import { useEffect, useState } from 'react';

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

interface EventPage {
  items: EventRow[];
  page: number;
  hasNext: boolean;
}

const formatDate = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'medium' });

export function EventsTable() {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<EventPage>();
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function refresh() {
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]);
        const response = await fetch(`/api/events?page=${page}&limit=25`, { signal, cache: 'no-store' });
        if (!response.ok) throw new Error('Events request failed');
        const data: EventPage = await response.json();
        if (!controller.signal.aborted) {
          setResult(data);
          setError(false);
        }
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, 5000);
      }
    }

    setError(false);
    void refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [page]);

  const current = result?.page === page ? result : undefined;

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
      <nav className="pagination" aria-label="Страницы событий">
        <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>Назад</button>
        <span>Страница {page}</span>
        <button type="button" disabled={!current?.hasNext || page === 10000} onClick={() => setPage(page + 1)}>Далее</button>
      </nav>
    </section>
  );
}
