import { EventTimeline } from './EventTimeline';
import { FeedPagination } from './FeedPagination';
import { Icon } from './Icon';
import { PanelState } from './PanelState';
import { usePaginatedFeed } from './usePaginatedFeed';
import { dateTime, number, sessionPath, type EventRow, type SessionRow } from './dashboard';

function SessionTimeline({ sensorId, sessionId }: { sensorId: string; sessionId: string }) {
  const { current, loading, error, retry, page, setPage } = usePaginatedFeed<EventRow, { session: SessionRow }>(
    `/api${sessionPath({ sensorId, sessionId })}`,
  );
  return <section className="panel detail-panel" aria-labelledby="timeline-title">
    <div className="panel-heading"><div><h2 id="timeline-title">Session timeline</h2><p><code>{sessionId}</code> · {sensorId}</p></div>
      <a className="row-link" href="#sessions" aria-label="Close session"><Icon name="close" size={17} /></a>
    </div>
    <PanelState loading={loading} error={error} retry={retry} />
    {current && <>
      <dl className="detail-grid">
        <div><dt>Source IP</dt><dd><code>{current.session.sourceIp ?? '—'}</code></dd></div>
        <div><dt>Events</dt><dd>{number.format(current.session.eventCount)}</dd></div>
        <div><dt>Started (UTC)</dt><dd>{dateTime.format(new Date(current.session.startedAt))}</dd></div>
        <div><dt>Last event (UTC)</dt><dd>{dateTime.format(new Date(current.session.lastSeenAt))}</dd></div>
      </dl>
      <PanelState empty={!current.items.length ? 'No events on this page.' : undefined} />
      <EventTimeline events={current.items} />
      {(page > 1 || current.hasNext) && <FeedPagination label="Timeline pages" page={page} hasNext={current.hasNext} onPage={setPage} />}
    </>}
  </section>;
}

export function Sessions({ selection }: { selection?: { sensorId: string; sessionId: string } }) {
  const { current, loading, error, retry, page, setPage } = usePaginatedFeed<SessionRow>('/api/sessions');
  return <>
    <div className="page-heading"><h1>Sessions</h1><p>Trace the sequence of events in each Cowrie session.</p></div>
    <div className="detail-layout">
      <section className="panel table-panel" aria-labelledby="sessions-title">
        <div className="panel-heading"><h2 id="sessions-title">Cowrie sessions</h2></div>
        <PanelState loading={loading} error={error} retry={retry} empty={current?.items.length === 0 ? 'No sessions found.' : undefined} />
        {!!current?.items.length && <div className="table-scroll" tabIndex={0} role="region" aria-label="Cowrie sessions">
          <table><thead><tr><th>Session</th><th>Source IP</th><th>Events</th><th>Last observed (UTC)</th></tr></thead><tbody>
            {current.items.map((row) => {
              const active = selection?.sensorId === row.sensorId && selection?.sessionId === row.sessionId;
              return <tr key={sessionPath(row)} className={active ? 'selected-row' : undefined}>
                <td><a className="text-link" href={`#${sessionPath(row).slice(1)}`} aria-current={active ? 'true' : undefined}><code>{row.sessionId}</code></a><span className="cell-secondary">{row.sensorId}</span></td>
                <td><code>{row.sourceIp ?? '—'}</code></td><td>{number.format(row.eventCount)}</td><td className="muted">{dateTime.format(new Date(row.lastSeenAt))}</td>
              </tr>;
            })}
          </tbody></table>
        </div>}
        {(page > 1 || current?.hasNext) && <FeedPagination label="Session pages" page={page} hasNext={current?.hasNext} onPage={setPage} />}
      </section>
      {selection ? <SessionTimeline key={sessionPath(selection)} {...selection} /> : <section className="panel detail-panel"><div className="panel-heading"><h2>Session timeline</h2></div><PanelState empty="Select a session to view its events." /></section>}
    </div>
  </>;
}
