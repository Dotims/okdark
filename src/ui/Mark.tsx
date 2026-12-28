/** The logo. Switched off it loses its tick, like the icon in the toolbar. */
export function Mark({ on, size = 22 }: { on: boolean; size?: number }) {
  return (
    <svg className="icon mark" width={size} height={size} viewBox="0 0 128 128" aria-hidden="true">
      <path className="edge" d="M44 4H64A60 60 0 0 1 64 124H44ZM48 8V120H64A56 56 0 0 0 64 8Z" />
      <path className="tick" data-on={on || undefined} d="M8 56L36 84L88 32V64L36 116L8 88Z" />
    </svg>
  );
}
