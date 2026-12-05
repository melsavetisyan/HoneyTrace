import { useState } from 'react';
import { usePolling } from './usePolling';

interface FeedPage<T> {
  items: T[];
  page: number;
  hasNext: boolean;
}

export function usePaginatedFeed<T, Extra = object>(path: string, filters: Record<string, string> = {}) {
  const [page, setPage] = useState(1);
  const query = new URLSearchParams({ page: String(page), limit: '25', ...filters });
  const { data, ...state } = usePolling<FeedPage<T> & Extra>(`${path}?${query}`);
  return { ...state, page, setPage, current: data };
}
