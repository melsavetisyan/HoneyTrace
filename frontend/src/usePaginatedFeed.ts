import { useEffect, useState } from 'react';

interface FeedPage<T> {
  items: T[];
  page: number;
  hasNext: boolean;
}

export function usePaginatedFeed<T>(path: string) {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<FeedPage<T>>();
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function refresh() {
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]);
        const response = await fetch(`${path}?page=${page}&limit=25`, { signal, cache: 'no-store' });
        if (!response.ok) throw new Error('Feed request failed');
        const data: FeedPage<T> = await response.json();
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
  }, [page, path]);

  return { page, setPage, current: result?.page === page ? result : undefined, error };
}
