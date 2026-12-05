export function PanelState({ error, loading, empty, retry }: {
  error?: string;
  loading?: boolean;
  empty?: string;
  retry?: () => void;
}) {
  if (error) {
    return <div className="panel-message error" role="alert"><span>{error}</span>{retry && <button onClick={retry}>Retry</button>}</div>;
  }
  if (loading) return <div className="panel-message" role="status"><span className="spinner" aria-hidden="true" /> Loading data…</div>;
  if (empty) return <div className="panel-message">{empty}</div>;
  return null;
}
