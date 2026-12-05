import { useState } from 'react';
import { EventTimeline } from './EventTimeline';
import { FeedPagination } from './FeedPagination';
import { Icon } from './Icon';
import { SeverityBadge } from './Overview';
import { PanelState } from './PanelState';
import { usePaginatedFeed } from './usePaginatedFeed';
import { usePolling } from './usePolling';
import { dateTime, incidentNames, number, ruleReasons, type IncidentDetail, type IncidentRow } from './dashboard';

function IncidentCard({ id }: { id: string }) {
  const { data, error, loading, retry } = usePolling<IncidentDetail>(`/api/incidents/${encodeURIComponent(id)}`);
  return <section className="panel detail-panel" aria-labelledby="incident-detail-title">
    <div className="panel-heading"><div><h2 id="incident-detail-title">{data ? incidentNames[data.type] : 'Incident details'}</h2>{data && <p>{data.ruleId} · {data.sensorId}</p>}</div>
      <a className="row-link" href="#incidents" aria-label="Close incident"><Icon name="close" size={17} /></a>
    </div>
    <PanelState error={error} loading={loading} retry={retry} />
    {data && <>
      <dl className="detail-grid">
        <div><dt>Severity</dt><dd><SeverityBadge value={data.severity} /></dd></div>
        <div><dt>Source IP</dt><dd><code>{data.sourceIp}</code></dd></div>
        <div><dt>First observed (UTC)</dt><dd>{dateTime.format(new Date(data.firstSeenAt))}</dd></div>
        <div><dt>Last observed (UTC)</dt><dd>{dateTime.format(new Date(data.lastSeenAt))}</dd></div>
      </dl>
      <div className="reason"><h3>Why it was detected</h3><p>{ruleReasons[data.ruleId] ?? 'This activity matched a configured detection rule.'}</p></div>
      <h3 className="timeline-heading">Related events <span>{number.format(data.eventCount)}</span></h3>
      <EventTimeline events={data.events} />
    </>}
  </section>;
}

export function IncidentsTable({ selected }: { selected?: string }) {
  const [severity, setSeverity] = useState('');
  const [rule, setRule] = useState('');
  const { page, setPage, current, error, loading, retry } = usePaginatedFeed<IncidentRow>('/api/incidents', {
    ...(severity ? { severity } : {}), ...(rule ? { rule } : {}),
  });

  return <>
    <div className="page-heading"><h1>Incidents</h1><p>Review detections and the events behind them.</p></div>
    <div className="panel filters">
      <label>Severity<select value={severity} onChange={(e) => { setSeverity(e.target.value); setPage(1); }}><option value="">All severities</option><option value="HIGH">High</option><option value="MEDIUM">Medium</option></select></label>
      <label>Rule<select value={rule} onChange={(e) => { setRule(e.target.value); setPage(1); }}><option value="">All rules</option><option value="R001">R001 · SSH brute force</option><option value="R002">R002 · Login after failures</option><option value="R003">R003 · Post-login activity</option></select></label>
    </div>
    <div className={selected ? 'detail-layout' : undefined}>
      <section className="panel table-panel" aria-labelledby="incidents-title">
        <div className="panel-heading"><h2 id="incidents-title">Detected incidents</h2></div>
        <PanelState error={error} loading={loading} retry={retry} empty={current?.items.length === 0 ? 'No incidents match these filters.' : undefined} />
        {!!current?.items.length && (
          <div className="table-scroll" tabIndex={0} role="region" aria-label="Detected incidents">
            <table><thead><tr><th>Detection</th><th>Severity</th><th>Source IP</th><th>Last observed (UTC)</th></tr></thead><tbody>
              {current.items.map((entry) => <tr key={entry.id} className={selected === entry.id ? 'selected-row' : undefined}>
                <td><a className="text-link" href={`#incidents/${entry.id}`} aria-current={selected === entry.id ? 'true' : undefined}>{incidentNames[entry.type]}</a><span className="cell-secondary">{entry.ruleId} · {entry.sensorId}</span></td>
                <td><SeverityBadge value={entry.severity} /></td><td><code>{entry.sourceIp}</code></td>
                <td className="muted">{dateTime.format(new Date(entry.lastSeenAt))}</td>
              </tr>)}
            </tbody></table>
          </div>
        )}
        {(page > 1 || current?.hasNext) && <FeedPagination label="Incident pages" page={page} hasNext={current?.hasNext} onPage={setPage} />}
      </section>
      {selected && <IncidentCard id={selected} />}
    </div>
  </>;
}
