interface Props {
  label: string;
  page: number;
  hasNext?: boolean;
  onPage: (page: number) => void;
}

export function FeedPagination({ label, page, hasNext, onPage }: Props) {
  return (
    <nav className="pagination" aria-label={label}>
      <button type="button" disabled={page === 1} onClick={() => onPage(page - 1)}>Previous</button>
      <span>Page {page}</span>
      <button type="button" disabled={!hasNext || page === 10000} onClick={() => onPage(page + 1)}>Next</button>
    </nav>
  );
}
