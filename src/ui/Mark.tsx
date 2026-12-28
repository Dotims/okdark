/** Placeholder until the logo is chosen: the only place that draws it. */
export function Mark({ size = 20 }: { size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="10" r="7.75" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M10 2.25a7.75 7.75 0 0 1 0 15.5z" fill="currentColor" />
    </svg>
  );
}
