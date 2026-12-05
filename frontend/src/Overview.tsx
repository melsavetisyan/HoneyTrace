import { useId, useState } from 'react';
import { Icon } from './Icon';
import { PanelState } from './PanelState';
import { usePolling } from './usePolling';
import { dateTime, incidentNames, number, type IncidentRow, type IncidentType } from './dashboard';

interface Bucket { start: string; count: number }
interface OverviewData {
  totals: { events: number; incidents: number; uniqueIps: number; high: number };
  activity: Bucket[];
  types: { type: IncidentType; count: number }[];
  recent: IncidentRow[];
}

export function SeverityBadge({ value }: { value: IncidentRow['severity'] }) {
  return <span className={`severity ${value.toLowerCase()}`}><i />{value === 'HIGH' ? 'High' : 'Medium'}</span>;
}

const colors: Record<IncidentType, string> = {
  SSH_BRUTE_FORCE: '#57dec1',
  LOGIN_AFTER_FAILURES: '#a891fa',
  POST_LOGIN_ACTIVITY: '#5e9eff',
};

function ActivityChart({ points, range }: { points: Bucket[]; range: string }) {
  const gradient = useId();
  const largest = Math.max(0, ...points.map(({ count }) => count));
  const step = Math.max(1, Math.ceil(largest / 4));
  const max = step * 4;
  const w = 680;
  const left = 44;
  const right = 660;
  const top = 16;
  const bottom = 171;
  const coords = points.map((item, index) => ({
    ...item, x: left + index / Math.max(1, points.length - 1) * (right - left),
    y: bottom - item.count / max * (bottom - top),
  }));
  const line = coords.map(({ x, y }) => `${x},${y}`).join(' ');
  const label = new Intl.DateTimeFormat('en-GB', range === '7d'
    ? { timeZone: 'UTC', month: 'short', day: '2-digit' }
    : { timeZone: 'UTC', hour: '2-digit', minute: '2-digit' });
  const labelIndices = new Set([0, Math.floor((points.length - 1) / 3), Math.floor((points.length - 1) * 2 / 3), points.length - 1]);

  return (
    <div className="activity-chart">
      <svg viewBox={`0 0 ${w} 205`} role="img" aria-label={`${points.reduce((total, point) => total + point.count, 0)} events across the displayed ${range} interval`}>
        <defs><linearGradient id={gradient} x2="0" y2="1"><stop stopColor="#54e5c1" stopOpacity=".25" /><stop offset="1" stopColor="#54e5c1" stopOpacity=".015" /></linearGradient></defs>
        {Array.from({ length: 5 }, (_, i) => {
          const y = bottom - i * (bottom - top) / 4;
          return <g key={i}><line x1={left} x2={right} y1={y} y2={y} /><text x={left - 9} y={y + 4} textAnchor="end">{number.format(i * step)}</text></g>;
        })}
        <polygon points={`${left},${bottom} ${line} ${right},${bottom}`} fill={`url(#${gradient})`} />
        <polyline points={line} fill="none" stroke="#56e2bf" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        {coords.map(({ x, y, count, start }, index) => <g key={start}>
          <circle cx={x} cy={y} r={count ? 4 : 2} fill="#56e2bf"><title>{`${dateTime.format(new Date(start))} UTC · ${number.format(count)} events`}</title></circle>
          {labelIndices.has(index) && <text x={x} y={198} textAnchor={index === 0 ? 'start' : index === coords.length - 1 ? 'end' : 'middle'}>{label.format(new Date(start))}</text>}
        </g>)}
      </svg>
      {largest === 0 && <p className="empty-chart">No events in this time range.</p>}
    </div>
  );
}

function IncidentMix({ types, total }: Pick<OverviewData, 'types'> & { total: number }) {
  let position = 0;
  const segments = types.map(({ type, count }) => {
    const start = position;
    position += count / total * 100;
    return `${colors[type]} ${start}% ${position}%`;
  });
  const background = segments.length ? `conic-gradient(${segments.join(', ')})` : 'var(--line)';
  return (
    <div className="mix-content">
      <div className="donut" style={{ background }} aria-hidden="true"><div><strong>{number.format(total)}</strong><span>incidents</span></div></div>
      {types.length ? <ul className="legend">
        {types.map(({ type, count }) => <li key={type}><i style={{ background: colors[type] }} /><span>{incidentNames[type]}</span><strong>{number.format(count)}</strong></li>)}
      </ul> : <p className="muted">No incidents recorded.</p>}
    </div>
  );
}

export function Overview() {
  const [range, setRange] = useState('24h');
  const { data, error, loading, retry } = usePolling<OverviewData>(`/api/dashboard?range=${range}`);
  const metrics = [
    { label: 'Total events', value: data?.totals.events, icon: 'events', color: 'mint' },
    { label: 'Incidents', value: data?.totals.incidents, icon: 'shield', color: 'violet' },
    { label: 'Unique source IPs', value: data?.totals.uniqueIps, icon: 'globe', color: 'blue' },
    { label: 'High severity', value: data?.totals.high, icon: 'incidents', color: 'rose' },
  ] as const;

  return <>
    <div className="page-heading"><h1>Overview</h1><p>Monitor honeypot activity and review recent detections.</p></div>
    <div className="metric-grid">
      {metrics.map(({ label, value, icon, color }) => <article className="panel metric" key={label}><div className="metric-label">{label}<span className={`metric-icon ${color}`}><Icon name={icon} size={18} /></span></div><strong>{value === undefined ? '—' : number.format(value)}</strong></article>)}
    </div>
    <PanelState error={error} loading={loading} retry={retry} />
    <div className="chart-grid">
      <section className="panel chart-card">
        <div className="panel-heading"><div><h2>Event activity</h2><p>{range === '24h' ? 'Hourly' : 'Daily'} event counts · UTC</p></div>
          <select aria-label="Activity time range" value={range} onChange={(e) => setRange(e.target.value)}><option value="24h">Last 24 hours</option><option value="7d">Last 7 days</option></select>
        </div>
        {data ? <ActivityChart points={data.activity} range={range} /> : <div className="chart-placeholder" />}
      </section>
      <section className="panel chart-card">
        <div className="panel-heading"><div><h2>Incident distribution</h2><p>All recorded incidents, by type</p></div></div>
        {data ? <IncidentMix types={data.types} total={data.totals.incidents} /> : <div className="chart-placeholder" />}
      </section>
    </div>
    <section className="panel table-panel" aria-labelledby="recent-title">
      <div className="panel-heading"><h2 id="recent-title">Latest incidents</h2><a className="text-link" href="#incidents">All incidents <Icon name="arrow" size={16} /></a></div>
      {data?.recent.length === 0 && <PanelState empty="No incidents recorded." />}
      {!!data?.recent.length && <div className="table-scroll" tabIndex={0} role="region" aria-label="Latest incidents">
        <table><thead><tr><th>Detection</th><th>Severity</th><th>Source IP</th><th>Last observed (UTC)</th><th><span className="sr-only">Details</span></th></tr></thead>
          <tbody>{data.recent.map((entry) => <tr key={entry.id}>
            <td><strong>{incidentNames[entry.type]}</strong><span className="cell-secondary">{entry.ruleId} · {entry.sensorId}</span></td>
            <td><SeverityBadge value={entry.severity} /></td><td><code>{entry.sourceIp}</code></td>
            <td className="muted">{dateTime.format(new Date(entry.lastSeenAt))}</td>
            <td><a className="row-link" href={`#incidents/${entry.id}`} aria-label={`Open ${incidentNames[entry.type]} incident`}><Icon name="chevron" size={17} /></a></td>
          </tr>)}</tbody>
        </table>
      </div>}
    </section>
  </>;
}
