const paths = {
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  reports:
    'M8 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0M5 8v7q0 4 4 4h1M22 19a3 3 0 1 1-6 0 3 3 0 1 1 6 0M19 16V9q0-4-4-4h-1',
  plus: 'M5 12h14M12 5v14',
  arrow: 'M3 12h17m-7-7 7 7-7 7',
  back: 'M21 12H4m7-7-7 7 7 7',
  original: 'm12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5',
  candidate: 'M6 3v12a3 3 0 1 0 .1 0M6 15Q18 14 18 9a3 3 0 1 1 .1 0',
  diff: 'M3 7h17l-4-4M21 17H4l4 4',
  pass: 'm4 12 5 5L20 6',
  fail: 'M5 5l14 14M19 5 5 19',
  play: 'M7 4l12 8-12 8z',
  stop: 'M5 5h14v14H5z',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2',
  resolved: 'M12 21V3m-7 7 7-7 7 7',
  regression: 'M12 3v18m-7-7 7 7 7-7',
  preserved: 'M5 12h14',
  info: 'M12 8v5m0 3v.25M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  motion: 'M2 12h4l3-8 5 16 3-8h5',
  save: 'M5 3h14v18l-7-5-7 5z',
  reset: 'M4 10a8 8 0 1 1 1 7M4 4v6h6',
};

export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
