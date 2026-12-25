const paths = {
  reports:
    'M8 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0M5 8v7q0 4 4 4h1M22 19a3 3 0 1 1-6 0 3 3 0 1 1 6 0M19 16V9q0-4-4-4h-1',
  plus: 'M5 12h14M12 5v14',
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
