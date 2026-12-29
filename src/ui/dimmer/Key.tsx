import type { ComponentProps } from 'react';
import { cls } from './draw.ts';
import './key.css';

/** A key in the plate. It moves in its hole, which cuts it off at the edges. */
export const Key = ({ children, className, ...props }: ComponentProps<'button'>) => (
  <button type="button" {...props} className={cls('key', className)}>
    <span>{children}</span>
  </button>
);
