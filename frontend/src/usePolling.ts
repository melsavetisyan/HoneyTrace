import { useEffect, useState } from 'react';

export function usePolling<T>(url?: string) {
  const [result, setResult] = useState<{ url: string; value?: T; error?: string }>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function refresh() {
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]);
        const response = await fetch(url!, { signal, cache: 'no-store' });
        const payload = await response.json().catch(() => undefined);
        if (!response.ok) {
          throw new Error(response.status < 500 && typeof payload?.message === 'string'
            ? payload.message : 'Could not load data.');
        }
        if (payload === undefined) throw new Error('HoneyTrace returned an invalid response.');
        if (!controller.signal.aborted) setResult({ url: url!, value: payload as T });
      } catch (error) {
        if (!controller.signal.aborted) {
          const message = error instanceof Error && error.name === 'Error' ? error.message : 'Could not reach HoneyTrace.';
          setResult((previous) => ({ url: url!, value: previous?.url === url ? previous?.value : undefined, error: message }));
        }
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, 5000);
      }
    }

    void refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [url, attempt]);

  const state = result?.url === url ? result : undefined;
  return {
    data: state?.value,
    error: state?.error,
    loading: !!url && !state,
    retry: () => setAttempt((value) => value + 1),
  };
}
