import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { EventsTable } from './EventsTable';
import { IncidentsTable } from './IncidentsTable';
import './style.css';

const statuses = {
  checking: { message: 'Проверяем подключение…', backend: 'Проверка', database: 'Проверка' },
  ok: { message: 'Система работает', backend: 'Доступен', database: 'Доступна' },
  degraded: { message: 'База данных недоступна', backend: 'Доступен', database: 'Недоступна' },
  unavailable: { message: 'Нет ответа от API', backend: 'Недоступен', database: 'Нет данных' },
} as const;

type Status = keyof typeof statuses;

async function checkHealth(signal: AbortSignal): Promise<Status> {
  const response = await fetch('/api/health', { signal, cache: 'no-store' });
  const result = await response.json();

  if (response.ok && result?.backend === 'up' && result.database === 'up') return 'ok';
  if (response.status === 503 && result?.backend === 'up' && result.database === 'down') return 'degraded';
  return 'unavailable';
}

function App() {
  const [status, setStatus] = useState<Status>('checking');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    checkHealth(AbortSignal.any([request.signal, AbortSignal.timeout(8000)]))
      .then((nextStatus) => {
        if (!request.signal.aborted) setStatus(nextStatus);
      })
      .catch(() => {
        if (!request.signal.aborted) setStatus('unavailable');
      });
    return () => request.abort();
  }, [attempt]);

  const current = statuses[status];

  return (
    <main>
      <h1>HoneyTrace</h1>
      <section aria-labelledby="health-title">
        <h2 id="health-title">Состояние системы</h2>
        <p role="status" data-state={status}>{current.message}</p>
        <dl>
          <div><dt>Backend</dt><dd>{current.backend}</dd></div>
          <div><dt>PostgreSQL</dt><dd>{current.database}</dd></div>
        </dl>
        <button
          type="button"
          disabled={status === 'checking'}
          onClick={() => {
            setStatus('checking');
            setAttempt((value) => value + 1);
          }}
        >
          Проверить снова
        </button>
      </section>
      <EventsTable />
      <IncidentsTable />
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode><App /></StrictMode>,
);
