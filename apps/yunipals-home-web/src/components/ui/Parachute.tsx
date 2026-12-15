/** The airdrop mark: a parachute carrying a box. */
export function Parachute({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={className}
      fill="currentColor"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path
        stroke="none"
        d="M2 11.5C2 5.8 6.5 1.5 12 1.5s10 4.3 10 10q-3.3-3.2-6.7 0q-3.3-3.2-6.6 0q-3.4-3.2-6.7 0Z"
      />
      <path fill="none" d="M3 11.5l7.8 7M21 11.5l-7.8 7M12 10.5v8" />
      <rect x="9.5" y="18" width="5" height="4.5" rx="1.2" stroke="none" />
    </svg>
  );
}
