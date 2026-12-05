const paths = {
  logo: 'M12 2.5 20.5 7v10L12 21.5 3.5 17V7z M8 9v6m8-6v6m-8-3h8',
  overview: 'M3.5 3.5h7v7h-7z m10 0h7v7h-7z m-10 10h7v7h-7z m10 0h7v7h-7z',
  events: 'M2 12h4l3-7 4 14 3-7h6',
  incidents: 'M12 3 2.8 19h18.4L12 3z M12 9v4m0 3h.01',
  sessions: 'M4 6h7l2 2h7v11H4z M4 6V4',
  shield: 'M12 3 4 6v5c0 5 3.5 8 8 10 4.5-2 8-5 8-10V6z M9 12l2 2 4-4',
  globe: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z M3 12h18M12 3a15 15 0 0 1 0 18 15 15 0 0 1 0-18z',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z M12 7v5l3 2',
  arrow: 'M4 12h15m-5-5 5 5-5 5',
  chevron: 'm9 6 6 6-6 6',
  filter: 'M4 6h16M7 12h10m-7 6h4',
  close: 'm6 6 12 12M18 6 6 18',
} as const;

export function Icon({ name, size = 20 }: { name: keyof typeof paths; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}
