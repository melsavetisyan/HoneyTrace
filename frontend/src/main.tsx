import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { EventsTable } from './EventsTable';
import { IncidentsTable } from './IncidentsTable';
import { Sessions } from './Sessions';
import { Overview } from './Overview';
import { Icon } from './Icon';
import { usePolling } from './usePolling';
import './style.css';

const pages = {
  overview: 'Overview',
  events: 'Events',
  incidents: 'Incidents',
  sessions: 'Sessions',
};
type Page = keyof typeof pages;

function readRoute() {
  const [page, first, second] = window.location.hash.slice(1).split('/');
  return { page: (Object.hasOwn(pages, page) ? page : 'overview') as Page, first, second };
}

function App() {
  const [route, setRoute] = useState(readRoute);
  const { data, error } = usePolling<{ status: string }>('/api/health');
  const connected = !error && data?.status === 'ok';

  useEffect(() => {
    const update = () => setRoute(readRoute());
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [route.page]);

  useEffect(() => {
    if (route.first && window.matchMedia('(max-width: 760px)').matches) {
      document.querySelector('.detail-panel')?.scrollIntoView();
    }
  }, [route.page, route.first, route.second]);

  const selection = route.first && route.second ? { sensorId: route.first, sessionId: route.second } : undefined;

  return <div className="workspace">
    <a className="skip-link" href="#main-content" onClick={(event) => { event.preventDefault(); document.getElementById('main-content')?.focus(); }}>Skip to content</a>
    <aside className="sidebar">
      <a className="brand" href="#overview"><span><Icon name="logo" size={29} /></span><strong>HoneyTrace</strong></a>
      <div className="nav-caption">Workspace</div>
      <nav className="app-nav" aria-label="Main navigation">
        {(Object.keys(pages) as Page[]).map((page) => <a key={page} href={`#${page}`} aria-current={route.page === page ? 'page' : undefined}><Icon name={page} />{pages[page]}</a>)}
      </nav>
      <div className="sidebar-footer"><Icon name="shield" size={17} /> Local honeypot laboratory</div>
    </aside>
    <div className="workspace-body">
      <header className="topbar"><span>Workspace <Icon name="chevron" size={14} /> <strong>{pages[route.page]}</strong></span>
        <div><span className="utc"><Icon name="clock" size={15} /> UTC</span><span className={`connection ${connected ? 'online' : error ? 'offline' : ''}`} role="status"><i />{connected ? 'System online' : error ? 'System unavailable' : 'Checking system'}</span></div>
      </header>
      <main id="main-content" tabIndex={-1}>
        {route.page === 'overview' && <Overview />}
        {route.page === 'events' && <EventsTable />}
        {route.page === 'incidents' && <IncidentsTable selected={route.first} />}
        {route.page === 'sessions' && <Sessions selection={selection} />}
      </main>
    </div>
  </div>;
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
