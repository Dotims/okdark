/** One of several labels in a cell as wide as the widest, so that a change moves nothing around it. */
export function Swap({ labels, at }: { labels: readonly string[]; at: number }) {
  return (
    <span className="swap">
      {labels.map((label, i) => (
        <span key={label} data-off={i === at ? undefined : ''} aria-hidden={i !== at}>
          {label}
        </span>
      ))}
    </span>
  );
}
