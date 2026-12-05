import { FeedPagination } from './FeedPagination';
import { usePaginatedFeed } from './usePaginatedFeed';

interface IncidentRow {
  id: string;
  lastSeenAt: string;
  ruleId: string;
  description: string;
  sensorId: string;
  sourceIp: string;
  severity: 'MEDIUM' | 'HIGH';
  eventCount: number;
}

const severityLabels = { MEDIUM: 'Средний', HIGH: 'Высокий' };
const formatDate = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'medium' });

export function IncidentsTable() {
  const { page, setPage, current, error } = usePaginatedFeed<IncidentRow>('/api/incidents');

  return (
    <section aria-labelledby="incidents-title">
      <h2 id="incidents-title">Инциденты</h2>
      {error && <p role="alert">Не удалось обновить инциденты. Проверка повторится автоматически.</p>}
      {!current && !error && <p role="status">Загружаем инциденты…</p>}
      {current?.items.length === 0 && <p>На этой странице пока нет инцидентов.</p>}
      {!!current?.items.length && (
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Обнаруженные инциденты">
          <table>
            <thead>
              <tr>
                <th scope="col">Последнее событие</th>
                <th scope="col">Правило</th>
                <th scope="col">Уровень</th>
                <th scope="col">Сенсор</th>
                <th scope="col">IP источника</th>
                <th scope="col">Событий</th>
                <th scope="col">Описание</th>
              </tr>
            </thead>
            <tbody>
              {current.items.map((incident) => (
                <tr key={incident.id}>
                  <td><time dateTime={incident.lastSeenAt}>{formatDate.format(new Date(incident.lastSeenAt))}</time></td>
                  <td><code>{incident.ruleId}</code></td>
                  <td>{severityLabels[incident.severity]}</td>
                  <td>{incident.sensorId}</td>
                  <td>{incident.sourceIp}</td>
                  <td>{incident.eventCount}</td>
                  <td className="incident-description">{incident.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <FeedPagination label="Страницы инцидентов" page={page} hasNext={current?.hasNext} onPage={setPage} />
    </section>
  );
}
