import { type ReactNode, useState } from 'react';

/** Opens and closes without a jump. While it closes it still shows what it had. */
export function Fold({ open, children }: { open: boolean; children: ReactNode }) {
  const [last, setLast] = useState(children);
  if (open && last !== children) setLast(children);
  return (
    <div className="fold" data-open={open || undefined} inert={!open}>
      <div>{open ? children : last}</div>
    </div>
  );
}
