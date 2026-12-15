export function Logo({ className }: { className?: string }) {
  return (
    <span
      className={`grid h-10 w-10 place-items-center rounded-2xl border border-emerald-300/25 bg-emerald-300/10 ${className ?? ""}`.trim()}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="h-5 w-5 text-emerald-300"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
      >
        <path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" />
        <path d="m8.5 10 2.5 2.5 4.5-4.5" />
      </svg>
    </span>
  );
}
